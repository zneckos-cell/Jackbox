import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PlayerId, RoomSnapshot } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import { createMockMembershipFixture } from "../src/testing/reconnect.ts";

const initialRoom = roomFixture();
const hostId = initialRoom.hostPlayerId;

test("R06 reconnect uses a separate credential and preserves one PlayerId", () => {
  const membership = createMockMembershipFixture(initialRoom);
  const joined = membership.join(initialRoom.code, "Mira");
  assert.equal(joined.ok, true);
  if (!joined.ok) return;

  assert.notEqual(joined.membership.credential, initialRoom.code);
  assert.equal(joined.room.players.filter((player) => player.playerId === joined.membership.playerId).length, 1);

  const disconnected = membership.disconnect(joined.membership.credential);
  assert.equal(disconnected.ok, true);
  if (!disconnected.ok) return;
  assert.equal(disconnected.playerId, joined.membership.playerId);
  assert.equal(disconnected.room.players.find((player) => player.playerId === joined.membership.playerId)?.connected, false);

  const resumed = membership.reconnect(joined.membership.credential);
  assert.equal(resumed.ok, true);
  if (!resumed.ok) return;
  assert.equal(resumed.playerId, joined.membership.playerId);
  assert.equal(resumed.room.players.filter((player) => player.playerId === resumed.playerId).length, 1);
  assert.equal(resumed.room.players.find((player) => player.playerId === resumed.playerId)?.connected, true);
});

test("R06 neither the room code nor another room's credential resumes membership", () => {
  const roomA = createMockMembershipFixture(initialRoom);
  const otherPlayers = initialRoom.players.map((player, index) => ({
    ...player,
    playerId: index === 0 ? randomUUID() : player.playerId,
    isHost: index === 0,
  }));
  const otherRoom = RoomSnapshot.parse({
    ...initialRoom,
    roomId: randomUUID(),
    code: "ZXCVBN",
    hostPlayerId: otherPlayers[0]?.playerId,
    players: otherPlayers,
  });
  const roomB = createMockMembershipFixture(otherRoom);
  const joined = roomA.join(initialRoom.code, "Mira");
  assert.equal(joined.ok, true);
  if (!joined.ok) return;

  assert.deepEqual(roomA.reconnect(initialRoom.code as never), { ok: false, errorCode: "denied" });
  assert.deepEqual(roomB.reconnect(joined.membership.credential), { ok: false, errorCode: "denied" });
  assert.equal(roomA.snapshot().players.length, initialRoom.players.length + 1);
});

test("R05 a successful host kick removes the player and revokes reconnect", () => {
  const membership = createMockMembershipFixture(initialRoom);
  const joined = membership.join(initialRoom.code, "Mira");
  assert.equal(joined.ok, true);
  if (!joined.ok) return;

  assert.equal(membership.kick(hostId, joined.membership.playerId), null);
  assert.equal(membership.snapshot().players.some((player) => player.playerId === joined.membership.playerId), false);
  assert.deepEqual(membership.reconnect(joined.membership.credential), { ok: false, errorCode: "denied" });
});

test("failed kick leaves membership and its reconnect credential valid", () => {
  const membership = createMockMembershipFixture(initialRoom);
  const joined = membership.join(initialRoom.code, "Mira");
  assert.equal(joined.ok, true);
  if (!joined.ok) return;

  assert.equal(membership.kick(joined.membership.playerId, hostId), "denied");
  assert.equal(membership.reconnect(joined.membership.credential).ok, true);
});

