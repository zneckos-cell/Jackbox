import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PlayerId } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import { hasStartConsensus } from "@jackbox/multiplayer/lobby";
import { commandLobby, createLobby, disconnectLobby, joinLobby, projectLobby, type LobbyState } from "../../src/platform/lobby.ts";

function setup() {
  const fixture = roomFixture();
  return createLobby({ roomId: fixture.roomId, code: fixture.code, playerId: PlayerId.parse(randomUUID()),
    subject: "host", nickname: "Host", settings: fixture.settings, now: 1000 });
}
function accept(result: ReturnType<typeof joinLobby>): LobbyState {
  assert.notEqual(typeof result, "string");
  if (typeof result === "string") throw Error(result);
  return result;
}
function command(state: LobbyState, subject: string, kind: string, payload: unknown) {
  return commandLobby(state, subject, { schemaVersion: 1, commandId: randomUUID(), roomId: state.room.roomId,
    expectedLobbyRevision: state.room.lobbyRevision, kind, payload }, 1001);
}
test("authenticated lobby members require ready and separate start confirmation", () => {
  let state = setup();
  assert.equal(projectLobby(state, "outsider", 1000), null);
  state = accept(joinLobby(state, "guest", "Guest", PlayerId.parse(randomUUID()), 1000));
  assert.equal(command(state, "outsider", "setReady", { ready: true }), "denied");
  assert.equal(command(state, "host", "confirmStart", {}), "notReady");
  state = accept(command(state, "host", "setReady", { ready: true }));
  state = accept(command(state, "guest", "setReady", { ready: true }));
  assert.equal(hasStartConsensus(state.room), false);
  state = accept(command(state, "host", "confirmStart", {}));
  assert.equal(hasStartConsensus(state.room), false);
  state = accept(command(state, "guest", "confirmStart", {}));
  assert.equal(hasStartConsensus(state.room), true);
});
test("lock, reconnect and disconnect preserve identity and invalidate confirmation", () => {
  let state = setup();
  state = accept(joinLobby(state, "guest", "Guest", PlayerId.parse(randomUUID()), 1000));
  const id = state.members.find((m) => m.subject === "guest")?.playerId;
  assert.equal(command(state, "guest", "lockRoom", { locked: true }), "denied");
  state = accept(command(state, "host", "lockRoom", { locked: true }));
  assert.equal(joinLobby(state, "new", "New", PlayerId.parse(randomUUID()), 1000), "roomLocked");
  state = accept(disconnectLobby(state, "guest", 1001));
  assert.equal(command(state, "guest", "setReady", { ready: true }), "denied");
  state = accept(joinLobby(state, "guest", "Ignored", PlayerId.parse(randomUUID()), 1002));
  assert.equal(state.members.find((m) => m.subject === "guest")?.playerId, id);
  assert.equal(projectLobby(state, "guest", 1002)?.players.find((p) => p.playerId === id)?.connected, true);
});
test("duplicate nicknames and stale revisions are rejected", () => {
  const state = setup();
  assert.equal(joinLobby(state, "other", "host", PlayerId.parse(randomUUID()), 1000), "invalid");
  assert.equal(commandLobby(state, "host", { schemaVersion: 1, commandId: randomUUID(), roomId: state.room.roomId,
    expectedLobbyRevision: 42, kind: "setReady", payload: { ready: true } }, 1000), "conflict");
});

test("the last member can close the room and revoke access", () => {
  const state = setup();
  const closed = accept(commandLobby(state, "host", { schemaVersion: 1, commandId: randomUUID(),
    roomId: state.room.roomId, kind: "leave", payload: {} }, 1001));
  assert.equal(closed.locked, true);
  assert.deepEqual(closed.members, []);
  assert.equal(projectLobby(closed, "host", 1002), null);
  assert.equal(joinLobby(closed, "new", "New", PlayerId.parse(randomUUID()), 1002), "roomLocked");
});
