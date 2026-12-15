import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { CommandEnvelope } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import { createApi } from "../../src/http.ts";
import { GameIdentity, GuestIdentity } from "../../src/identity.ts";
import { createPlatform } from "../../src/platform/index.ts";
import { RoomRepository, SessionRepository } from "../../src/repository.ts";

const source = new URL(process.env.JACKBOX_REAL_DB_URL ?? "");
if (!["postgres:", "postgresql:"].includes(source.protocol) || source.hostname !== "127.0.0.1" ||
    source.search || source.hash) throw Error("localDatabaseRequired");
const name = `jackbox_network_test_${randomBytes(12).toString("hex")}`;
const url = new URL(source.href);
url.pathname = `/${name}`;
const admin = new Pool({ connectionString: source.href, connectionTimeoutMillis: 5000 });
const pool = new Pool({ connectionString: url.href, max: 16, connectionTimeoutMillis: 10000 });
const signer = new GuestIdentity(randomBytes(32).toString("hex"));
const identity = new GameIdentity(signer, () => false);
const sessions = new SessionRepository(pool);
const platform = createPlatform(pool, sessions, new RoomRepository(pool, sessions));
const server = createApi(identity, platform.handle, platform.view, platform.drawings);
let created = false;
try {
  await admin.query(`CREATE DATABASE "${name}"`);
  created = true;
  await sessions.migrate();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const command = (fields) => CommandEnvelope.parse({ schemaVersion: 1, commandId: randomUUID(), ...fields });
  for (const count of [2, 5, 12]) {
    const tokens = Array.from({ length: count * 2 }, () => signer.issue());
    const actors = tokens.map((token) => identity.verify(token));
    assert.ok(actors.every(Boolean));
    const host = actors[0];
    const room = (await platform.handle(host, command({ kind: "createRoom", payload: {
      nickname: "Player 0", settings: roomFixture().settings,
    } }))).room;
    for (let i = 1; i < actors.length; i++) {
      const joined = await platform.handle(actors[i], command({ kind: "join", payload: { code: room.code, nickname: `Player ${i}` } }));
      if (i >= count) {
        const lobby = await platform.view(host, "room", room.roomId);
        await platform.handle(host, command({ kind: "setRole", roomId: room.roomId, expectedLobbyRevision: lobby.lobbyRevision,
          payload: { targetPlayerId: joined.playerId, role: "spectator" } }));
      }
    }
    for (const actor of actors.slice(0, count)) {
      const lobby = await platform.view(host, "room", room.roomId);
      await platform.handle(actor, command({ kind: "setReady", roomId: room.roomId, expectedLobbyRevision: lobby.lobbyRevision, payload: { ready: true } }));
    }
    for (const actor of actors.slice(0, count)) {
      const lobby = await platform.view(host, "room", room.roomId);
      await platform.handle(actor, command({ kind: "confirmStart", roomId: room.roomId, expectedLobbyRevision: lobby.lobbyRevision, payload: {} }));
    }
    const sessionId = (await platform.view(host, "room", room.roomId)).activeSessionSummary.sessionId;
    const views = await Promise.all(actors.slice(0, count).map((actor) => platform.view(actor, "session", sessionId)));
    const chooser = views.findIndex((v) => v.phase.phaseKey === "promptSelect" && v.phase.selection.kind === "choosing");
    const selection = views[chooser].phase.selection;
    await platform.handle(actors[chooser], command({ kind: "selectPrompt", roomId: room.roomId, sessionId,
      expectedPhaseRevision: views[chooser].phaseRevision, payload: { choice: { source: "catalog", promptId: selection.options[0].id } } }));
    const drawings = [];
    for (const actor of actors.slice(0, count)) {
      const view = await platform.view(actor, "session", sessionId);
      assert.equal(view.phase.phaseKey, "draw");
      const drawingId = view.phase.drawingId;
      const write = await platform.drawings.write(actor, drawingId, { sessionId, commandId: randomUUID(), expectedPhaseRevision: view.phaseRevision });
      drawings.push({ drawingId, layerId: write.result.layerId, revision: view.phaseRevision });
    }
    let requests = 0, faults = 0;
    const lossPercent = count === 2 ? 1 : count === 5 ? 3 : 5;
    const times = [];
    // Application-level impairment on loopback. This is not packet loss at the network layer.
    async function read(index, expectedRevision) {
      const start = performance.now();
      for (let retry = 0; retry < 5; retry++) {
        const sequence = ++requests;
        await delay(25);
        let response;
        if (((sequence - 1) * lossPercent % 100) < lossPercent) {
          faults++;
          response = new Response(null, { status: 503 });
        } else {
          response = await fetch(`${base}/live/${sessionId}/${drawings[index].drawingId}`, {
            headers: { authorization: `Bearer ${tokens[count + index]}` }, signal: AbortSignal.timeout(30000),
          });
        }
        if (response.status === 503) { await delay(25); continue; }
        const body = await response.json();
        await delay(25);
        assert.equal(response.status, 200);
        assert.equal(body.revision, expectedRevision);
        assert.equal(Buffer.from(body.png, "base64").subarray(1, 4).toString(), "PNG");
        times.push(performance.now() - start);
        return body.png;
      }
      throw Error("retryLimit");
    }
    async function readAll(revision) {
      const results = [];
      for (let i = 0; i < count; i += 4) {
        results.push(...await Promise.all(Array.from({ length: Math.min(4, count - i) }, (_, n) => read(i + n, revision))));
      }
      return results;
    }
    const baseline = await readAll(0);
    for (let i = 0; i < count; i++) {
      const d = drawings[i];
      const response = await fetch(`${base}/live/${sessionId}/${d.drawingId}`, {
        method: "POST", headers: { authorization: `Bearer ${tokens[i]}`, "content-type": "application/json" },
        body: JSON.stringify({
        expectedPhaseRevision: d.revision, segment: { formatVersion: 1, drawingId: d.drawingId, opId: randomUUID(),
          baseRevision: 0, sequence: 0, layerId: d.layerId, tool: "pen", color: "#ff0000ff", sizePx: 8,
          points: [{ x: 0.5, y: 0.5, pressure: 1 }] },
        }), signal: AbortSignal.timeout(30000),
      });
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.accepted, true);
    }
    const previews = await readAll(0);
    for (let i = 0; i < count; i++) assert.notEqual(previews[i], baseline[i]);
    for (let i = 0; i < count; i++) {
      const d = drawings[i];
      const operation = { formatVersion: 1, drawingId: d.drawingId, opId: randomUUID(), baseRevision: 0, kind: "shape",
        payload: { layerId: d.layerId, shape: "rectangle", start: { x: 0.4, y: 0.4, pressure: 1 },
          end: { x: 0.6, y: 0.6, pressure: 1 }, color: "#ff0000ff", sizePx: 8, filled: true } };
      const revision = await platform.drawings.write(actors[i], d.drawingId, { sessionId, commandId: randomUUID(),
        expectedPhaseRevision: d.revision, operations: [operation] });
      assert.equal(revision.result.drawingRevision, 1);
    }
    const committed = await readAll(1);
    // Collect at least 100 successful reads per scenario so the deterministic
    // impairment schedule has enough attempts to exercise the configured rate.
    for (let samples = 0; samples < 100; samples += count) {
      const recovered = await readAll(1);
      assert.deepEqual(recovered, committed);
    }
    assert.ok(faults > 0);
    times.sort((a, b) => a - b);
    console.log(JSON.stringify({ painters: count, spectators: count, requests, faults, samples: times.length,
      medianMs: times[Math.ceil(times.length * 0.5) - 1], p95Ms: times[Math.ceil(times.length * 0.95) - 1],
      impairment: `25ms each direction, ${lossPercent}% configured synthetic HTTP 503 with retry`, finalRevision: 1 }));
  }
} finally {
  try {
    if (server.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  } finally {
    try { await pool.end(); } finally {
      try { if (created) await admin.query(`DROP DATABASE "${name}"`); } finally { await admin.end(); }
    }
  }
}
