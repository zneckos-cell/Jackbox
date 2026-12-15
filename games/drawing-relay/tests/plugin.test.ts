import assert from "node:assert/strict";
import { test } from "node:test";
import { ChainId, CommandEnvelope, DrawingId, Settings, ViewerContext, type GameView } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import { createRelayPlugin } from "../src/plugin.ts";

test("parallel plugin advances deadlines and projects only the assigned chain", () => {
  const room = roomFixture();
  const active = room.players.filter((p) => p.role === "active");
  const sessionId = crypto.randomUUID() as ViewerContext["sessionId"];
  const chains = active.map(() => ChainId.parse(crypto.randomUUID()));
  const drawings = chains.map(() => DrawingId.parse(crypto.randomUUID()));
  let time = 0;
  const clock = { nowMs: () => time };
  const plugin = createRelayPlugin({
    roomId: room.roomId, sessionId, clock, chainIds: () => chains,
    drawingFor: (chain) => drawings[chains.indexOf(chain)] ?? null,
    frozenDrawing: (drawingId, revision) => ({
      drawingId, revision, finalImageRef: crypto.randomUUID(), status: "frozen",
    }),
    presentationFor: () => crypto.randomUUID() as NonNullable<
      Extract<GameView["phase"], { phaseKey: "describe" }>["assignment"]
    >["previousImageRef"],
    publicDrawLabel: "Drawing",
  });
  const settings = Settings.parse({
    ...room.settings, gameKey: "drawing-relay", relaySettings: {
      mode: "parallel", describeMs: 30000, lockPrevious: true, finalVote: false,
    },
  });
  let state = plugin.initialState(settings, room.players, "seed");
  const actor = (index: number) => ViewerContext.parse({
    subject: { kind: "guest", guestId: crypto.randomUUID() },
    playerId: room.players[index]?.playerId, roomId: room.roomId, sessionId,
    role: room.players[index]?.role, permissions: index === 2 ? ["watch"] : ["describe", "draw", "watch"],
    assignedDrawingIds: drawings, phaseRevision: state.phase.phaseRevision,
  });
  const firstView = plugin.projectView(state, actor(0));
  assert.equal(firstView.phase.phaseKey, "describe");
  if (firstView.phase.phaseKey !== "describe") throw Error("wrongPhase");
  assert.equal(firstView.phase.assignment?.chainId, chains[0]);
  const spectator = plugin.projectView(state, actor(2));
  assert.deepEqual(spectator.phase, { phaseKey: "describe", assignment: null });
  const outsider = { ...actor(0), playerId: crypto.randomUUID() as ViewerContext["playerId"] };
  assert.throws(() => plugin.projectView(state, outsider), /denied/);
  assert.throws(() => plugin.projectView({ ...state, spectatorsEnabled: false }, actor(2)), /denied/);
  assert.throws(() => plugin.projectView(state, { ...actor(2), permissions: [] }), /denied/);
  const command = (kind: "describe" | "submitDrawing", payload: unknown) => CommandEnvelope.parse({
    schemaVersion: 1, commandId: crypto.randomUUID(), roomId: room.roomId, sessionId,
    expectedPhaseRevision: state.phase.phaseRevision, kind, payload,
  });
  const description = command("describe", { chainId: chains[0], instruction: "A tree" });
  assert.deepEqual(plugin.validateCommand(state, outsider, description, clock), { ok: false, code: "denied" });
  const accepted = plugin.validateCommand(state, actor(0), description, clock);
  assert.ok(accepted.ok);
  state = plugin.reduce(state, accepted.command);
  assert.equal(plugin.validateCommand(state, actor(0), description, clock).ok, false);
  time = 30000;
  state = plugin.handleDeadline(state, state.phase.phaseRevision, clock);
  assert.equal(state.phase.phaseKey, "draw");
  const ownDraw = plugin.projectView(state, actor(1));
  assert.deepEqual(ownDraw.phase, { phaseKey: "draw", drawingId: drawings[0], prompt: "A tree" });
  const otherDraw = plugin.projectView(state, actor(0));
  assert.deepEqual(otherDraw.phase, { phaseKey: "draw", drawingId: null, prompt: "Drawing" });
  const submission = command("submitDrawing", { drawingId: drawings[0], expectedRevision: 3 });
  const submitted = plugin.validateCommand(state, actor(1), submission, clock);
  assert.ok(submitted.ok);
  state = plugin.reduce(state, submitted.command);
  time = 210000;
  state = plugin.handleDeadline(state, state.phase.phaseRevision, clock);
  assert.equal(state.phase.phaseKey, "describe");
  assert.equal(state.step, 1);
  assert.equal(state.entries.length, 1);
  const next = plugin.projectView(state, actor(1));
  assert.equal(next.phase.phaseKey, "describe");
  if (next.phase.phaseKey !== "describe") throw Error("wrongPhase");
  assert.equal(next.phase.assignment?.chainId, chains[0]);
  assert.ok(next.phase.assignment?.previousImageRef);
  for (let i = 0; i < 3; i++) {
    time += 300000;
    state = plugin.handleDeadline(state, state.phase.phaseRevision, clock);
  }
  assert.equal(state.phase.phaseKey, "relayReveal");
  assert.equal(state.entries.length, 1);
});
