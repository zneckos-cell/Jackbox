import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { CommandEnvelope, type GameView, type RoomSnapshot } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import type { Pool } from "pg";
import { createPlatform } from "../../src/platform/index.ts";
import { RoomRepository, ServerDenied, SessionRepository } from "../../src/repository.ts";

test("platform persists a private drawing game through voting", async () => {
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
  const platform = createPlatform(pool, sessions, new RoomRepository(pool, sessions));
  const host = randomUUID();
  const guest = randomUUID();
  const stranger = randomUUID();
  const command = (fields: object) => CommandEnvelope.parse({ schemaVersion: 1, commandId: randomUUID(), ...fields });
  try {
    await sessions.migrate();
    const settings = { ...roomFixture().settings, earlyFinish: false };
    const created = await platform.handle(host, command({ kind: "createRoom", payload: { nickname: "Host", settings } })) as
      { room: RoomSnapshot; playerId: string };
    const joined = await platform.handle(guest, command({ kind: "join", payload: { code: created.room.code, nickname: "Guest" } })) as
      { room: RoomSnapshot; playerId: string };
    assert.notEqual(created.playerId, joined.playerId);
    await assert.rejects(platform.view(stranger, "room", created.room.roomId), ServerDenied);
    const lobbyCommand = async (subject: string, kind: string, payload: object) => {
      const room = await platform.view(subject, "room", created.room.roomId) as RoomSnapshot;
      return platform.handle(subject, command({ kind, payload, roomId: room.roomId, expectedLobbyRevision: room.lobbyRevision }));
    };
    await assert.rejects(lobbyCommand(guest, "lockRoom", { locked: true }), ServerDenied);
    for (const subject of [host, guest]) await lobbyCommand(subject, "setReady", { ready: true });
    for (const subject of [host, guest]) await lobbyCommand(subject, "confirmStart", {});
    const room = await platform.view(host, "room", created.room.roomId) as RoomSnapshot;
    const sessionId = room.activeSessionSummary?.sessionId;
    assert.ok(sessionId);
    const view = async (subject: string) => await platform.view(subject, "session", sessionId) as GameView;
    const gameCommand = async (subject: string, kind: string, payload: object) => {
      const current = await view(subject);
      return platform.handle(subject, command({ kind, payload, roomId: room.roomId, sessionId,
        expectedPhaseRevision: current.phaseRevision }));
    };
    await assert.rejects(platform.view(stranger, "session", sessionId), ServerDenied);
    const views = await Promise.all([view(host), view(guest)]);
    const chooser = views.findIndex((v) => v.phase.phaseKey === "promptSelect" && v.phase.selection.kind === "choosing");
    assert.ok(chooser >= 0);
    const selection = views[chooser]?.phase;
    if (selection?.phaseKey !== "promptSelect" || selection.selection.kind !== "choosing") throw Error("missingOptions");
    const option = selection.selection.options[0];
    await gameCommand([host, guest][chooser] ?? host, "selectPrompt", { choice: { source: "catalog", promptId: option.id } });
    const drawViews = await Promise.all([view(host), view(guest)]);
    const ids = drawViews.map((v) => {
      if (v.phase.phaseKey !== "draw" || !v.phase.drawingId) throw Error("missingDrawing");
      return v.phase.drawingId;
    });
    const hostDrawing = ids[0];
    const guestDrawing = ids[1];
    assert.ok(hostDrawing && guestDrawing);
    const write = async (subject: string, drawingId: string, operations?: unknown[]) => platform.drawings.write(subject, drawingId, {
      sessionId, commandId: randomUUID(), expectedPhaseRevision: drawViews[0]?.phaseRevision,
      ...(operations ? { operations } : {}),
    });
    await assert.rejects(write(guest, hostDrawing), ServerDenied);
    const written = await write(host, hostDrawing) as { result: { layerId: string; drawingRevision: number } };
    const layerId = written.result.layerId;
    const op = { formatVersion: 1, drawingId: hostDrawing, opId: randomUUID(), baseRevision: 0, kind: "shape",
      payload: { layerId, shape: "rectangle", start: { x: 0, y: 0, pressure: 1 }, end: { x: 0.1, y: 0.1, pressure: 1 },
        color: "#ff0000ff", sizePx: 1, filled: true } };
    const changed = await write(host, hostDrawing, [op]) as { result: { drawingRevision: number } };
    assert.equal(changed.result.drawingRevision, 1);
    await write(guest, guestDrawing);
    await gameCommand(host, "submitDrawing", { drawingId: hostDrawing, expectedRevision: 1 });
    await gameCommand(guest, "submitDrawing", { drawingId: guestDrawing, expectedRevision: 0 });
    const frozenRows = await db.query<{ frozen_ref: { finalImageRef: string } }>("SELECT frozen_ref FROM jb_drawings WHERE frozen_ref IS NOT NULL");
    const ref = frozenRows.rows[0]?.frozen_ref.finalImageRef;
    assert.ok(ref);
    await assert.rejects(platform.drawings.image(host, ref), ServerDenied);
    const expire = async () => {
      const due = Date.now() - 1;
      await db.query(`UPDATE jb_sessions SET state=jsonb_set(jsonb_set(state,'{clock,deadlineMs}',to_jsonb($2::bigint)),
        '{data,platform,game,phase,clock,deadlineMs}',to_jsonb($2::bigint)) WHERE id=$1`, [sessionId, due]);
      await db.query("UPDATE jb_deadlines SET due_at_ms=$3 WHERE session_id=$1 AND phase_revision=$2",
        [sessionId, (await view(host)).phaseRevision, due]);
      const job = await sessions.claim();
      assert.ok(job);
      assert.equal(await sessions.runJob(job, platform.expire), true);
      assert.equal(await sessions.runJob(job, platform.expire), false);
    };
    await expire();
    const voting = await view(host);
    assert.equal(voting.phase.phaseKey, "voting");
    await assert.rejects(write(host, hostDrawing), ServerDenied);
    if (voting.phase.phaseKey !== "voting") throw Error("missingVoting");
    const voter = voting.phase.canVote ? host : guest;
    const voterView = await view(voter);
    if (voterView.phase.phaseKey !== "voting") throw Error("missingVoting");
    const image = await platform.drawings.image(voter, voterView.phase.imageRef);
    assert.equal(Buffer.from(image).subarray(1, 4).toString(), "PNG");
    await assert.rejects(platform.drawings.image(stranger, voterView.phase.imageRef), ServerDenied);
    await gameCommand(voter, "vote", { drawingId: voterView.phase.drawingId, rating: 8 });
    await assert.rejects(gameCommand(voter, "vote", { drawingId: voterView.phase.drawingId, rating: 9 }));
  } finally { await db.close(); }
});

