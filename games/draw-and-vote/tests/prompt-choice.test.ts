import assert from "node:assert/strict";
import { test } from "node:test";
import { ViewerContext, type Prompt } from "@jackbox/types";
import { FakeClock, roomFixture } from "@jackbox/types/testing";
import { confirmPromptChoice, fallbackPromptChoice, type PromptChoiceState } from "../src/prompts.ts";

function fixture() {
  const actor = ViewerContext.parse({
    subject: { kind: "guest", guestId: crypto.randomUUID() }, playerId: crypto.randomUUID(),
    roomId: crypto.randomUUID(), sessionId: crypto.randomUUID(), role: "active",
    permissions: ["selectPrompt"], assignedDrawingIds: [], phaseRevision: 4,
  });
  const options: Prompt[] = [1, 2, 3].map((n) => ({
    id: `prompt-${n}`, sv: `Svenska ${n}`, en: `English ${n}`, categories: ["easy"], adult: false,
  }));
  const state: PromptChoiceState = {
    roomId: actor.roomId, sessionId: actor.sessionId, chooserId: actor.playerId, phaseKey: "promptSelect",
    phaseRevision: 4, deadlineMs: 200, paused: false, settings: roomFixture().settings, options, usedIds: [],
  };
  const command = {
    schemaVersion: 1, commandId: crypto.randomUUID(), roomId: actor.roomId, sessionId: actor.sessionId,
    expectedPhaseRevision: 4, kind: "selectPrompt",
    payload: { choice: { source: "catalog", promptId: "prompt-1" } },
  };
  return { actor, state, command, clock: new FakeClock(100) };
}

test("chooser confirms only offered catalog entries or allowed validated custom text", () => {
  const { actor, state, command, clock } = fixture();
  assert.deepEqual(confirmPromptChoice(state, actor, command, clock), {
    ok: true, source: "catalog", promptId: "prompt-1", text: "Svenska 1",
  });
  const custom = { ...command, payload: { choice: { source: "custom", text: "  En katt  " } } };
  assert.deepEqual(confirmPromptChoice(state, actor, custom, clock), { ok: true, source: "custom", text: "En katt" });
  assert.deepEqual(confirmPromptChoice({ ...state, settings: { ...state.settings, customPromptEnabled: false } }, actor, custom, clock),
    { ok: false, reason: "denied" });
  for (const text of ["", "<script>", "a".repeat(201), "a\u0000b"])
    assert.deepEqual(confirmPromptChoice(state, actor, { ...custom, payload: { choice: { source: "custom", text } } }, clock),
      { ok: false, reason: "invalid" });
  assert.deepEqual(confirmPromptChoice(state, actor, { ...command, payload: { choice: { source: "catalog", promptId: "other" } } }, clock),
    { ok: false, reason: "invalid" });
});

test("confirmation rejects wrong actor, revision, paused and expired phases", () => {
  const { actor, state, command, clock } = fixture();
  assert.deepEqual(confirmPromptChoice(state, { ...actor, permissions: [] }, command, clock), { ok: false, reason: "denied" });
  assert.deepEqual(confirmPromptChoice(state, { ...actor, role: "spectator" }, command, clock), { ok: false, reason: "denied" });
  assert.deepEqual(confirmPromptChoice(state, actor, { ...command, expectedPhaseRevision: 3 }, clock), { ok: false, reason: "stale" });
  assert.deepEqual(confirmPromptChoice({ ...state, paused: true }, actor, command, clock), { ok: false, reason: "paused" });
  clock.advance(100);
  assert.deepEqual(confirmPromptChoice(state, actor, command, clock), { ok: false, reason: "expired" });
});

test("fallback requires the current expired phase and valid unused options", () => {
  const { state, clock } = fixture();
  assert.deepEqual(fallbackPromptChoice(state, 4, clock, () => 0), { ok: false, reason: "notDue" });
  clock.advance(100);
  assert.deepEqual(fallbackPromptChoice(state, 3, clock, () => 0), { ok: false, reason: "stale" });
  assert.deepEqual(fallbackPromptChoice({ ...state, paused: true }, 4, clock, () => 0), { ok: false, reason: "paused" });
  assert.deepEqual(fallbackPromptChoice({ ...state, usedIds: ["prompt-1"] }, 4, clock, () => 0), { ok: false, reason: "invalid" });
  const result = fallbackPromptChoice(state, 4, clock, () => 0);
  assert.ok(result.ok && result.source === "catalog");
  assert.ok(state.options.some((p) => p.id === result.promptId));
  assert.throws(() => fallbackPromptChoice(state, 4, clock, () => NaN), /invalidRandom/);
});
