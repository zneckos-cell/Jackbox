import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { performance } from "node:perf_hooks";
import test from "node:test";
import type { GameView, RoomSnapshot } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import { Pool } from "pg";
import { createApi } from "../src/http.ts";
import { GameIdentity, GuestIdentity } from "../src/identity.ts";
import { createPlatform } from "../src/platform/index.ts";
import { RoomRepository, SessionRepository } from "../src/repository.ts";

test("12 independent players join, reconnect, ready and start on PostgreSQL", {
  skip: process.env.JACKBOX_REAL_DB_URL ? false : "Requires the local PostgreSQL test launcher",
  timeout: 120_000,
}, async () => {
  const source = new URL(process.env.JACKBOX_REAL_DB_URL ?? "");
  if (!["postgres:", "postgresql:"].includes(source.protocol) || source.hostname !== "127.0.0.1" ||
    source.search || source.hash) throw Error("localDatabaseRequired");
  const name = `jackbox_load_test_${randomBytes(12).toString("hex")}`;
  const url = new URL(source.href);
  url.pathname = `/${name}`;
  const admin = new Pool({ connectionString: source.href, connectionTimeoutMillis: 5000 });
  const pool = new Pool({ connectionString: url.href, max: 16, connectionTimeoutMillis: 10000 });
  let created = false;
  const identity = new GameIdentity(new GuestIdentity(randomBytes(32).toString("hex")), () => false);
  const sessions = new SessionRepository(pool);
  const platform = createPlatform(pool, sessions, new RoomRepository(pool, sessions));
  const server = createApi(identity, platform.handle, platform.view, platform.drawings);
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    await sessions.migrate();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    const latencies: number[] = [];
    async function request(path: string, token?: string, body?: unknown) {
      const start = performance.now();
      const response = await fetch(`${base}${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(body === undefined ? {} : { "content-type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(15000),
      });
      const value: unknown = await response.json();
      latencies.push(performance.now() - start);
      return { status: response.status, value };
    }
    async function command(token: string, fields: object) {
      return request("/commands", token, { schemaVersion: 1, commandId: randomUUID(), ...fields });
    }
    const tokens = await Promise.all(Array.from({ length: 12 }, async () => {
      const response = await request("/guest", undefined, {});
      assert.equal(response.status, 200);
      return (response.value as { token: string }).token;
    }));
    assert.equal(new Set(tokens).size, 12);
    const host = tokens[0];
    assert.ok(host);
    const createdRoom = await command(host, { kind: "createRoom", payload: {
      nickname: "Player 01", settings: roomFixture().settings,
    } });
    assert.equal(createdRoom.status, 200);
    const room = (createdRoom.value as { room: RoomSnapshot }).room;
    const joins = await Promise.all(tokens.slice(1).map((token, i) => command(token, {
      kind: "join", payload: { code: room.code, nickname: `Player ${String(i + 2).padStart(2, "0")}` },
    })));
    assert.ok(joins.every((r) => r.status === 200));
    const ids = [(createdRoom.value as { playerId: string }).playerId,
      ...joins.map((r) => (r.value as { playerId: string }).playerId)];
    assert.equal(new Set(ids).size, 12);
    async function read(token: string) {
      const response = await request(`/rooms/${room.roomId}`, token);
      assert.equal(response.status, 200);
      return response.value as RoomSnapshot;
    }
    const snapshots = await Promise.all(tokens.map(read));
    assert.ok(snapshots.every((r) => r.players.length === 12));
    // Expire non-host presence in the isolated database, then reconnect concurrently.
    await pool.query(`UPDATE jb_presence SET last_seen_ms=0,next_check_ms=0
      WHERE room_id=$1 AND subject <> $2`, [room.roomId, identity.verify(host)]);
    await platform.maintenance();
    const offline = await read(host);
    assert.equal(offline.players.filter((p) => !p.connected).length, 11);
    const reconnects = await Promise.all(tokens.slice(1).map((token, i) => command(token, {
      kind: "join", payload: { code: room.code, nickname: `Player ${String(i + 2).padStart(2, "0")}` },
    })));
    assert.ok(reconnects.every((r) => r.status === 200));
    assert.deepEqual(reconnects.map((r) => (r.value as { playerId: string }).playerId), ids.slice(1));
    async function lobbyCommand(token: string, kind: string, payload: object) {
      for (let attempt = 0; attempt < 50; attempt++) {
        const current = await read(token);
        const response = await command(token, { kind, payload, roomId: room.roomId,
          expectedLobbyRevision: current.lobbyRevision });
        if (response.status === 200) return;
        assert.equal(response.status, 409);
      }
      throw Error("lobbyRetryLimit");
    }
    await Promise.all(tokens.map((token) => lobbyCommand(token, "setReady", { ready: true })));
    await Promise.all(tokens.map((token) => lobbyCommand(token, "confirmStart", {})));
    const started = await read(host);
    const sessionId = started.activeSessionSummary?.sessionId;
    assert.ok(sessionId);
    const views = await Promise.all(tokens.map(async (token) => {
      const response = await request(`/sessions/${sessionId}`, token);
      assert.equal(response.status, 200);
      return response.value as GameView;
    }));
    assert.ok(views.every((v) => v.sessionId === sessionId && v.phase.phaseKey === "promptSelect"));
    latencies.sort((a, b) => a - b);
    console.log(`12 players, ${latencies.length} requests, p95 ${latencies[Math.ceil(latencies.length * .95) - 1]?.toFixed(1)} ms, max ${latencies.at(-1)?.toFixed(1)} ms`);
  } finally {
    if (server.listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await pool.end();
    try { if (created) await admin.query(`DROP DATABASE "${name}"`); } finally { await admin.end(); }
  }
});
