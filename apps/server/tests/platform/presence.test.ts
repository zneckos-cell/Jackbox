import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PlayerId, SessionId } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import type { Pool } from "pg";
import { SessionRepository } from "../../src/repository.ts";
import { pack, startGame, unpack } from "../../src/platform/game.ts";
import { createLobby, joinLobby } from "../../src/platform/lobby.ts";
import { PresenceService } from "../../src/platform/presence.ts";

test("presence expires, transfers host after grace, reconnects and updates session atomically", async () => {
  const db = new PGlite();
  const query = async (sql: string, args?: unknown[]) => {
    if (sql.includes("CREATE TABLE")) { await db.exec(sql); return { rows: [] }; }
    return db.query(sql, args);
  };
  const client = { query, release() {} };
  const pool = { query, connect: async () => client } as unknown as Pool;
  const sessions = new SessionRepository(pool);
  const fixture = roomFixture();
  let lobby = createLobby({ roomId: fixture.roomId, code: fixture.code, playerId: PlayerId.parse(randomUUID()),
    subject: "host", nickname: "Host", settings: fixture.settings, now: Date.now() });
  const joined = joinLobby(lobby, "guest", "Guest", PlayerId.parse(randomUUID()), Date.now());
  if (typeof joined === "string") throw Error(joined);
  lobby = joined;
  const game = startGame(lobby, SessionId.parse(randomUUID()), Date.now());
  lobby = { ...lobby, room: { ...lobby.room, activeSessionSummary: {
    sessionId: game.sessionId, phaseKey: game.game.phase.phaseKey, phaseRevision: game.game.phase.phaseRevision,
  } } };
  try {
    await sessions.migrate();
    await sessions.create(pack({ ...game, lobby }));
    await db.query("INSERT INTO jb_rooms(id,code,revision,state) VALUES($1,$2,0,$3)",
      [lobby.room.roomId, lobby.room.code, { roomId: lobby.room.roomId, code: lobby.room.code, data: lobby }]);
    const presence = new PresenceService(pool, sessions);
    await presence.touch(lobby.room.roomId, "host");
    await presence.touch(lobby.room.roomId, "guest");
    await assert.rejects(presence.touch(lobby.room.roomId, "outsider"));
    await db.query("UPDATE jb_presence SET last_seen_ms=last_seen_ms-11000,next_check_ms=0 WHERE subject='host'");
    assert.equal(await presence.sweep(), 1);
    const readRoom = async () => (await db.query<{ state: { data: typeof lobby } }>("SELECT state FROM jb_rooms")).rows[0]?.state.data;
    let updated = await readRoom();
    assert.ok(updated);
    assert.equal(updated.room.players.find((p) => p.isHost)?.connected, false);
    assert.equal(updated.room.hostPlayerId, lobby.room.hostPlayerId);
    await db.query("UPDATE jb_presence SET last_seen_ms=last_seen_ms-31000,next_check_ms=0 WHERE subject='host'");
    await db.query("UPDATE jb_presence SET last_seen_ms=last_seen_ms-11000,next_check_ms=0 WHERE subject='guest'");
    await presence.sweep();
    updated = await readRoom();
    assert.ok(updated);
    assert.equal(updated.room.hostPlayerId, lobby.room.hostPlayerId);
    assert.ok(updated.room.players.every((p) => !p.connected));
    // A returning guest is now an eligible successor.
    await presence.touch(lobby.room.roomId, "guest");
    await presence.sweep();
    updated = await readRoom();
    assert.ok(updated);
    assert.equal(updated.room.hostPlayerId, lobby.members.find((m) => m.subject === "guest")?.playerId);
    const stored = (await db.query<{ state: ReturnType<typeof pack> }>("SELECT state FROM jb_sessions")).rows[0]?.state;
    assert.ok(stored);
    assert.equal(unpack(stored).lobby.room.hostPlayerId, updated.room.hostPlayerId);
    const reconnected = await presence.touch(lobby.room.roomId, "host");
    assert.equal(reconnected.room.players.find((p) => p.playerId === lobby.room.hostPlayerId)?.connected, true);
    assert.equal(reconnected.room.hostPlayerId, updated.room.hostPlayerId);
    const stale = structuredClone(reconnected);
    stale.members = stale.members.filter((m) => m.subject !== "host");
    await db.query("UPDATE jb_rooms SET state=$1", [{ roomId: stale.room.roomId, code: stale.room.code, data: stale }]);
    await presence.sweep();
    const removed = await db.query("SELECT subject FROM jb_presence WHERE subject='host'");
    assert.equal(removed.rows.length, 0);
  } finally { await db.close(); }
});

test("idle input demotes only surplus active players and transfers an idle host", async () => {
  const db = new PGlite();
  const query = async (sql: string, args?: unknown[]) => {
    if (sql.includes("CREATE TABLE")) { await db.exec(sql); return { rows: [] }; }
    return db.query(sql, args);
  };
  const pool = { query, connect: async () => ({ query, release() {} }) } as unknown as Pool;
  const sessions = new SessionRepository(pool);
  const fixture = roomFixture();
  let lobby = createLobby({ roomId: fixture.roomId, code: fixture.code, playerId: PlayerId.parse(randomUUID()),
    subject: "host", nickname: "Host", settings: fixture.settings, now: Date.now() });
  for (const name of ["one", "two", "three"]) {
    const joined = joinLobby(lobby, name, name, PlayerId.parse(randomUUID()), Date.now());
    if (typeof joined === "string") throw Error(joined);
    lobby = joined;
  }
  try {
    await sessions.migrate();
    const game = startGame(lobby, SessionId.parse(randomUUID()), Date.now());
    lobby = { ...lobby, room: { ...lobby.room, activeSessionSummary: {
      sessionId: game.sessionId, phaseKey: game.game.phase.phaseKey, phaseRevision: game.game.phase.phaseRevision,
    } } };
    await sessions.create(pack({ ...game, lobby }));
    await db.query("INSERT INTO jb_rooms(id,code,revision,state) VALUES($1,$2,0,$3)",
      [lobby.room.roomId, lobby.room.code, { roomId: lobby.room.roomId, code: lobby.room.code, data: lobby }]);
    const presence = new PresenceService(pool, sessions);
    for (const member of lobby.members) await presence.touch(lobby.room.roomId, member.subject);
    await db.query("UPDATE jb_presence SET last_input_ms=last_input_ms-121000 WHERE subject IN ('host','two')");
    await presence.touch(lobby.room.roomId, "host"); // A heartbeat does not count as input.
    await presence.touch(lobby.room.roomId, "one", true);
    assert.equal(await presence.sweep(), 1);
    const read = async () => (await db.query<{ state: { data: typeof lobby } }>("SELECT state FROM jb_rooms")).rows[0]?.state.data;
    const updated = await read();
    assert.ok(updated);
    assert.equal(updated.room.players.filter((p) => p.role === "active").length, 2);
    assert.equal(updated.room.players.filter((p) => p.afk && p.role === "spectator").length, 2);
    assert.notEqual(updated.room.hostPlayerId, lobby.room.hostPlayerId);
    const stored = (await db.query<{ state: ReturnType<typeof pack> }>("SELECT state FROM jb_sessions")).rows[0]?.state;
    assert.ok(stored);
    assert.equal(unpack(stored).lobby.room.hostPlayerId, updated.room.hostPlayerId);
    await db.query("UPDATE jb_presence SET last_input_ms=last_input_ms-121000");
    assert.equal(await presence.sweep(), 0);
    assert.equal((await read())?.room.players.filter((p) => p.role === "active").length, 2);
  } finally { await db.close(); }
});
