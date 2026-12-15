import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { type PlayerId, RoomSnapshot } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import { applyLobbyCommand, hasStartConsensus, applyMockLobbyCommand, checkMockJoin } from "../src/lobby.ts";

const initial = roomFixture();
const host = initial.hostPlayerId;
const guest = initial.players[1]?.playerId;
const spectator = initial.players[2]?.playerId;
assert.ok(guest && spectator);

function command(room: RoomSnapshot, kind: string, payload: unknown = {}) {
  return {
    schemaVersion: 1,
    commandId: randomUUID(),
    roomId: room.roomId,
    expectedLobbyRevision: room.lobbyRevision,
    kind,
    payload,
  };
}

function accept(room: RoomSnapshot, actor: PlayerId, kind: string, payload: unknown = {}) {
  const result = applyLobbyCommand(room, actor, command(room, kind, payload));
  assert.notEqual(typeof result, "string", String(result));
  return RoomSnapshot.parse(result);
}

const oneReady = accept(initial, host, "setReady", { ready: true });
const bothReady = accept(oneReady, guest, "setReady", { ready: true });
const oneConfirmed = accept(bothReady, host, "confirmStart");

test("R02 both active players confirm separately and spectators never block", () => {
  assert.deepEqual(initial, roomFixture());
  assert.equal(applyLobbyCommand(oneReady, host, command(oneReady, "confirmStart")), "notReady");
  assert.equal(hasStartConsensus(bothReady), false);
  assert.equal(hasStartConsensus(oneConfirmed), false);
  const started = accept(oneConfirmed, guest, "confirmStart");
  assert.equal(hasStartConsensus(started), true);
  assert.equal(started.lobbyRevision, 4);
  assert.deepEqual(started.players[2], initial.players[2]);
});

test("R02 spectators cannot ready or confirm, a lone host cannot start", () => {
  assert.equal(
    applyLobbyCommand(initial, spectator, command(initial, "setReady", { ready: true })),
    "denied",
  );
  assert.equal(applyLobbyCommand(oneConfirmed, spectator, command(oneConfirmed, "confirmStart")), "denied");
  const solo = accept(oneConfirmed, host, "setRole", { targetPlayerId: guest, role: "spectator" });
  assert.equal(hasStartConsensus(solo), false);
  assert.ok(solo.players.every((p) => !p.startConfirmed));
  assert.equal(applyLobbyCommand(solo, host, command(solo, "confirmStart")), "notReady");
});

test("R03 promotion resets all confirmations and requires the new active player's Ready", () => {
  const promoted = accept(oneConfirmed, host, "setRole", { targetPlayerId: spectator, role: "active" });
  assert.equal(promoted.players[2]?.ready, false);
  assert.ok(promoted.players.every((p) => !p.startConfirmed));
  assert.equal(applyLobbyCommand(promoted, guest, command(promoted, "confirmStart")), "notReady");
  assert.equal(applyLobbyCommand(promoted, guest, command(oneConfirmed, "confirmStart")), "conflict");
});

test("R03 withdrawing Ready invalidates previous consent even after becoming ready again", () => {
  const withdrawn = accept(oneConfirmed, guest, "setReady", { ready: false });
  const readyAgain = accept(withdrawn, guest, "setReady", { ready: true });
  assert.equal(hasStartConsensus(accept(readyAgain, guest, "confirmStart")), false);
});

test("R03 settings and final confirmation exclude each other in either ordering", () => {
  const payload = { settings: { ...initial.settings, durationMs: 60000 } };
  const changed = accept(oneConfirmed, host, "setSettings", payload);
  assert.ok(changed.players.every((p) => !p.startConfirmed));
  assert.equal(applyLobbyCommand(changed, guest, command(oneConfirmed, "confirmStart")), "conflict");
  const started = accept(oneConfirmed, guest, "confirmStart");
  assert.equal(applyLobbyCommand(started, host, command(started, "setSettings", payload)), "conflict");
  assert.equal(started.settings.durationMs, 180000);
});

test("R04 deny non-host administration and client claims about identity or another room", () => {
  const admin = command(initial, "setRole", { targetPlayerId: guest, role: "spectator" });
  assert.equal(applyLobbyCommand(initial, guest, admin), "denied");
  assert.equal(
    applyLobbyCommand(initial, guest, command(initial, "setSettings", { settings: initial.settings })),
    "denied",
  );
  assert.equal(applyLobbyCommand(initial, guest, { ...admin, isHost: true }), "invalid");
  assert.equal(applyLobbyCommand(initial, host, { ...admin, roomId: randomUUID() }), "denied");
  assert.deepEqual(initial, roomFixture());
});

test("R05 transfer leaves one host, preserving roles and active confirmations", () => {
  const moved = accept(oneConfirmed, host, "transferHost", { targetPlayerId: spectator });
  assert.equal(moved.hostPlayerId, spectator);
  assert.deepEqual(
    moved.players.filter((p) => p.isHost).map((p) => p.playerId),
    [spectator],
  );
  assert.equal(moved.players[2]?.role, "spectator");
  assert.ok(moved.players[0]?.startConfirmed);
  assert.equal(moved.lobbyRevision, oneConfirmed.lobbyRevision + 1);
  assert.equal(applyLobbyCommand(moved, host, command(moved, "kick", { targetPlayerId: guest })), "denied");
  assert.equal(applyLobbyCommand(moved, spectator, command(moved, "confirmStart")), "denied");
  assert.ok(hasStartConsensus(accept(moved, guest, "confirmStart")));
  assert.equal(oneConfirmed.hostPlayerId, host);
});

