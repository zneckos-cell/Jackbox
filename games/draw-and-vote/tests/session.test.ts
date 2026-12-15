import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingId, SessionId, ViewerContext, type CommandEnvelope, type GameView, type PlayerId, type Prompt } from "@jackbox/types";
import { FakeClock, roomFixture } from "@jackbox/types/testing";
import { createDrawVotePlugin, type DrawVoteSession } from "../src/session.ts";

function fixture(missingFinal = false, roundsPolicy: "rotation" | "open" | 3 | 5 | 10 = "rotation") {
  const room = roomFixture();
  room.settings.roundsPolicy = roundsPolicy;
  const clock = new FakeClock(1000);
  const sessionId = SessionId.parse(crypto.randomUUID());
  const actors = room.players.map((player) => ViewerContext.parse({
    subject: { kind: "guest", guestId: crypto.randomUUID() }, playerId: player.playerId,
    roomId: room.roomId, sessionId, role: player.role, phaseRevision: 0, assignedDrawingIds: [],
    permissions: player.role === "active" ? ["admin", "selectPrompt", "draw", "vote", "react"] : ["vote", "react"],
  }));
  const catalog: Prompt[] = [1, 2, 3, 4, 5, 6].map((n) => ({
    id: `prompt-${n}`, sv: `Svenska ${n}`, en: `English ${n}`, categories: ["easy"], adult: false,
  }));
  const ids = new Map<string, DrawingId>();
  const presentations = new Map<DrawingId, DrawingId>();
  type ImageRef = Extract<GameView["phase"], { phaseKey: "reveal" }>["imageRef"];
  const plugin = createDrawVotePlugin({
    roomId: room.roomId, sessionId,
    clock, catalog,
    drawingFor(authorId, roundIndex) {
      const key = `${authorId}:${roundIndex}`;
      let id = ids.get(key);
      if (!id) { id = DrawingId.parse(crypto.randomUUID()); ids.set(key, id); }
      return id;
    },
    readFinal(drawingId, expectedRevision) {
      if (missingFinal) return null;
      if (expectedRevision !== null && expectedRevision !== 5) return null;
      let presentationId = presentations.get(drawingId);
      if (!presentationId) { presentationId = DrawingId.parse(crypto.randomUUID()); presentations.set(drawingId, presentationId); }
      return { presentationId, imageRef: crypto.randomUUID() as ImageRef };
    },
  });
  const state = plugin.initialState(room.settings, room.players, "seed");
  function actor(id: PlayerId, revision: number) {
    const found = actors.find((a) => a.playerId === id);
    assert.ok(found);
    return { ...found, phaseRevision: revision };
  }
  function send(current: typeof state, id: PlayerId, kind: string, payload: unknown) {
    const command = {
      schemaVersion: 1, commandId: crypto.randomUUID(), roomId: room.roomId, sessionId: ViewerContext.parse(actors[0]).sessionId,
      expectedPhaseRevision: current.phase.phaseRevision, kind, payload,
    } as CommandEnvelope;
    const result = plugin.validateCommand(current, actor(id, current.phase.phaseRevision), command, clock);
    return result.ok ? plugin.reduce(current, result.command) : result;
  }
  return { plugin, state, clock, actor, send, actors };
}

test("local session protects choices, drawing ownership, voting and reveal", () => {
  const { plugin, state, clock, actor, send, actors } = fixture();
  const chooser = state.order[0];
  const other = state.order[1];
  assert.ok(chooser && other);
  assert.equal(plugin.projectView(state, actor(other, 0)).phase.phaseKey, "promptSelect");
  const otherView = plugin.projectView(state, actor(other, 0)).phase;
  assert.ok(otherView.phaseKey === "promptSelect" && otherView.selection.kind === "waiting");
  const denied = send(state, other, "selectPrompt", { choice: { source: "custom", text: "Cat" } });
  assert.ok("ok" in denied && !denied.ok);
  const draw = send(state, chooser, "selectPrompt", { choice: { source: "custom", text: "Cat" } });
  assert.ok(!("ok" in draw));
  assert.equal(draw.phase.phaseKey, "draw");
  const first = draw.assignments[0];
  const second = draw.assignments[1];
  assert.ok(first && second);
  const spoof = send(draw, second.authorId, "submitDrawing", { drawingId: first.drawingId, expectedRevision: 5 });
  assert.ok("ok" in spoof && !spoof.ok);
  const early = send(draw, first.authorId, "submitDrawing", { drawingId: first.drawingId, expectedRevision: 5 });
  assert.ok(!("ok" in early));
  const voting = send(early, second.authorId, "submitDrawing", { drawingId: second.drawingId, expectedRevision: 5 });
  assert.ok(!("ok" in voting));
  assert.equal(voting.phase.phaseKey, "voting");
  const image = voting.finals[0];
  assert.ok(image);
  assert.notEqual(image.presentationId, image.drawingId);
  const votingView = plugin.projectView(voting, actor(chooser, voting.phase.phaseRevision)).phase;
  assert.ok(votingView.phaseKey === "voting");
  assert.equal(votingView.drawingId, image.presentationId);
  assert.equal("authorId" in votingView, false);
  const self = send(voting, image.authorId, "vote", { drawingId: image.presentationId, rating: 10 });
  assert.ok("ok" in self && !self.ok);
  const voter = voting.order.find((id) => id !== image.authorId);
  assert.ok(voter);
  const voted = send(voting, voter, "vote", { drawingId: image.presentationId, rating: 8 });
  assert.ok(!("ok" in voted));
  const duplicate = send(voted, voter, "vote", { drawingId: image.presentationId, rating: 7 });
  assert.ok("ok" in duplicate && duplicate.code === "duplicateVote");
  const reveal = send(voted, chooser, "advance", {});
  assert.ok(!("ok" in reveal));
  const view = plugin.projectView(reveal, actor(chooser, reveal.phase.phaseRevision));
  assert.ok(view.phase.phaseKey === "reveal");
  assert.deepEqual(view.phase.score, { sum: 8, count: 1 });
  assert.equal(plugin.handleDeadline(reveal, 0, clock), reveal);
  assert.ok(actors.length > 1);
});

