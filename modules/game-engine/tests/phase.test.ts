import assert from "node:assert/strict";
import { test } from "node:test";
import { SessionId } from "@jackbox/types";
import { FakeClock } from "@jackbox/types/testing";
import { advanceDuePhase, advancePhase, createPhase, pausePhase, resumePhase } from "../src/index.ts";

const sessionId = SessionId.parse("00000000-0000-4000-8000-000000000001");

test("deadline is exclusive and duplicate jobs are stale", () => {
  const clock = new FakeClock(1000);
  const state = createPhase(sessionId, { phaseKey: "draw", durationMs: 100 }, clock);
  const next = { phaseKey: "voting", durationMs: null } as const;
  assert.equal(advanceDuePhase(state, 0, next, clock).changed, false);
  clock.advance(100);
  const late = advancePhase(state, 0, next, clock);
  assert.equal(late.changed, false);
  if (!late.changed) assert.equal(late.reason, "expired");
  const result = advanceDuePhase(state, 0, next, clock);
  assert.ok(result.changed);
  assert.equal(result.state.phaseRevision, 1);
  assert.deepEqual(result.state.clock, { paused: false, deadlineMs: null });
  const retry = advanceDuePhase(result.state, 0, next, clock);
  assert.equal(retry.changed, false);
  if (!retry.changed) assert.equal(retry.reason, "stale");
});

test("pause and resume preserve remaining time and invalidate old jobs", () => {
  const clock = new FakeClock(1000);
  const state = createPhase(sessionId, { phaseKey: "draw", durationMs: 100 }, clock);
  clock.advance(40);
  const paused = pausePhase(state, 0, clock);
  assert.ok(paused.changed);
  assert.deepEqual(paused.state.clock, { paused: true, pausedRemainingMs: 60 });
  clock.advance(500);
  assert.equal(advanceDuePhase(paused.state, 0, { phaseKey: "voting", durationMs: null }, clock).changed, false);
  const resumed = resumePhase(paused.state, 1, clock);
  assert.ok(resumed.changed);
  assert.deepEqual(resumed.state.clock, { paused: false, deadlineMs: 1600 });
  assert.equal(resumed.state.phaseRevision, 2);
  assert.equal(resumePhase(resumed.state, 2, clock).changed, false);
});

test("untimed phases can pause and resume without a deadline", () => {
  const clock = new FakeClock();
  const state = createPhase(sessionId, { phaseKey: "reveal", durationMs: null }, clock);
  const paused = pausePhase(state, 0, clock);
  assert.ok(paused.changed);
  assert.deepEqual(paused.state.clock, { paused: true, pausedRemainingMs: null });
  const resumed = resumePhase(paused.state, 1, clock);
  assert.ok(resumed.changed);
  assert.deepEqual(resumed.state.clock, { paused: false, deadlineMs: null });
  assert.equal(advanceDuePhase(resumed.state, 2, { phaseKey: "gallery", durationMs: null }, clock).changed, false);
});

test("late workers catch up from the previous deadline", () => {
  const clock = new FakeClock(100);
  const state = createPhase(sessionId, { phaseKey: "promptSelect", durationMs: 10 }, clock);
  clock.advance(100);
  assert.equal(pausePhase(state, 0, clock).changed, false);
  const draw = advanceDuePhase(state, 0, { phaseKey: "draw", durationMs: 20 }, clock);
  assert.ok(draw.changed);
  assert.deepEqual(draw.state.clock, { paused: false, deadlineMs: 130 });
  assert.equal(advanceDuePhase(draw.state, 1, { phaseKey: "voting", durationMs: null }, clock).changed, true);
});

test("invalid durations and clocks are rejected", () => {
  const clock = new FakeClock();
  assert.throws(() => createPhase(sessionId, { phaseKey: "draw", durationMs: -1 }, clock));
  assert.throws(() => createPhase(sessionId, { phaseKey: "draw", durationMs: 1.5 }, clock));
  assert.throws(() => createPhase(sessionId, { phaseKey: "draw", durationMs: 1 }, { nowMs: () => NaN }));
});
