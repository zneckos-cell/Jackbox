import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { CommandEnvelope, type GameView, type RoomSnapshot } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import type { Pool } from "pg";
import { createPlatform } from "../../src/platform/index.ts";
import { RoomRepository, ServerDenied, SessionRepository } from "../../src/repository.ts";

function required<T>(value: T | undefined): T {
  if (value === undefined) throw Error("missingValue");
  return value;
}

test("blind relay protects private choices and carries saved and timed out drawings", async () => {
  const db = new PGlite();
  const query = async (sql: string, args?: unknown[]) => {
    if (sql.includes("CREATE TABLE")) { await db.exec(sql); return { rows: [] }; }
    return db.query(sql, args);
  };
  const client = { query, release() {} };
  const pool = { query, connect: async () => client } as unknown as Pool;
  const sessions = new SessionRepository(pool);
  const platform = createPlatform(pool, sessions, new RoomRepository(pool, sessions));
  const players = [randomUUID(), randomUUID()];
  const command = (fields: object) => CommandEnvelope.parse({ schemaVersion: 1, commandId: randomUUID(), ...fields });
  try {
    await sessions.migrate();
    const settings = { ...roomFixture().settings, gameKey: "drawing-relay", earlyFinish: true,
      relaySettings: { mode: "blind", describeMs: 30000, lockPrevious: true, finalVote: true } };
    const created = await platform.handle(required(players[0]), command({ kind: "createRoom", payload: { nickname: "Host", settings } })) as
      { room: RoomSnapshot };
    const roomId = created.room.roomId;
    await platform.handle(required(players[1]), command({ kind: "join", payload: { code: created.room.code, nickname: "Guest" } }));
    for (const kind of ["setReady", "confirmStart"]) for (const player of players) {
      const room = await platform.view(player, "room", roomId) as RoomSnapshot;
      await platform.handle(player, command({ kind, payload: kind === "setReady" ? { ready: true } : {},
        roomId, expectedLobbyRevision: room.lobbyRevision }));
    }
    const room = await platform.view(required(players[0]), "room", roomId) as RoomSnapshot;
    const sessionId = room.activeSessionSummary?.sessionId;
    assert.ok(sessionId);
    const view = async (player: string) => await platform.view(player, "session", sessionId) as GameView;
    const send = async (player: string, kind: string, payload: object) => {
      const current = await view(player);
      return platform.handle(player, command({ kind, payload, roomId, sessionId, expectedPhaseRevision: current.phaseRevision }));
    };
    const initial = await Promise.all(players.map(view));
    for (const [index, current] of initial.entries()) {
      if (current.phase.phaseKey !== "promptSelect" || current.phase.selection.kind !== "choosing") throw Error("missingOptions");
      const option = current.phase.selection.options[0];
      await send(required(players[index]), "selectPrompt", { choice: { source: "custom", text: `Secret ${index}` } });
      assert.ok(option);
      if (index === 0) {
        const other = await view(required(players[1]));
        assert.ok(!JSON.stringify(other).includes("Secret 0"));
      }
    }
    const first = await Promise.all(players.map(view));
    const ids = first.map((v) => {
      if (v.phase.phaseKey !== "draw" || !v.phase.drawingId) throw Error("missingDrawing");
      return v.phase.drawingId;
    });
    const write = async (player: string, drawingId: string, phaseRevision: number) =>
      platform.drawings.write(player, drawingId, { sessionId, commandId: randomUUID(), expectedPhaseRevision: phaseRevision });
    await assert.rejects(write(required(players[1]), required(ids[0]), required(first[0]).phaseRevision), ServerDenied);
    await write(required(players[0]), required(ids[0]), required(first[0]).phaseRevision);
    await send(required(players[0]), "submitDrawing", { drawingId: ids[0], expectedRevision: 0 });
    await assert.rejects(write(required(players[0]), required(ids[0]), required(first[0]).phaseRevision));
    const expire = async () => {
      const due = Date.now() - 1;
      const current = await view(required(players[0]));
      await db.query(`UPDATE jb_sessions SET state=jsonb_set(jsonb_set(state,'{clock,deadlineMs}',to_jsonb($2::bigint)),
        '{data,platform,game,phase,clock,deadlineMs}',to_jsonb($2::bigint)) WHERE id=$1`, [sessionId, due]);
      await db.query("UPDATE jb_deadlines SET due_at_ms=$3 WHERE session_id=$1 AND phase_revision=$2",
        [sessionId, current.phaseRevision, due]);
      const job = await sessions.claim();
      assert.ok(job);
      assert.equal(await sessions.runJob(job, platform.expire), true);
    };
    await expire();
    const second = await Promise.all(players.map(view));
    for (const [index, current] of second.entries()) {
      if (current.phase.phaseKey !== "draw" || !current.phase.drawingId) throw Error("missingRotation");
      assert.equal(current.phase.blindRelay?.round, 2);
      assert.ok(!current.phase.prompt.includes("Secret"));
      const written = await write(required(players[index]), current.phase.drawingId, current.phaseRevision) as
        { result: { drawingRevision: number } };
      assert.ok(written.result.drawingRevision > 0);
    }
    await expire();
    const reveal = await view(required(players[0]));
    if (reveal.phase.phaseKey !== "relayReveal" || !reveal.phase.presentation) throw Error("missingReveal");
    assert.equal(reveal.phase.presentation.steps.length, 4);
    assert.equal(reveal.phase.presentation.steps.filter((step) => step.after).length, 4);
    assert.ok(JSON.stringify(reveal).includes("Secret 0"));
    assert.ok(JSON.stringify(reveal).includes("Secret 1"));
  } finally { await db.close(); }
});
