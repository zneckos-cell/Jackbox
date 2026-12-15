import { type Clock, type PhaseClock, PhaseKey, type SessionId, Revision, Timestamp } from "@jackbox/types";

// Internal server state. The caller must persist transitions under a session lock.
export type PhaseState = {
  sessionId: SessionId;
  phaseKey: PhaseKey;
  phaseRevision: number;
  clock: PhaseClock;
};

export type PhaseTarget = { phaseKey: PhaseKey; durationMs: number | null };
export type PhaseChange =
  | { changed: true; state: PhaseState }
  | { changed: false; state: PhaseState; reason: "stale" | "paused" | "running" | "notDue" | "expired" };

function now(clock: Clock) {
  return Timestamp.parse(clock.nowMs());
}

function deadline(time: number, duration: number | null) {
  return duration === null ? null : Timestamp.parse(time + Revision.parse(duration));
}

function nextRevision(state: PhaseState) {
  return Revision.parse(state.phaseRevision + 1);
}

export function createPhase(sessionId: SessionId, target: PhaseTarget, clock: Clock): PhaseState {
  return {
    sessionId,
    phaseKey: PhaseKey.parse(target.phaseKey),
    phaseRevision: 0,
    clock: { paused: false, deadlineMs: deadline(now(clock), target.durationMs) },
  };
}

export function pausePhase(state: PhaseState, expected: number, clock: Clock): PhaseChange {
  if (state.phaseRevision !== expected) return { changed: false, state, reason: "stale" };
  if (state.clock.paused) return { changed: false, state, reason: "paused" };
  const time = now(clock);
  if (state.clock.deadlineMs !== null && time >= state.clock.deadlineMs)
    return { changed: false, state, reason: "expired" };
  return {
    changed: true,
    state: {
      ...state,
      phaseRevision: nextRevision(state),
      clock: { paused: true, pausedRemainingMs: state.clock.deadlineMs === null ? null : state.clock.deadlineMs - time },
    },
  };
}

export function resumePhase(state: PhaseState, expected: number, clock: Clock): PhaseChange {
  if (state.phaseRevision !== expected) return { changed: false, state, reason: "stale" };
  if (!state.clock.paused) return { changed: false, state, reason: "running" };
  return {
    changed: true,
    state: {
      ...state,
      phaseRevision: nextRevision(state),
      clock: { paused: false, deadlineMs: deadline(now(clock), state.clock.pausedRemainingMs) },
    },
  };
}

// Run only after authenticating the caller and validating game-specific transitions.
// Timed transitions anchor the next deadline to the previous one, allowing catch-up after downtime.
export function advanceDuePhase(state: PhaseState, expected: number, target: PhaseTarget, clock: Clock): PhaseChange {
  if (state.phaseRevision !== expected) return { changed: false, state, reason: "stale" };
  if (state.clock.paused) return { changed: false, state, reason: "paused" };
  const end = state.clock.deadlineMs;
  if (end === null || now(clock) < end) return { changed: false, state, reason: "notDue" };
  return {
    changed: true,
    state: {
      ...state,
      phaseKey: PhaseKey.parse(target.phaseKey),
      phaseRevision: nextRevision(state),
      clock: { paused: false, deadlineMs: deadline(end, target.durationMs) },
    },
  };
}

// Call after game-specific authorization, including host and phase checks.
export function advancePhase(state: PhaseState, expected: number, target: PhaseTarget, clock: Clock): PhaseChange {
  if (state.phaseRevision !== expected) return { changed: false, state, reason: "stale" };
  if (state.clock.paused) return { changed: false, state, reason: "paused" };
  const time = now(clock);
  if (state.clock.deadlineMs !== null && time >= state.clock.deadlineMs)
    return { changed: false, state, reason: "expired" };
  return {
    changed: true,
    state: {
      ...state,
      phaseKey: PhaseKey.parse(target.phaseKey),
      phaseRevision: nextRevision(state),
      clock: { paused: false, deadlineMs: deadline(time, target.durationMs) },
    },
  };
}