test("join applies the room code, lock, nickname and mid-game spectator gates", () => {
  const membership = createMockMembershipFixture(initialRoom);
  assert.deepEqual(membership.join("ABC123", "Mira"), { ok: false, errorCode: "denied" });
  assert.deepEqual(membership.join(initialRoom.code, "robin"), { ok: false, errorCode: "invalid" });
  assert.deepEqual(membership.join(initialRoom.code, initialRoom.players[0]?.nickname ?? ""), {
    ok: false,
    errorCode: "invalid",
  });
  membership.setLocked(true);
  assert.deepEqual(membership.join(initialRoom.code, "Mira"), { ok: false, errorCode: "roomLocked" });

  const playingRoom = RoomSnapshot.parse({
    ...initialRoom,
    activeSessionSummary: { sessionId: randomUUID(), phaseKey: "draw", phaseRevision: 1 },
  });
  const duringGame = createMockMembershipFixture(playingRoom);
  const joined = duringGame.join(playingRoom.code, "Mira");
  assert.equal(joined.ok, true);
  if (joined.ok) {
    assert.equal(joined.room.players.at(-1)?.role, "spectator");
    assert.equal(joined.room.players.at(-1)?.ready, false);
  }
});

function readyLobby(activeCount: number, confirmed = false) {
  const room = roomFixture();
  const host = room.players.find((player) => player.isHost);
  assert.ok(host);
  host.ready = true;
  host.startConfirmed = true;
  room.players = [
    host,
    ...Array.from({ length: activeCount - 1 }, (_, index) => ({
      ...host,
      playerId: PlayerId.parse(randomUUID()),
      nickname: `Guest${index}`,
      isHost: false,
      startConfirmed: confirmed,
    })),
  ];
  return room;
}

test("R04 active join clears Start but preserves Ready and advances one revision", () => {
  const room = readyLobby(2);
  const fixture = createMockMembershipFixture(room);
  const result = fixture.join(room.code, "Mira");
  assert.ok(result.ok);
  assert.equal(result.room.lobbyRevision, room.lobbyRevision + 1);
  assert.deepEqual(result.room.players.map((p) => p.ready), [true, true, false]);
  assert.ok(result.room.players.every((p) => !p.startConfirmed));
  assert.equal(room.players[0]?.startConfirmed, true);
});

test("R04 a join cannot reopen the lobby after the final confirmation", () => {
  const room = readyLobby(2, true);
  const fixture = createMockMembershipFixture(room);
  const result = fixture.join(room.code, "Mira");
  assert.equal(!result.ok && result.errorCode, "conflict");
  assert.deepEqual(fixture.snapshot(), room);
});

test("R04 spectator join preserves Start and a full room rejects entry atomically", () => {
  const room = readyLobby(12);
  const fixture = createMockMembershipFixture(room);
  const joined = fixture.join(room.code, "Mira");
  assert.ok(joined.ok);
  assert.equal(joined.room.players.at(-1)?.role, "spectator");
  assert.deepEqual(joined.room.players.slice(0, 12), room.players);
  const spectator = joined.room.players.at(-1);
  assert.ok(spectator);
  const full = joined.room;
  while (full.players.length < 64) {
    full.players.push({ ...spectator, playerId: PlayerId.parse(randomUUID()), nickname: `Viewer${full.players.length}` });
  }
  const crowded = createMockMembershipFixture(full);
  const extra = crowded.join(room.code, "Extra");
  assert.equal(!extra.ok && extra.errorCode, "conflict");
  assert.deepEqual(crowded.snapshot(), full);
});

test("R05 a lock blocks new arrivals but preserves reconnect for a disconnected member", () => {
  const fixture = createMockMembershipFixture(initialRoom);
  const joined = fixture.join(initialRoom.code, "Mira");
  assert.ok(joined.ok);
  const { playerId, credential } = joined.membership;
  assert.ok(fixture.disconnect(credential).ok);
  fixture.setLocked(true);
  const newcomer = fixture.join(initialRoom.code, "New");
  assert.equal(!newcomer.ok && newcomer.errorCode, "roomLocked");
  const resumed = fixture.reconnect(credential);
  assert.ok(resumed.ok);
  assert.equal(resumed.playerId, playerId);
  assert.deepEqual(resumed.room.players, joined.room.players);
  assert.deepEqual(fixture.reconnect(credential), resumed);
});
