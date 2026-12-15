import assert from "node:assert/strict";
import { test } from "node:test";
import { ChainId, DrawingId, PlayerId, ViewerContext } from "@jackbox/types";
import { validateRelayHandoff, type RelayHandoffContext } from "../src/handoff.ts";
import { planRelay } from "../src/relay-plan.ts";

function fixture() {
  const players = Array.from({ length: 3 }, () => PlayerId.parse(crypto.randomUUID()));
  const chain = ChainId.parse(crypto.randomUUID());
  const drawingId = DrawingId.parse(crypto.randomUUID());
  const assignment = planRelay(players, [chain], { mode: "shared", lockPrevious: true })[0];
  assert.ok(assignment);
  const turn = assignment[0];
  assert.ok(turn);
  const actor = ViewerContext.parse({
    subject: { kind: "guest", guestId: crypto.randomUUID() },
    playerId: turn.describerId, roomId: crypto.randomUUID(), sessionId: crypto.randomUUID(),
    role: "active", permissions: ["describe", "draw"], assignedDrawingIds: [drawingId], phaseRevision: 7,
  });
  const context: RelayHandoffContext = {
    actor, roomId: actor.roomId, sessionId: actor.sessionId, phase: "describe", phaseRevision: 7,
    clock: { paused: false, deadlineMs: 100 }, nowMs: 99, assignments: assignment,
    describedChains: new Set(), submittedChains: new Set(), drawingForChain: (id) => id === chain ? drawingId : null,
    frozenDrawing: (id, revision) => revision === 3 ? {
      drawingId: id, revision, finalImageRef: crypto.randomUUID(), status: "frozen",
    } : null,
  };
  const base = { schemaVersion: 1 as const, commandId: crypto.randomUUID(), roomId: actor.roomId,
    sessionId: actor.sessionId, expectedPhaseRevision: 7 };
  const describe = { ...base, kind: "describe", payload: { chainId: chain, instruction: "Add a tree" } };
  const submit = { ...base, kind: "submitDrawing", payload: { drawingId, expectedRevision: 3 } };
  return { context, describe, submit, turn, chain };
}

test("description requires assigned active actor, current phase and time", () => {
  const { context, describe, chain } = fixture();
  const result = validateRelayHandoff(describe, context);
  assert.ok(result.ok && result.kind === "describe");
  assert.equal(result.instruction, "Add a tree");
  assert.equal(result.assignment.lockPrevious, true);
  assert.deepEqual(validateRelayHandoff(describe, { ...context, describedChains: new Set([chain]) }), { ok: false, code: "duplicate" });
  assert.deepEqual(validateRelayHandoff(describe, { ...context, nowMs: 100 }), { ok: false, code: "expired" });
  assert.deepEqual(validateRelayHandoff(describe, { ...context, clock: { paused: true, pausedRemainingMs: 1 } }), { ok: false, code: "expired" });
  assert.deepEqual(validateRelayHandoff({ ...describe, expectedPhaseRevision: 6 }, context), { ok: false, code: "stale" });
  assert.deepEqual(validateRelayHandoff(describe, { ...context, actor: { ...context.actor, role: "spectator" } }), { ok: false, code: "denied" });
  assert.deepEqual(validateRelayHandoff({ ...describe, payload: { ...describe.payload, instruction: "<bad>" } }, context),
    { ok: false, code: "invalid" });
});

test("submission requires assigned drawing and a matching trusted frozen reference", () => {
  const { context, submit, turn, chain } = fixture();
  const drawing: RelayHandoffContext = {
    ...context, phase: "draw", actor: { ...context.actor, playerId: turn.drawerId },
  };
  const result = validateRelayHandoff(submit, drawing);
  assert.ok(result.ok && result.kind === "submitDrawing");
  assert.equal(result.frozen.revision, 3);
  assert.deepEqual(validateRelayHandoff(submit, { ...drawing, submittedChains: new Set([chain]) }),
    { ok: false, code: "duplicate" });
  assert.deepEqual(validateRelayHandoff(submit, context), { ok: false, code: "stale" });
  assert.deepEqual(validateRelayHandoff(submit, { ...drawing, actor: context.actor }), { ok: false, code: "denied" });
  assert.deepEqual(validateRelayHandoff(submit, { ...drawing, actor: { ...drawing.actor, assignedDrawingIds: [] } }),
    { ok: false, code: "denied" });
  assert.deepEqual(validateRelayHandoff({ ...submit, payload: { ...submit.payload, expectedRevision: 2 } }, drawing),
    { ok: false, code: "stale" });
  assert.deepEqual(validateRelayHandoff(submit, { ...drawing, frozenDrawing: () => ({}) }), { ok: false, code: "stale" });
});