test("three rounds rotate choosers, retain archives and isolate identities", () => {
  const { plugin, state: initial, send, actor, clock } = fixture(false, 3);
  const accept = (result: ReturnType<typeof send>): DrawVoteSession => {
    assert.ok(!("ok" in result));
    return result;
  };
  const admin = initial.order[0];
  assert.ok(admin);
  let state = initial;
  const used = new Set<string>();
  const drawingIds = new Set<DrawingId>();
  for (let round = 0; round < 3; round++) {
    const chooser = state.order[round % state.order.length];
    assert.ok(chooser);
    const view = plugin.projectView(state, actor(chooser, state.phase.phaseRevision)).phase;
    assert.ok(view.phaseKey === "promptSelect" && view.selection.kind === "choosing");
    assert.ok(view.selection.options.every((p) => !used.has(p.id)));
    const option = view.selection.options[0];
    assert.ok(!used.has(option.id));
    used.add(option.id);
    const stale = send(state, chooser, "selectPrompt", { choice: { source: "catalog", promptId: option.id } });
    state = accept(stale);
    assert.equal(state.phase.phaseKey, "draw");
    for (const assignment of state.assignments) {
      assert.equal(drawingIds.has(assignment.drawingId), false);
      drawingIds.add(assignment.drawingId);
      state = accept(send(state, assignment.authorId, "submitDrawing", { drawingId: assignment.drawingId, expectedRevision: 5 }));
    }
    assert.equal(state.phase.phaseKey, "voting");
    for (let i = 0; i < state.finals.length * 2; i++) state = accept(send(state, admin, "advance", {}));
    assert.equal(state.phase.phaseKey, "roundResults");
    assert.equal(state.completedRounds.length, round + 1);
    assert.equal(state.completedRounds[round]?.chooserId, chooser);
    state = accept(send(state, admin, "advance", {}));
  }
  assert.equal(state.phase.phaseKey, "finalResults");
  assert.equal(state.completedRounds.length, 3);
  assert.equal(drawingIds.size, 6);
  assert.equal(state.usedIds.length, 3);
  const old = actor(admin, initial.phase.phaseRevision);
  const stale = plugin.validateCommand(state, old, {
    schemaVersion: 1, commandId: crypto.randomUUID(), roomId: old.roomId, sessionId: old.sessionId,
    expectedPhaseRevision: initial.phase.phaseRevision, kind: "advance", payload: {},
  } as CommandEnvelope, clock);
  assert.deepEqual(stale, { ok: false, code: "conflict" });
  assert.equal(plugin.projectView(state, actor(admin, state.phase.phaseRevision)).phase.phaseKey, "finalResults");
});

test("deadline fallback, pause and stale jobs use server clock", () => {
  const { plugin, state, clock, send } = fixture();
  const host = state.order[0];
  assert.ok(host);
  const paused = send(state, host, "pause", {});
  assert.ok(!("ok" in paused));
  clock.advance(40000);
  assert.equal(plugin.handleDeadline(paused, paused.phase.phaseRevision, clock), paused);
  const resumed = send(paused, host, "resume", {});
  assert.ok(!("ok" in resumed));
  assert.equal(plugin.handleDeadline(resumed, state.phase.phaseRevision, clock), resumed);
  clock.advance(30000);
  const draw = plugin.handleDeadline(resumed, resumed.phase.phaseRevision, clock);
  assert.equal(draw.phase.phaseKey, "draw");
  clock.advance(180000);
  const voting = plugin.handleDeadline(draw, draw.phase.phaseRevision, clock);
  assert.equal(voting.phase.phaseKey, "voting");
  assert.equal(voting.finals.length, 2);
});

test("missing final blocks transition and unauthorized active viewers cannot access the session", () => {
  const { plugin, state, clock, actor } = fixture(true);
  const chooser = state.order[0];
  assert.ok(chooser);
  const legitimate = actor(chooser, state.phase.phaseRevision);
  const outsider = ViewerContext.parse({ ...legitimate, playerId: crypto.randomUUID() });
  assert.throws(() => plugin.projectView(state, outsider), /denied/);
  clock.advance(30000);
  const draw = plugin.handleDeadline(state, state.phase.phaseRevision, clock);
  clock.advance(180000);
  assert.equal(plugin.handleDeadline(draw, draw.phase.phaseRevision, clock), draw);
  assert.equal(draw.phase.phaseKey, "draw");
});