test("R03/R05 removing an active player invalidates consent and stale commands", () => {
  const promoted = accept(initial, host, "setRole", { targetPlayerId: spectator, role: "active" });
  const ready = [host, guest, spectator].reduce(
    (room, id) => accept(room, id, "setReady", { ready: true }),
    promoted,
  );
  const twoConfirmed = accept(accept(ready, host, "confirmStart"), guest, "confirmStart");
  const remaining = accept(twoConfirmed, host, "kick", { targetPlayerId: spectator });
  assert.equal(remaining.players.length, 2);
  assert.ok(remaining.players.every((p) => p.ready && !p.startConfirmed));
  assert.equal(hasStartConsensus(remaining), false);
  assert.equal(applyLobbyCommand(remaining, spectator, command(remaining, "confirmStart")), "denied");
  assert.equal(applyLobbyCommand(remaining, host, command(twoConfirmed, "confirmStart")), "conflict");
});

test("R05 removing only a spectator preserves active consent", () => {
  const remaining = accept(oneConfirmed, host, "kick", { targetPlayerId: spectator });
  assert.deepEqual(remaining.players, oneConfirmed.players.slice(0, 2));
  assert.ok(hasStartConsensus(accept(remaining, guest, "confirmStart")));
});

test("R04/R05 prevent self-kick, unauthorized commands and transfer to an offline target", () => {
  const offline = RoomSnapshot.parse({
    ...initial,
    players: initial.players.map((p) => (p.playerId === guest ? { ...p, connected: false } : p)),
  });
  const transfer = command(offline, "transferHost", { targetPlayerId: guest });
  assert.equal(applyLobbyCommand(offline, host, transfer), "invalid");
  assert.equal(applyLobbyCommand(initial, guest, transfer), "denied");
  assert.equal(
    applyLobbyCommand(initial, host, command(initial, "kick", { targetPlayerId: host })),
    "invalid",
  );
  assert.equal(
    applyLobbyCommand(initial, guest, command(initial, "kick", { targetPlayerId: spectator })),
    "denied",
  );
  assert.equal(
    applyLobbyCommand(initial, host, command(initial, "kick", { targetPlayerId: randomUUID() })),
    "invalid",
  );
  assert.deepEqual(initial, roomFixture());
});

test("R05 mock lock gates new joins, survives host transfer and rejects stale unlock", () => {
  const state = { room: oneConfirmed, locked: false };
  const join = {
    commandId: randomUUID(),
    schemaVersion: 1,
    kind: "join",
    payload: { code: oneConfirmed.code, nickname: "Lin" },
  };
  const lock = command(oneConfirmed, "lockRoom", { locked: true });
  assert.equal(checkMockJoin(state, join), null);
  assert.equal(applyMockLobbyCommand(state, guest, lock), "denied");
  const locked = applyMockLobbyCommand(state, host, lock);
  assert.ok(typeof locked !== "string");
  assert.equal(checkMockJoin(locked, join), "roomLocked");
  assert.equal(locked.room.lobbyRevision, oneConfirmed.lobbyRevision + 1);
  assert.deepEqual(locked.room.players, oneConfirmed.players);
  const moved = applyMockLobbyCommand(
    locked,
    host,
    command(locked.room, "transferHost", { targetPlayerId: guest }),
  );
  assert.ok(typeof moved !== "string");
  assert.equal(checkMockJoin(moved, join), "roomLocked");
  assert.equal(
    applyMockLobbyCommand(moved, guest, command(locked.room, "lockRoom", { locked: false })),
    "conflict",
  );
  const unlocked = applyMockLobbyCommand(moved, guest, command(moved.room, "lockRoom", { locked: false }));
  assert.ok(typeof unlocked !== "string");
  assert.equal(checkMockJoin(unlocked, join), null);
  assert.equal(checkMockJoin(unlocked, { ...join, payload: { ...join.payload, code: "DEF234" } }), "denied");
});

test("R05 disconnected active players block consensus and disconnected actors cannot command", () => {
  const started = accept(oneConfirmed, guest, "confirmStart");
  const offline = RoomSnapshot.parse({
    ...started,
    players: started.players.map((player) => player.playerId === guest ? { ...player, connected: false } : player),
  });
  assert.equal(hasStartConsensus(offline), false);
  assert.equal(applyLobbyCommand(offline, guest, command(offline, "setReady", { ready: false })), "denied");
  assert.equal(applyLobbyCommand(offline, host, command(offline, "confirmStart")), "notReady");
  const offlineHost = RoomSnapshot.parse({
    ...initial,
    players: initial.players.map((player) => player.playerId === host ? { ...player, connected: false } : player),
  });
  assert.equal(applyLobbyCommand(offlineHost, host, command(offlineHost, "kick", { targetPlayerId: guest })), "denied");
  const reconnected = RoomSnapshot.parse({
    ...offline,
    players: offline.players.map((player) => player.playerId === guest ? { ...player, connected: true } : player),
  });
  assert.equal(hasStartConsensus(reconnected), true);
});

test("R05 connected host can remove a disconnected active player", () => {
  const offline = RoomSnapshot.parse({
    ...oneConfirmed,
    players: oneConfirmed.players.map((player) => player.playerId === guest ? { ...player, connected: false } : player),
  });
  const removed = accept(offline, host, "kick", { targetPlayerId: guest });
  assert.equal(removed.players.some((player) => player.playerId === guest), false);
  assert.ok(removed.players.every((player) => !player.startConfirmed));
});
