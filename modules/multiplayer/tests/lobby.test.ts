import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { type PlayerId, RoomSnapshot } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import { applyLobbyCommand, hasStartConsensus } from "../src/lobby.ts";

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
