import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { CommandEnvelope, type GameView, type RoomSnapshot, type SessionId } from "@jackbox/types";
import { DrawingId } from "@jackbox/types/drawing";
import { roomFixture } from "@jackbox/types/testing";
import type { Pool } from "pg";
import { createPlatform } from "../../src/platform/index.ts";
import { LivePreviews } from "../../src/platform/live.ts";
import { RoomRepository, ServerDenied, SessionRepository } from "../../src/repository.ts";

test("live buffer limits rate, expires segments and isolates phase and revision", () => {
  let time = 0;
  const live = new LivePreviews(() => time);
  const session = randomUUID() as SessionId;
  const drawing = DrawingId.parse(randomUUID());
  const segment = { formatVersion: 1, drawingId: drawing, opId: randomUUID(), baseRevision: 2,
    sequence: 0, layerId: randomUUID(), tool: "pen", color: "#ff0000ff", sizePx: 3,
    points: [{ x: 0.5, y: 0.5, pressure: 1 }] };
  assert.equal(live.publish(session, 4, segment), true);
  assert.equal(live.publish(session, 4, segment), false);
  assert.equal(live.read(session, drawing, 4, 2).length, 1);
  assert.equal(live.read(session, drawing, 5, 2).length, 0);
  assert.equal(live.read(session, drawing, 4, 3).length, 0);
  for (let i = 0; i < 20; i++) assert.equal(live.allowRequest("writer"), true);
  assert.equal(live.allowRequest("writer"), false);
  assert.equal(live.allowRequest("other"), true);
  time = 1000;
  assert.equal(live.allowRequest("writer"), true);
  time = 8000;
  assert.equal(live.read(session, drawing, 4, 2).length, 0);
});

test("live drawing access checks assignment, phase, layer and revision", async () => {
  const db = new PGlite();
  const query = async (sql: string, args?: unknown[]) => {
    if (sql.includes("CREATE TABLE")) { await db.exec(sql); return { rows: [] }; }
    return db.query(sql, args);
  };
  const client = { query, release() {} };
  const pool = { query, connect: async () => client } as unknown as Pool;
  const sessions = new SessionRepository(pool);
  const platform = createPlatform(pool, sessions, new RoomRepository(pool, sessions));
  const host = randomUUID();
  const guest = randomUUID();
  const spectator = randomUUID();
  const outsider = randomUUID();
  const command = (fields: object) => CommandEnvelope.parse({ schemaVersion: 1, commandId: randomUUID(), ...fields });
  try {
    await sessions.migrate();
    const created = await platform.handle(host, command({ kind: "createRoom", payload: {
      nickname: "Host", settings: roomFixture().settings,
    } })) as { room: RoomSnapshot };
    const roomId = created.room.roomId;
    await platform.handle(guest, command({ kind: "join", payload: { code: created.room.code, nickname: "Guest" } }));
    await platform.handle(spectator, command({ kind: "join", payload: { code: created.room.code, nickname: "Watcher" } }));
    const lobby = async () => await platform.view(host, "room", roomId) as RoomSnapshot;
    const sendLobby = async (subject: string, kind: string, payload: object) => {
      const room = await lobby();
      return platform.handle(subject, command({ kind, payload, roomId, expectedLobbyRevision: room.lobbyRevision }));
    };
    const watcher = (await lobby()).players.find((p) => p.nickname === "Watcher");
    assert.ok(watcher);
    await sendLobby(host, "setRole", { targetPlayerId: watcher.playerId, role: "spectator" });
    for (const actor of [host, guest]) await sendLobby(actor, "setReady", { ready: true });
    for (const actor of [host, guest]) await sendLobby(actor, "confirmStart", {});
    const sessionId = (await lobby()).activeSessionSummary?.sessionId;
    assert.ok(sessionId);
    const view = async (actor: string) => await platform.view(actor, "session", sessionId) as GameView;
    const views = await Promise.all([view(host), view(guest)]);
    const chooser = views.findIndex((v) => v.phase.phaseKey === "promptSelect" && v.phase.selection.kind === "choosing");
    const selection = views[chooser]?.phase;
    assert.ok(selection?.phaseKey === "promptSelect" && selection.selection.kind === "choosing");
    await platform.handle([host, guest][chooser] ?? host, command({ kind: "selectPrompt", roomId, sessionId,
      expectedPhaseRevision: views[chooser]?.phaseRevision, payload: { choice: { source: "catalog", promptId: selection.selection.options[0].id } },
    }));
    const drawing = await view(host);
    assert.ok(drawing.phase.phaseKey === "draw" && drawing.phase.drawingId);
    const drawingId = drawing.phase.drawingId;
    const written = await platform.drawings.write(host, drawingId, {
      sessionId, commandId: randomUUID(), expectedPhaseRevision: drawing.phaseRevision,
    }) as { result: { layerId: string } };
    const segment = { formatVersion: 1, drawingId, opId: randomUUID(), baseRevision: 0, sequence: 0,
      layerId: written.result.layerId, tool: "pen", color: "#ff0000ff", sizePx: 3,
      points: [{ x: 0.5, y: 0.5, pressure: 1 }] };
    const publish = (actor: string, patch: object = {}, revision = drawing.phaseRevision) =>
      platform.drawings.live.publish(actor, sessionId, drawingId, { expectedPhaseRevision: revision, segment: { ...segment, ...patch } });
    const blank = await platform.drawings.live.read(spectator, sessionId, drawingId);
    assert.deepEqual(await publish(host), { accepted: true });
    await assert.rejects(publish(guest), ServerDenied);
    await assert.rejects(publish(host, { baseRevision: 1 }), ServerDenied);
    await assert.rejects(publish(host, { layerId: randomUUID() }), ServerDenied);
    await assert.rejects(publish(host, {}, drawing.phaseRevision + 1), ServerDenied);
    await assert.rejects(platform.drawings.live.read(host, sessionId, drawingId), ServerDenied);
    await assert.rejects(platform.drawings.live.read(guest, sessionId, drawingId), ServerDenied);
    await assert.rejects(platform.drawings.live.read(outsider, sessionId, drawingId), ServerDenied);
    const read = await platform.drawings.live.read(spectator, sessionId, drawingId);
    assert.equal(read.revision, 0);
    assert.equal(Buffer.from(read.png, "base64").subarray(1, 4).toString(), "PNG");
    assert.notEqual(read.png, blank.png);
    assert.equal("journal" in read, false);
    assert.equal("previews" in read, false);
  } finally { await db.close(); }
});
