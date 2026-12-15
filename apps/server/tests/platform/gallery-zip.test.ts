import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { DrawVoteSession } from "@jackbox/draw-and-vote/session";
import { CommandEnvelope, defaultGalleryQuery, type GameView, type RoomSnapshot } from "@jackbox/types";
import { DrawingId } from "@jackbox/types/drawing";
import { roomFixture } from "@jackbox/types/testing";
import type { Pool } from "pg";
import { createPlatform } from "../../src/platform/index.ts";
import { pack, unpack } from "../../src/platform/game.ts";
import { RoomRepository, ServerDenied, SessionRepository } from "../../src/repository.ts";

test("gallery export requires membership and gallery phase and includes every unfiltered page", async () => {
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
  const outsider = randomUUID();
  const command = (fields: object) => CommandEnvelope.parse({ schemaVersion: 1, commandId: randomUUID(), ...fields });
  try {
    await sessions.migrate();
    const created = await platform.handle(host, command({ kind: "createRoom", payload: {
      nickname: "Host", settings: roomFixture().settings,
    } })) as { room: RoomSnapshot; playerId: string };
    await platform.handle(guest, command({ kind: "join", payload: { code: created.room.code, nickname: "Guest" } }));
    const roomId = created.room.roomId;
    const lobby = async () => await platform.view(host, "room", roomId) as RoomSnapshot;
    const lobbyCommand = async (actor: string, kind: string, payload: object) =>
      platform.handle(actor, command({ kind, payload, roomId, expectedLobbyRevision: (await lobby()).lobbyRevision }));
    for (const actor of [host, guest]) await lobbyCommand(actor, "setReady", { ready: true });
    for (const actor of [host, guest]) await lobbyCommand(actor, "confirmStart", {});
    const sessionId = (await lobby()).activeSessionSummary?.sessionId;
    assert.ok(sessionId);
    await assert.rejects(platform.drawings.galleryZip(host, sessionId), ServerDenied);
    await assert.rejects(platform.drawings.galleryZip(outsider, sessionId), ServerDenied);
    const { state } = await sessions.read(sessionId, host, () => true);
    const data = unpack(state);
    const game = data.game as DrawVoteSession;
    const authorId = game.order[0];
    assert.ok(authorId);
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    // Seed a large immutable gallery to exercise pagination without rendering 145 images.
    const finals = [];
    for (let i = 0; i < 145; i++) {
      const drawingId = DrawingId.parse(randomUUID());
      const presentationId = DrawingId.parse(randomUUID());
      const imageRef = randomUUID() as (typeof game.finals)[number]["imageRef"];
      finals.push({ authorId, drawingId, presentationId, imageRef });
      await db.query("INSERT INTO jb_drawings(session_id,drawing_id,owner_id,phase_revision,revision,journal,frozen_ref,png) VALUES($1,$2,$3,0,0,$4,$5,$6)",
        [sessionId, drawingId, authorId, Buffer.alloc(0), JSON.stringify({ finalImageRef: imageRef }), png]);
    }
    game.phase = { ...game.phase, phaseKey: "gallery", phaseRevision: game.phase.phaseRevision + 1,
      clock: { paused: false, deadlineMs: null } };
    game.completedRounds = [
      { roundIndex: 0, chooserId: authorId, prompt: "Alpha", assignments: [], finals: finals.slice(0, 70), votes: [], reactions: [] },
      { roundIndex: 1, chooserId: authorId, prompt: "Beta", assignments: [], finals: finals.slice(70), votes: [], reactions: [] },
    ];
    game.galleryQuery = { ...defaultGalleryQuery, filters: { prompt: "Alpha" } };
    await db.query("UPDATE jb_sessions SET state=$2 WHERE id=$1", [sessionId, JSON.stringify(pack(data))]);
    const view = await platform.view(host, "session", sessionId) as GameView;
    assert.ok(view.phase.phaseKey === "gallery" && view.phase.presentation);
    assert.equal(view.phase.presentation.entries.length, 70);
    await assert.rejects(platform.drawings.galleryZip(outsider, sessionId), ServerDenied);
    const zip = Buffer.from(await platform.drawings.galleryZip(guest, sessionId));
    let offset = 0;
    const files: string[] = [];
    let metadata: { entries: unknown[] } | undefined;
    while (zip.readUInt32LE(offset) === 0x04034b50) {
      const length = zip.readUInt32LE(offset + 18);
      const nameLength = zip.readUInt16LE(offset + 26);
      const name = zip.toString("ascii", offset + 30, offset + 30 + nameLength);
      const start = offset + 30 + nameLength;
      files.push(name);
      if (name === "metadata.json") metadata = JSON.parse(zip.toString("utf8", start, start + length));
      offset = start + length;
    }
    assert.equal(files.length, 146);
    assert.ok(files.includes("0145.png"));
    assert.equal(metadata?.entries.length, 145);
  } finally { await db.close(); }
});