test("members can leave and host ownership transfers in lobby and active rooms", async () => {
  const db = new PGlite();
  const query = async (sql: string, args?: unknown[]) => {
    if (sql.includes("CREATE TABLE")) { await db.exec(sql); return { rows: [] }; }
    return db.query(sql, args);
  };
  const pool = { query, connect: async () => ({ query, release() {} }) } as unknown as Pool;
  const sessions = new SessionRepository(pool);
  const platform = createPlatform(pool, sessions, new RoomRepository(pool, sessions));
  const command = (fields: object) => CommandEnvelope.parse({ schemaVersion: 1, commandId: randomUUID(), ...fields });
  try {
    await sessions.migrate();
    for (const active of [false, true]) for (const hostFirst of [false, true]) {
      const host = randomUUID(), guest = randomUUID();
      const created = await platform.handle(host, command({ kind: "createRoom", payload: { nickname: "Host", settings: roomFixture().settings } })) as { room: RoomSnapshot };
      const roomId = created.room.roomId;
      await platform.handle(guest, command({ kind: "join", payload: { code: created.room.code, nickname: "Guest" } }));
      const room = async (subject: string) => await platform.view(subject, "room", roomId) as RoomSnapshot;
      if (active) for (const kind of ["setReady", "confirmStart"]) for (const subject of [host, guest]) {
        const current = await room(subject);
        await platform.handle(subject, command({ kind, roomId, expectedLobbyRevision: current.lobbyRevision,
          payload: kind === "setReady" ? { ready: true } : {} }));
      }
      const leaving = hostFirst ? host : guest, remaining = hostFirst ? guest : host;
      await platform.handle(leaving, command({ kind: "leave", roomId, payload: {} }));
      const after = await room(remaining);
      assert.equal(after.players.length, 1);
      assert.equal(after.players[0]?.playerId, after.hostPlayerId);
      await assert.rejects(room(leaving), ServerDenied);
      await platform.handle(remaining, command({ kind: "leave", roomId, payload: {} }));
      await assert.rejects(room(remaining), ServerDenied);
    }
  } finally { await db.close(); }
});
