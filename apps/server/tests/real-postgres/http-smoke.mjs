import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { roomFixture } from "@jackbox/types/testing";
import pg from "pg";

const database = new URL(process.env.JACKBOX_TEST_PG_URL ?? "");
if (database.hostname !== "127.0.0.1" || database.protocol !== "postgresql:" || database.pathname !== "/postgres")
  throw Error("isolatedLoopbackDatabaseRequired");
const listener = createServer();
listener.listen(0, "127.0.0.1");
await once(listener, "listening");
const address = listener.address();
if (!address || typeof address === "string") throw Error("invalidPort");
const port = address.port;
await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
const secret = randomBytes(32).toString("hex");
const entry = fileURLToPath(new URL("../../dist/src/main.js", import.meta.url));
const pool = new pg.Pool({ connectionString: database.href });
let child;
const base = `http://127.0.0.1:${port}`;
async function start() {
  child = spawn(process.execPath, [entry], {
    env: { ...process.env, DATABASE_URL: database.href, JACKBOX_GUEST_SECRET: secret, PORT: String(port) },
    stdio: "ignore",
  });
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw Error("serverExited");
    try { if ((await fetch(`${base}/health`)).ok) return; } catch {}
    await delay(100);
  }
  throw Error("serverStartupTimeout");
}
async function stop() {
  if (!child || child.exitCode !== null) return;
  const exited = once(child, "exit");
  child.kill();
  await exited;
  child = undefined;
}
async function request(path, token, body) {
  const response = await fetch(`${base}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
}
try {
  await start();
  const host = (await request("/guest", null, {})).body.token;
  const guest = (await request("/guest", null, {})).body.token;
  const stranger = (await request("/guest", null, {})).body.token;
  const command = (fields) => ({ schemaVersion: 1, commandId: randomUUID(), ...fields });
  const send = async (token, fields) => request("/commands", token, command(fields));
  const created = await send(host, { kind: "createRoom", payload: { nickname: "Host", settings: roomFixture().settings } });
  assert.equal(created.status, 200);
  const roomId = created.body.room.roomId;
  assert.equal((await send(guest, { kind: "join", payload: { code: created.body.room.code, nickname: "Guest" } })).status, 200);
  assert.equal((await request(`/rooms/${roomId}`, stranger)).status, 403);
  for (const [kind, payload] of [["setReady", { ready: true }], ["confirmStart", {}]]) {
    for (const token of [host, guest]) {
      const room = (await request(`/rooms/${roomId}`, token)).body;
      assert.equal((await send(token, { kind, payload, roomId, expectedLobbyRevision: room.lobbyRevision })).status, 200);
    }
  }
  const room = (await request(`/rooms/${roomId}`, host)).body;
  const sessionId = room.activeSessionSummary.sessionId;
  const views = await Promise.all([host, guest].map((token) => request(`/sessions/${sessionId}`, token)));
  const index = views.findIndex((v) => v.body.phase.selection?.kind === "choosing");
  assert.ok(index >= 0);
  const selection = views[index].body;
  assert.equal((await send([host, guest][index], { kind: "selectPrompt", roomId, sessionId,
    expectedPhaseRevision: selection.phaseRevision, payload: { choice: { source: "catalog", promptId: selection.phase.selection.options[0].id } },
  })).status, 200);
  await stop();
  await start();
  const restored = await request(`/sessions/${sessionId}`, host);
  assert.equal(restored.body.phase.phaseKey, "draw");
  assert.equal((await request(`/sessions/${sessionId}`, stranger)).status, 403);
  // Force the persisted deadline due while the API is running, then observe its worker.
  await pool.query(`UPDATE jb_sessions SET state=jsonb_set(jsonb_set(state,'{clock,deadlineMs}','0'),
    '{data,platform,game,phase,clock,deadlineMs}','0') WHERE id=$1`, [sessionId]);
  await pool.query("UPDATE jb_deadlines SET due_at_ms=0 WHERE session_id=$1 AND phase_revision=$2", [sessionId, restored.body.phaseRevision]);
  let phase;
  for (let i = 0; i < 100; i++) {
    phase = (await request(`/sessions/${sessionId}`, host)).body.phase.phaseKey;
    if (phase !== "draw") break;
    await delay(100);
  }
  assert.equal(phase, "roundResults");
  console.log("HTTP lobby, private access, restart and deadline worker verified");
} finally {
  await stop();
  await pool.end();
}
