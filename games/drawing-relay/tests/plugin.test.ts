import assert from "node:assert/strict";
import { test } from "node:test";
import { ChainId, CommandEnvelope, DrawingId, FrozenDrawingRef, Settings, ViewerContext, type GameView } from "@jackbox/types";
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
    presentationFor: (drawing) => drawing.finalImageRef as unknown as NonNullable<
      Extract<GameView["phase"], { phaseKey: "describe" }>["assignment"]
    >["previousImageRef"],
    publicDrawLabel: "Drawing",
  });
  const settings = Settings.parse({
    ...room.settings, gameKey: "drawing-relay", relaySettings: {
      mode: "parallel", describeMs: 30000, lockPrevious: true, finalVote: true,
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
  assert.deepEqual(plugin.projectView(state, actor(0)).phase, { phaseKey: "describe", assignment: null });
  assert.equal(plugin.projectView(state, actor(1)).phase.phaseKey, "describe");
  assert.equal(plugin.validateCommand(state, actor(0), description, clock).ok, false);
  time = 30000;
  state = plugin.handleDeadline(state, state.phase.phaseRevision, clock);
  assert.equal(state.phase.phaseKey, "draw");
  const ownDraw = plugin.projectView(state, actor(1));
  assert.deepEqual(ownDraw.phase, { phaseKey: "draw", drawingId: drawings[0], prompt: "A tree" });
  const otherDraw = plugin.projectView(state, actor(0));
  assert.deepEqual(otherDraw.phase, { phaseKey: "draw", drawingId: null, prompt: "Drawing" });
  assert.ok(!JSON.stringify(otherDraw).includes("A tree"));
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
  for (let i = 0; i < 2; i++) {
    if (state.phase.clock.paused || state.phase.clock.deadlineMs === null) throw Error("missingDeadline");
    time = state.phase.clock.deadlineMs;
    state = plugin.handleDeadline(state, state.phase.phaseRevision, clock);
  }
  assert.equal(state.phase.phaseKey, "relayReveal");
  assert.equal(state.entries.length, 1);
  const reveal = plugin.projectView(state, actor(2)).phase;
  assert.equal(reveal.phaseKey, "relayReveal");
  if (reveal.phaseKey !== "relayReveal") throw Error("wrongPhase");
  const steps = reveal.presentation?.steps;
  assert.ok(steps);
  assert.equal(steps.length, 4);
  const first = steps.find((s) => s.chainId === chains[0] && s.step === 0);
  const second = steps.find((s) => s.chainId === chains[0] && s.step === 1);
  assert.ok(first && second);
  assert.equal(first.instruction, "A tree");
  assert.equal(first.before, null);
  assert.ok(first.after);
  assert.ok(second.before);
  assert.equal(second.instruction, null);
  assert.equal(second.after, null);
  const secondChain = chains[1];
  assert.ok(secondChain);
  state = { ...state, entries: [...state.entries, { chainId: secondChain, step: 0, instruction: "A moon",
    frozen: FrozenDrawingRef.parse({ drawingId: crypto.randomUUID(), revision: 1, finalImageRef: crypto.randomUUID(), status: "frozen" }) }] };
  const host = { ...actor(0), permissions: ["admin", "vote", "react"] as ViewerContext["permissions"] };
  const send = (kind: string, payload: unknown) => CommandEnvelope.parse({
    schemaVersion: 1, commandId: crypto.randomUUID(), roomId: room.roomId, sessionId,
    expectedPhaseRevision: state.phase.phaseRevision, kind, payload,
  });
  const spectatorHost = { ...actor(2), permissions: ["watch", "admin"] as ViewerContext["permissions"] };
  const paused = plugin.validateCommand(state, spectatorHost, send("pause", {}), clock);
  assert.ok(paused.ok);
  state = plugin.reduce(state, paused.command);
  const resumed = plugin.validateCommand(state, { ...spectatorHost, phaseRevision: state.phase.phaseRevision }, send("resume", {}), clock);
  assert.ok(resumed.ok);
  state = plugin.reduce(state, resumed.command);
  host.phaseRevision = state.phase.phaseRevision;
  const firstImage = first.after;
  assert.ok(firstImage);
  const reaction = plugin.validateCommand(state, host, send("toggleReaction", { drawingId: firstImage, type: "heart" }), clock);
  assert.ok(reaction.ok);
  state = plugin.reduce(state, reaction.command);
  if (state.phase.clock.paused || state.phase.clock.deadlineMs === null) throw Error("missingDeadline");
  time = state.phase.clock.deadlineMs;
  state = plugin.handleDeadline(state, state.phase.phaseRevision, clock);
  assert.equal(state.phase.phaseKey, "awards");
  const voter = { ...host, phaseRevision: state.phase.phaseRevision };
  assert.equal(plugin.validateCommand(state, { ...spectatorHost, phaseRevision: state.phase.phaseRevision },
    send("relayVote", { chainId: secondChain }), clock).ok, false);
  assert.equal(plugin.validateCommand({ ...state, spectatorsCanVote: false }, { ...spectatorHost,
    phaseRevision: state.phase.phaseRevision, permissions: ["watch", "admin", "vote"] },
    send("relayVote", { chainId: secondChain }), clock).ok, false);
  assert.equal(plugin.validateCommand(state, voter, send("relayVote", { chainId: secondChain }), clock).ok, false);
  const awards = plugin.projectView(state, { ...host, phaseRevision: state.phase.phaseRevision }).phase;
  assert.ok(awards.phaseKey === "awards");
  assert.ok(!awards.presentation?.some((a) => a.awardType === "relay-favorite"));
  assert.ok(awards.presentation?.some((a) => a.awardType === "image-heart"));
  time += 15000;
  state = plugin.handleDeadline(state, state.phase.phaseRevision, clock);
  const galleryView = plugin.projectView(state, { ...host, phaseRevision: state.phase.phaseRevision }).phase;
  assert.ok(galleryView.phaseKey === "gallery");
  assert.equal(galleryView.presentation?.entries.length, 2);
  assert.ok(galleryView.presentation?.creators?.length);
  const query = { sort: "prompt", direction: "asc", filters: { prompt: "A moon" }, page: 0 } as const;
  const galleryHost = { ...host, phaseRevision: state.phase.phaseRevision };
  const galleryQuery = plugin.validateCommand(state, galleryHost, send("setGalleryQuery", { query }), clock);
  assert.ok(galleryQuery.ok);
  assert.equal(plugin.validateCommand(state, { ...spectatorHost, phaseRevision: state.phase.phaseRevision,
    permissions: ["watch"] }, send("setGalleryQuery", { query }), clock).ok, true);
  assert.equal(plugin.validateCommand(state, { ...galleryHost, playerId: crypto.randomUUID() as ViewerContext["playerId"] },
    send("setGalleryQuery", { query }), clock).ok, false);
  assert.equal(plugin.validateCommand(state, galleryHost, send("setGalleryQuery", { query: { ...query, page: 1 } }), clock).ok, false);
  state = plugin.reduce(state, galleryQuery.command);
  const filtered = plugin.projectView(state, galleryHost).phase;
  assert.ok(filtered.phaseKey === "gallery");
  assert.equal(filtered.presentation?.entries.length, 1);
  assert.equal(filtered.presentation?.entries[0]?.prompt, "A moon");
  assert.equal(filtered.presentation?.creators?.length, galleryView.presentation?.creators?.length);
  const otherGallery = plugin.projectView(state, { ...spectatorHost, phaseRevision: state.phase.phaseRevision }).phase;
  assert.ok(otherGallery.phaseKey === "gallery");
  assert.equal(otherGallery.presentation?.entries.length, 2);
});
