import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { SessionId } from "@jackbox/types";
import type { Pool } from "pg";
import { GuestIdentity } from "../src/identity.ts";
import { RoomRepository, ServerConflict, ServerDenied, SessionRepository, type StoredState } from "../src/repository.ts";

test("guest tokens reject tampering and expiration", () => {
  const identity = new GuestIdentity("a".repeat(32));
  const token = identity.issue(100);
  assert.ok(identity.verify(token, 101));
  assert.equal(identity.verify(`${token}x`, 101), null);
  assert.equal(identity.verify(token, 86_400_100), null);
  assert.equal(new GuestIdentity("b".repeat(32)).verify(token, 101), null);
});

test("persistent receipts, authorization and deadline recovery in PostgreSQL", async () => {
  const db = new PGlite();
  const query = async (sql: string, args?: unknown[]) => {
    if (sql.includes("CREATE TABLE")) {
      await db.exec(sql);
      return { rows: [] };
    }
    return db.query(sql, args);
  };
  const client = { query, release() {} };
  const pool = { query, connect: async () => client } as unknown as Pool;
  const repo = new SessionRepository(pool);
  const state: StoredState = {
    sessionId: SessionId.parse(randomUUID()), phaseKey: "draw", phaseRevision: 0,
    clock: { paused: false, deadlineMs: Date.now() + 60_000 }, data: { count: 0 },
  };
  try {
    await repo.migrate();
    await repo.create(state);
    const authorize = (_state: StoredState, actor: string) => actor === "owner";
    const decide = (s: StoredState) => ({
      state: { ...s, data: { count: Number(s.data.count) + 1 } }, event: { kind: "changed" }, result: "ok",
    });
    const first = await repo.command(state.sessionId, "owner", "one", "a", authorize, decide, () => null);
    assert.deepEqual(await repo.command(state.sessionId, "owner", "one", "a", authorize, decide, () => null), first);
    await assert.rejects(repo.command(state.sessionId, "other", "one", "a", authorize, decide, () => null), ServerDenied);
    await assert.rejects(repo.command(state.sessionId, "owner", "one", "b", authorize, decide, () => null), ServerConflict);
    await db.query("UPDATE jb_sessions SET state=jsonb_set(state,'{clock,deadlineMs}', '0') WHERE id=$1", [state.sessionId]);
    await db.query("DELETE FROM jb_deadlines");
    await repo.repair();
    const job = await repo.claim();
    assert.ok(job);
    const expire = (s: StoredState) => ({
      state: { ...s, phaseKey: "voting" as const, phaseRevision: 1, clock: { paused: false as const, deadlineMs: null } },
      event: { kind: "expired" }, result: null,
    });
    assert.equal(await repo.runJob(job, expire), true);
    assert.equal(await repo.runJob(job, expire), false);
    assert.equal(await repo.claim(), undefined);
    const events = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM jb_events");
    assert.equal(events.rows[0]?.count, 2);
  } finally { await db.close(); }
});

test("room creation and session scheduling share one transaction", async () => {
  const db = new PGlite();
  const query = async (sql: string, args?: unknown[]) => {
    if (sql.includes("CREATE TABLE")) {
      await db.exec(sql);
      return { rows: [] };
    }
    return db.query(sql, args);
  };
  const client = { query, release() {} };
  const pool = { query, connect: async () => client } as unknown as Pool;
  const sessions = new SessionRepository(pool);
  const rooms = new RoomRepository(pool, sessions);
  const id = randomUUID();
  const session: StoredState = {
    sessionId: SessionId.parse(randomUUID()), phaseKey: "draw", phaseRevision: 0,
    clock: { paused: false, deadlineMs: Date.now() + 60_000 }, data: {},
  };
  const room = { roomId: id, code: "ABCDEF", data: {} };
  try {
    await sessions.migrate();
    const create = () => ({ room, session, result: { id } });
    const target = { create: { id, code: room.code } };
    const first = await rooms.command(target, "actor", "create", "payload", () => true, create);
    assert.deepEqual(await rooms.command(target, "actor", "create", "payload", () => true, create), first);
    await assert.rejects(rooms.command(target, "actor", "create", "changed", () => true, create), ServerConflict);
    await assert.rejects(rooms.command(target, "other", "create", "payload", () => true, create), ServerConflict);
    const count = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM jb_deadlines");
    assert.equal(count.rows[0]?.count, 1);
    const roomCount = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM jb_rooms");
    assert.equal(roomCount.rows[0]?.count, 1);
  } finally { await db.close(); }
});
