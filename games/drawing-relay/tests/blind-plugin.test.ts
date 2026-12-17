import assert from "node:assert/strict";
import { test } from "node:test";
import { ChainId, CommandEnvelope, DrawingId, PlayerId, Settings, ViewerContext, type GameView } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import { createBlindRelayPlugin } from "../src/blind-plugin.ts";

for (const count of [2, 3, 4, 5, 12]) test(`blind relay completes a private ring for ${count} players`, () => {
  const room = roomFixture();
  const template = room.players[0];
  assert.ok(template);
  const players = Array.from({ length: count }, (_, i) => ({
    ...template, playerId: PlayerId.parse(`00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`),
    nickname: `Player ${i + 1}`, isHost: i === 0,
  }));
  const chains = players.map(() => ChainId.parse(crypto.randomUUID()));
  const drawings = new Map<string, DrawingId>();
  const images = new Map<string, string>();
  const drawingFor = (chain: ChainId, step: number) => {
    const key = `${chain}:${step}`;
    let id = drawings.get(key);
    if (!id) { id = DrawingId.parse(crypto.randomUUID()); drawings.set(key, id); }
    return id;
  };
  const frozen = (id: DrawingId, revision: number) => {
    let image = images.get(id);
    if (!image) { image = crypto.randomUUID(); images.set(id, image); }
    return { drawingId: id, revision, finalImageRef: image, status: "frozen" };
  };
  let now = 0;
  const clock = { nowMs: () => now };
  const sessionId = crypto.randomUUID() as ViewerContext["sessionId"];
  const plugin = createBlindRelayPlugin({
    roomId: room.roomId, sessionId, clock, chainIds: () => chains, drawingFor, frozenDrawing: frozen,
    latestDrawing: (id) => frozen(id, 1),
    presentationFor: (value) => value.finalImageRef as unknown as NonNullable<Extract<GameView["phase"], { phaseKey: "describe" }>["assignment"]>["previousImageRef"],
    selectOptions: (id) => Array.from({ length: 3 }, (_, i) => ({
      id: `${id.slice(-3)}-${i}`, sv: `Motiv ${id.slice(-3)} ${i}`, en: `Motif ${id.slice(-3)} ${i}`,
      categories: ["easy"], adult: false,
    })),
    publicDrawLabel: "Draw",
  });
  const settings = Settings.parse({ ...room.settings, gameKey: "drawing-relay", relaySettings: {
    mode: "blind", describeMs: 30000, lockPrevious: true, finalVote: true,
  } });
  let state = plugin.initialState(settings, players, "seed");
  function actor(i: number) {
    const p = players[i];
    assert.ok(p);
    const assignment = state.plan[state.step]?.find((a) => a.drawerId === p.playerId);
    return ViewerContext.parse({ subject: { kind: "guest", guestId: crypto.randomUUID() }, playerId: p.playerId,
      roomId: room.roomId, sessionId, role: "active", permissions: ["selectPrompt", "draw", "admin", "vote", "react"],
      assignedDrawingIds: assignment ? [drawingFor(assignment.chainId, state.step)] : [], phaseRevision: state.phase.phaseRevision });
  }
  function send(i: number, kind: string, payload: unknown) {
    const command = CommandEnvelope.parse({ schemaVersion: 1, commandId: crypto.randomUUID(), roomId: room.roomId,
      sessionId, expectedPhaseRevision: state.phase.phaseRevision, kind, payload });
    const result = plugin.validateCommand(state, actor(i), command, clock);
    assert.ok(result.ok, `${kind} rejected`);
    state = plugin.reduce(state, result.command);
    return command;
  }
  for (let i = 0; i < count; i++) {
    const view = plugin.projectView(state, actor(i));
    assert.ok(view.phase.phaseKey === "promptSelect" && view.phase.selection.kind === "choosing");
    assert.equal(view.phase.selection.options[0].id, `${players[i]?.playerId.slice(-3)}-0`);
    send(i, "selectPrompt", { choice: { source: "catalog", promptId: view.phase.selection.options[0].id } });
  }
  assert.equal(state.phase.phaseKey, "draw");
  const visits = new Map<string, Set<string>>();
  for (let step = 0; step < count; step++) {
    assert.equal(state.step, step);
    assert.equal(state.phase.phaseKey, "draw");
    for (let i = 0; i < count; i++) {
      const current = actor(i);
      const assignment = state.plan[step]?.find((a) => a.drawerId === current.playerId);
      assert.ok(assignment);
      const seen = visits.get(current.playerId) ?? new Set<string>();
      assert.ok(!seen.has(assignment.chainId));
      seen.add(assignment.chainId);
      visits.set(current.playerId, seen);
      const view = plugin.projectView(state, current).phase;
      assert.ok(view.phaseKey === "draw");
      assert.equal(view.prompt, step === 0 ? state.prompts[current.playerId] : "Draw");
      for (const [id, prompt] of Object.entries(state.prompts))
        if (id !== current.playerId) assert.ok(!JSON.stringify(view).includes(prompt));
      // Leave one player unsubmitted on the second round to exercise timeout snapshots.
      if (step === 1 && i === count - 1) continue;
      const command = send(i, "submitDrawing", { drawingId: drawingFor(assignment.chainId, step), expectedRevision: 1 });
      assert.equal(plugin.validateCommand(state, actor(i), command, clock).ok, false);
    }
    if (step === 1) {
      const deadline = state.phase.clock;
      assert.ok(!deadline.paused && deadline.deadlineMs !== null);
      now = deadline.deadlineMs;
      state = plugin.handleDeadline(state, state.phase.phaseRevision, clock);
    }
  }
  assert.equal(state.phase.phaseKey, "relayReveal");
  assert.equal(state.entries.length, count * count);
  for (const visited of visits.values()) assert.equal(visited.size, count);
  const reveal = plugin.projectView(state, actor(0)).phase;
  assert.ok(reveal.phaseKey === "relayReveal");
  assert.ok(reveal.presentation);
  const presentation = reveal.presentation;
  assert.equal(reveal.presentation?.steps.length, count * count);
  for (const chain of chains) {
    const steps: NonNullable<Extract<GameView["phase"], { phaseKey: "relayReveal" }>["presentation"]>["steps"] =
      presentation.steps.filter((s) => s.chainId === chain);
    assert.equal(steps.length, count);
    assert.ok(steps[0]?.instruction);
    for (let i = 0; i < count; i++) {
      assert.ok(steps[i]?.after);
      if (i > 0) { assert.equal(steps[i]?.instruction, null); assert.equal(steps[i]?.before, steps[i - 1]?.after); }
    }
  }
  send(0, "setRelayPlayback", { index: count + 1, playing: true });
  const playback = plugin.projectView(state, actor(1)).phase;
  assert.ok(playback.phaseKey === "relayReveal");
  assert.deepEqual(playback.playback, { index: count + 1, playing: true });
  const outOfBounds = CommandEnvelope.parse({ schemaVersion: 1, commandId: crypto.randomUUID(), roomId: room.roomId,
    sessionId, expectedPhaseRevision: state.phase.phaseRevision, kind: "setRelayPlayback",
    payload: { index: count * (count + 2), playing: true } });
  assert.equal(plugin.validateCommand(state, actor(0), outOfBounds, clock).ok, false);
  assert.equal(plugin.validateCommand(state, { ...actor(1), permissions: ["draw"] }, outOfBounds, clock).ok, false);
  for (const chain of chains.slice(0, 2)) {
    const final = presentation.steps.find((s) => s.chainId === chain && s.step === count - 1);
    assert.ok(final?.drawingId);
    send(0, "toggleReaction", { drawingId: final.drawingId, type: "heart" });
  }
  send(0, "advance", {});
  assert.equal(state.phase.phaseKey, "finalVote");
  send(0, "relayVote", { chainId: chains[0] });
  send(0, "advance", {});
  const awards = plugin.projectView(state, actor(0)).phase;
  assert.ok(awards.phaseKey === "awards");
  assert.ok(awards.presentation?.some((a) => a.awardType === "relay-favorite"));
  const heart = awards.presentation?.find((a) => a.awardType === "image-heart");
  assert.equal(heart?.subjectIds.length, 2);
  assert.ok(!awards.presentation?.some((a) => a.awardType === "image-art"));
  send(0, "advance", {});
  assert.equal(state.phase.phaseKey, "gallery");
  const gallery = plugin.projectView(state, actor(0)).phase;
  assert.ok(gallery.phaseKey === "gallery");
  assert.equal(gallery.presentation?.entries.length, count);
});
