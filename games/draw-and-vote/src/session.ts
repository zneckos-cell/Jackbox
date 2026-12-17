import {
  CommandEnvelope, DrawingId, GameView, type PlayerId, Settings, Timestamp,
  type Clock, type GalleryQuery, type GamePlugin, type PlayerSummary, type Prompt, type Reaction, type RoomId, type SessionId,
  type Settings as GameSettings, type ViewerContext, type Vote,
} from "@jackbox/types";
import {
  advanceDuePhase, advancePhase, createPhase, pausePhase, resumePhase, type PhaseState,
} from "@jackbox/game-engine";
import { confirmVote, toggleReaction, type BallotContext } from "./ballots.ts";
import { awardPresentation, finalPresentation, galleryPresentation, roundPresentation } from "./presentation.ts";
import {
  chooserForRound, confirmPromptChoice, createChooserOrder, fallbackPromptChoice, selectPromptChoices,
  type PromptChoiceState,
} from "./prompts.ts";

type ImageRef = Extract<GameView["phase"], { phaseKey: "reveal" }>["imageRef"];
type Final = { authorId: PlayerId; drawingId: DrawingId; presentationId: DrawingId; imageRef: ImageRef };
type CompletedRound = {
  roundIndex: number;
  chooserId: PlayerId;
  prompt: string;
  assignments: { authorId: PlayerId; drawingId: DrawingId }[];
  finals: Final[];
  votes: Vote[];
  reactions: Reaction[];
};
export type DrawVoteSession = {
  phase: PhaseState;
  version: number;
  settings: GameSettings;
  order: PlayerId[];
  options: Prompt[];
  usedIds: string[];
  prompt: string | null;
  assignments: { authorId: PlayerId; drawingId: DrawingId }[];
  finals: Final[];
  votes: Vote[];
  reactions: Reaction[];
  imageIndex: number;
  roundIndex: number;
  completedRounds: CompletedRound[];
  seed: string;
  galleryPage: number;
  galleryQuery?: GalleryQuery;
  galleryViews?: Record<string, GalleryQuery>;
  creatorNames?: Record<string, string>;
  readyForNext?: PlayerId[];
};

const VOTING_MS = 10_000;
const PRESENTATION_MS = 15_000;

export type DrawVoteHost = {
  roomId: RoomId;
  sessionId: SessionId;
  clock: Clock;
  catalog: readonly Prompt[];
  // Both adapters use trusted server data. readFinal must return the requested revision or null.
  drawingFor: (authorId: PlayerId, roundIndex: number) => DrawingId;
  readFinal: (drawingId: DrawingId, expectedRevision: number | null) => {
    presentationId: DrawingId; imageRef: ImageRef;
  } | null;
};

type Authorized = { baseVersion: number; next: DrawVoteSession };
type Failure = { ok: false; code: "denied" | "invalid" | "conflict" | "expired" | "paused" | "notReady" | "duplicateVote" };

// Deterministic session randomness. The server supplies a fresh secret seed and persists state.
function randomFor(seed: string) {
  let value = 2166136261;
  for (const char of seed) value = Math.imul(value ^ char.charCodeAt(0), 16777619) >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let n = value;
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

function presentationOrder<T>(items: readonly T[], seed: string): T[] {
  const result = [...items];
  const random = randomFor(seed);
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = result[i] as T;
    result[i] = result[j] as T;
    result[j] = a;
  }
  return result;
}

export function createDrawVotePlugin(host: DrawVoteHost) {
  // The host must authenticate current room membership before supplying ViewerContext.
  function member(state: Readonly<DrawVoteSession>, viewer: ViewerContext) {
    return viewer.roomId === host.roomId && viewer.sessionId === host.sessionId &&
      (viewer.role === "active" ? state.order.includes(viewer.playerId) : state.settings.spectatorsEnabled || state.order.includes(viewer.playerId));
  }
  function initialState(config: GameSettings, participants: readonly PlayerSummary[], seed: string): DrawVoteSession {
    const settings = Settings.parse(config);
    if (settings.gameKey !== "draw-and-vote") throw Error("invalidGame");
    const active = participants.filter((p) => p.role === "active").map((p) => p.playerId);
    if (active.length > 12) throw Error("invalidParticipants");
    const random = randomFor(seed);
    const order = createChooserOrder(active, random);
    const choices = selectPromptChoices(host.catalog, settings, [], random);
    if (choices.kind !== "choices") throw Error("catalogExhausted");
    return {
      phase: createPhase(host.sessionId, { phaseKey: "promptSelect", durationMs: 30000 }, host.clock),
      version: 0, settings, order, options: choices.options, usedIds: [], prompt: null,
      assignments: [], finals: [], votes: [], reactions: [], imageIndex: 0, roundIndex: 0, completedRounds: [], seed, galleryPage: 0,
      creatorNames: Object.fromEntries(participants.map((p) => [p.playerId, p.nickname])),
    };
  }

  function choiceState(state: DrawVoteSession): PromptChoiceState {
    const clock = state.phase.clock;
    return {
      roomId: host.roomId, sessionId: host.sessionId, phaseKey: state.phase.phaseKey,
      phaseRevision: state.phase.phaseRevision, chooserId: chooserForRound(state.order, state.roundIndex),
      deadlineMs: clock.paused ? null : clock.deadlineMs, paused: clock.paused,
      settings: state.settings, options: state.options, usedIds: state.usedIds,
    };
  }

  function beginDraw(state: DrawVoteSession, resolved: { source: "catalog"; promptId: string; text: string } |
    { source: "custom"; text: string }, clock: Clock, due: boolean): DrawVoteSession | null {
    const target = { phaseKey: "draw", durationMs: state.settings.durationMs } as const;
    const change = due ? advanceDuePhase(state.phase, state.phase.phaseRevision, target, clock)
      : advancePhase(state.phase, state.phase.phaseRevision, target, clock);
    if (!change.changed) return null;
    const assignments = state.order.map((authorId) => ({
      authorId, drawingId: DrawingId.parse(host.drawingFor(authorId, state.roundIndex)),
    }));
    const previousIds = new Set(state.completedRounds.flatMap((round) => [
      ...round.assignments.map((a) => a.drawingId), ...round.finals.map((f) => f.presentationId),
    ]));
    if (new Set(assignments.map((a) => a.drawingId)).size !== assignments.length ||
      assignments.some((a) => previousIds.has(a.drawingId))) throw Error("duplicateDrawing");
    return {
      ...state, phase: change.state, version: state.version + 1, prompt: resolved.text, assignments,
      usedIds: resolved.source === "catalog" ? [...state.usedIds, resolved.promptId] : state.usedIds,
    };
  }

  function beginVoting(state: DrawVoteSession, clock: Clock, due: boolean): DrawVoteSession | null {
    // Only confirmed submissions are eligible. Never read a live drawing at the deadline.
    const finals = state.finals;
    if (!finals.length && state.prompt !== null) {
      const target = { phaseKey: "roundResults", durationMs: PRESENTATION_MS } as const;
      const change = due ? advanceDuePhase(state.phase, state.phase.phaseRevision, target, clock)
        : advancePhase(state.phase, state.phase.phaseRevision, target, clock);
      return change.changed ? { ...state, phase: change.state, version: state.version + 1,
        readyForNext: [], completedRounds: [...state.completedRounds, {
          roundIndex: state.roundIndex, chooserId: chooserForRound(state.order, state.roundIndex),
          prompt: state.prompt, assignments: state.assignments, finals: [], votes: state.votes, reactions: state.reactions,
        }] } : null;
    }
    if (!finals.length || new Set(finals.map((f) => f.presentationId)).size !== finals.length) return null;
    const previousPresentations = new Set(state.completedRounds.flatMap((round) => round.finals.map((f) => f.presentationId)));
    if (finals.some((f) => previousPresentations.has(f.presentationId))) return null;
    const target = { phaseKey: "voting", durationMs: VOTING_MS } as const;
    const change = due ? advanceDuePhase(state.phase, state.phase.phaseRevision, target, clock)
      : advancePhase(state.phase, state.phase.phaseRevision, target, clock);
    if (state.settings.anonymous && finals.some((f) => state.assignments.some((a) => a.drawingId === f.presentationId)))
      return null;
    return change.changed ? { ...state, phase: change.state,
      finals: presentationOrder(finals, `${state.seed}:presentation:${state.roundIndex}`), imageIndex: 0, version: state.version + 1 } : null;
  }

  function ballot(state: DrawVoteSession, actor: ViewerContext): BallotContext | null {
    const final = state.finals[state.imageIndex];
    if (!final) return null;
    const key = state.phase.phaseKey;
    return {
      actor, phase: key === "voting" || key === "reveal" ? key : "other",
      phaseRevision: state.phase.phaseRevision, paused: state.phase.clock.paused,
      eligible: member(state, actor),
      drawing: { id: final.presentationId, authorId: final.authorId }, settings: state.settings,
    };
  }

  function advancePresentation(state: Readonly<DrawVoteSession>, clock: Clock, due = false): DrawVoteSession | null {
    const key = state.phase.phaseKey;
    if (key === "draw") return beginVoting(state, clock, false);
    const transition = (phaseKey: PhaseState["phaseKey"], durationMs: number | null) => due
      ? advanceDuePhase(state.phase, state.phase.phaseRevision, { phaseKey, durationMs }, clock)
      : advancePhase(state.phase, state.phase.phaseRevision, { phaseKey, durationMs }, clock);
    if (key === "finalResults" || key === "awards") {
      const change = transition(key === "finalResults" ? "awards" : "gallery", key === "finalResults" ? PRESENTATION_MS : null);
      return change.changed ? { ...state, phase: change.state, version: state.version + 1 } : null;
    }
    if (key === "voting" || key === "reveal") {
      const nextKey = state.imageIndex + 1 < state.finals.length ? "voting" : "roundResults";
      const change = transition(nextKey, nextKey === "voting" ? VOTING_MS : PRESENTATION_MS);
      if (!change.changed) return null;
      const complete = nextKey === "roundResults";
      if (complete && state.prompt === null) return null;
      const completedRounds = complete && state.prompt !== null ? [...state.completedRounds, {
        roundIndex: state.roundIndex, chooserId: chooserForRound(state.order, state.roundIndex),
        prompt: state.prompt, assignments: state.assignments, finals: state.finals,
        votes: state.votes, reactions: state.reactions,
      }] : state.completedRounds;
      return { ...state, phase: change.state, completedRounds, version: state.version + 1,
        readyForNext: [], imageIndex: nextKey === "voting" ? state.imageIndex + 1 : state.imageIndex };
    }
    if (key !== "roundResults") return null;
    const policy = state.settings.roundsPolicy;
    const limit = policy === "rotation" ? state.order.length : policy === "open" ? null : policy;
    const nextIndex = state.roundIndex + 1;
    if (limit !== null && nextIndex >= limit) {
      const change = transition("finalResults", PRESENTATION_MS);
      return change.changed ? { ...state, phase: change.state, version: state.version + 1 } : null;
    }
    const choices = selectPromptChoices(host.catalog, state.settings, state.usedIds, randomFor(`${state.seed}:round:${nextIndex}`));
    if (choices.kind !== "choices") return null;
    const change = transition("promptSelect", 30000);
    if (!change.changed) return null;
    return { ...state, phase: change.state, version: state.version + 1, roundIndex: nextIndex,
      options: choices.options, prompt: null, assignments: [], finals: [], votes: [], reactions: [], imageIndex: 0, readyForNext: [] };
  }

  function finishBallot(state: DrawVoteSession, clock: Clock): DrawVoteSession {
    const recorded = { ...state, version: state.version + 1 };
    if (state.phase.phaseKey !== "voting") return recorded;
    const final = state.finals[state.imageIndex];
    if (!final) return recorded;
    const complete = state.order.filter((id) => id !== final.authorId).every((id) =>
      state.votes.some((v) => v.drawingId === final.presentationId && v.voterPlayerId === id) &&
      (!state.settings.reactionTypes.length || state.reactions.some((r) => r.active &&
        r.drawingId === final.presentationId && r.voterPlayerId === id)));
    return complete ? advancePresentation(state, clock) ?? recorded : recorded;
  }

  function validateCommand(state: Readonly<DrawVoteSession>, actor: ViewerContext, raw: CommandEnvelope, clock: Clock):
    { ok: true; command: Authorized } | Failure {
    const parsed = CommandEnvelope.safeParse(raw);
    if (!parsed.success) return { ok: false, code: "invalid" };
    const command = parsed.data;
    if (!("sessionId" in command) || !("expectedPhaseRevision" in command) ||
      command.roomId !== host.roomId || command.sessionId !== host.sessionId ||
      !member(state, actor)) return { ok: false, code: "denied" };
    if (command.expectedPhaseRevision !== state.phase.phaseRevision || actor.phaseRevision !== state.phase.phaseRevision)
      return { ok: false, code: "conflict" };
    const time = Timestamp.parse(clock.nowMs());
    const fixed: Clock = { nowMs: () => time };
    const accept = (next: DrawVoteSession | null): { ok: true; command: Authorized } | Failure =>
      next ? { ok: true, command: { baseVersion: state.version, next } } : { ok: false, code: "notReady" };
    const admin = actor.permissions.includes("admin");
    if (command.kind === "pause" || command.kind === "resume") {
      if (!admin) return { ok: false, code: "denied" };
      const change = command.kind === "pause" ? pausePhase(state.phase, state.phase.phaseRevision, fixed)
        : resumePhase(state.phase, state.phase.phaseRevision, fixed);
      if (!change.changed) return { ok: false, code: change.reason === "expired" ? "expired" : "conflict" };
      return accept({ ...state, phase: change.state, version: state.version + 1 });
    }
    if (state.phase.clock.paused) return { ok: false, code: "paused" };
    if (state.phase.clock.deadlineMs !== null && time >= state.phase.clock.deadlineMs) return { ok: false, code: "expired" };
    if (command.kind === "selectPrompt") {
      const resolution = confirmPromptChoice(choiceState(state), actor, command, fixed);
      if (!resolution.ok) return { ok: false, code: resolution.reason === "denied" ? "denied" : "invalid" };
      return accept(beginDraw(state, resolution, fixed, false));
    }
    if (command.kind === "submitDrawing") {
      const assignment = state.assignments.find((a) => a.authorId === actor.playerId && a.drawingId === command.payload.drawingId);
      if (state.phase.phaseKey !== "draw" || actor.role !== "active" || !actor.permissions.includes("draw") || !assignment)
        return { ok: false, code: "denied" };
      if (state.finals.some((f) => f.drawingId === assignment.drawingId)) return { ok: false, code: "conflict" };
      const image = host.readFinal(assignment.drawingId, command.payload.expectedRevision);
      if (!image) return { ok: false, code: "conflict" };
      const finals = [...state.finals, { ...assignment, presentationId: DrawingId.parse(image.presentationId), imageRef: image.imageRef }];
      if (new Set(finals.map((f) => f.presentationId)).size !== finals.length) return { ok: false, code: "invalid" };
      if (state.completedRounds.some((round) => round.finals.some((f) => f.presentationId === image.presentationId)) ||
        (state.settings.anonymous && state.assignments.some((a) => a.drawingId === image.presentationId)))
        return { ok: false, code: "invalid" };
      const next = { ...state, finals, version: state.version + 1 };
      return accept(state.settings.earlyFinish && finals.length === state.assignments.length ? beginVoting(next, fixed, false) : next);
    }
    const context = ballot(state, actor);
    if (command.kind === "vote" && context && command.payload.drawingId === context.drawing.id) {
      const vote = confirmVote(context, command.payload.rating, state.votes, time);
      if (!vote.ok) return { ok: false, code: vote.code === "alreadyVoted" ? "duplicateVote" : "denied" };
      const votes = [...state.votes, vote.value];
      return accept(finishBallot({ ...state, votes }, fixed));
    }
    if (command.kind === "toggleReaction" && context && command.payload.drawingId === context.drawing.id) {
      const reaction = toggleReaction(context, command.payload.type, state.reactions);
      if (!reaction.ok) return { ok: false, code: "denied" };
      const value = reaction.value;
      const reactions = state.reactions.filter((r) => !(r.drawingId === value.drawingId &&
        r.voterPlayerId === value.voterPlayerId && r.type === value.type));
      return accept(finishBallot({ ...state, reactions: [...reactions, value] }, fixed));
    }
    if (command.kind === "presentationReady" && state.phase.phaseKey === "roundResults") {
      if (actor.role !== "active" || !state.order.includes(actor.playerId)) return { ok: false, code: "denied" };
      const previous = state.readyForNext ?? [];
      if (previous.includes(actor.playerId)) return { ok: false, code: "conflict" };
      const readyForNext = [...previous, actor.playerId];
      const next = { ...state, readyForNext };
      return accept(readyForNext.length === state.order.length ? advancePresentation(next, fixed) : { ...next, version: state.version + 1 });
    }
    if (command.kind === "advance" && admin) {
      return accept(advancePresentation(state, fixed));
    }
    if (command.kind === "setGalleryPage" && state.phase.phaseKey === "gallery") {
      const current = state.galleryViews?.[actor.playerId] ?? state.galleryQuery ?? { ...galleryPresentation(state, 0).query };
      const pages = galleryPresentation(state, 0, current).pageCount;
      if (command.payload.page >= pages) return { ok: false, code: "invalid" };
      return accept({ ...state, galleryViews: { ...state.galleryViews, [actor.playerId]: { ...current, page: command.payload.page } }, version: state.version + 1 });
    }
    if (command.kind === "setGalleryQuery" && state.phase.phaseKey === "gallery") {
      const query = command.payload.query;
      if (query.page >= galleryPresentation(state, 0, query).pageCount) return { ok: false, code: "invalid" };
      return accept({ ...state, galleryViews: { ...state.galleryViews, [actor.playerId]: query }, version: state.version + 1 });
    }
    if (command.kind === "finishSession" && admin && state.settings.roundsPolicy === "open" && state.phase.phaseKey === "roundResults") {
      const change = advancePhase(state.phase, state.phase.phaseRevision, { phaseKey: "finalResults", durationMs: null }, fixed);
      return accept(change.changed ? { ...state, phase: change.state, version: state.version + 1 } : null);
    }
    return { ok: false, code: "denied" };
  }

  function reduce(state: Readonly<DrawVoteSession>, command: Authorized): DrawVoteSession {
    if (state.version !== command.baseVersion) throw Error("staleCommand");
    return command.next;
  }

  function handleDeadline(state: Readonly<DrawVoteSession>, expected: number, clock: Clock): DrawVoteSession {
    if (state.phase.phaseRevision !== expected || state.phase.clock.paused) return state;
    const end = state.phase.clock.deadlineMs;
    if (end === null || Timestamp.parse(clock.nowMs()) < end) return state;
    if (state.phase.phaseKey === "promptSelect") {
      const result = fallbackPromptChoice(choiceState(state), expected, clock, randomFor(`${state.seed}:fallback`));
      return result.ok ? beginDraw(state, result, clock, true) ?? state : state;
    }
    if (state.phase.phaseKey === "draw") return beginVoting(state, clock, true) ?? state;
    if (["voting", "reveal", "roundResults", "finalResults", "awards"].includes(state.phase.phaseKey))
      return advancePresentation(state, clock, true) ?? state;
    return state;
  }

  function projectView(state: Readonly<DrawVoteSession>, viewer: ViewerContext): GameView {
    if (!member(state, viewer) || viewer.phaseRevision !== state.phase.phaseRevision) throw Error("denied");
    const key = state.phase.phaseKey;
    const final = state.finals[state.imageIndex];
    let phase: unknown;
    if (key === "promptSelect") phase = { phaseKey: key, selection: viewer.playerId === chooserForRound(state.order, state.roundIndex) &&
      viewer.role === "active" && viewer.permissions.includes("selectPrompt")
      ? { kind: "choosing", options: state.options } : { kind: "waiting", chooserId: chooserForRound(state.order, state.roundIndex) } };
    else if (key === "draw") phase = { phaseKey: key, prompt: state.prompt,
      drawingId: viewer.role === "active" ? state.assignments.find((a) => a.authorId === viewer.playerId &&
        !state.finals.some((f) => f.drawingId === a.drawingId))?.drawingId ?? null : null };
    else if ((key === "voting" || key === "reveal") && final) {
      const image = { drawingId: final.presentationId, imageRef: final.imageRef, prompt: state.prompt };
      const votes = state.votes.filter((v) => v.drawingId === final.presentationId);
      const reactions = state.settings.reactionTypes.map((type) => ({ type, count: state.reactions.filter((r) =>
        r.active && r.drawingId === final.presentationId && r.type === type).length }));
      const ownReactions = state.reactions.filter((r) => r.active && r.drawingId === final.presentationId &&
        r.voterPlayerId === viewer.playerId).map((r) => r.type);
      const canReact = viewer.permissions.includes("react") && viewer.playerId !== final.authorId && !state.phase.clock.paused;
      phase = key === "voting" ? { phaseKey: key, ...image, reactions, ownReactions, canReact,
        canVote: member(state, viewer) && viewer.permissions.includes("vote") &&
        final.authorId !== viewer.playerId && (viewer.role !== "spectator" ||
          (state.settings.spectatorsEnabled && state.settings.spectatorsCanVote)) &&
        !votes.some((v) => v.voterPlayerId === viewer.playerId) && !state.phase.clock.paused }
        : { phaseKey: key, ...image, authorId: final.authorId,
          score: { sum: votes.reduce((sum, v) => sum + v.rating, 0), count: votes.length },
          reactions, ownReactions, canReact };
    } else if (key === "roundResults") phase = { phaseKey: key, presentation: roundPresentation(state),
      ready: { canReady: viewer.role === "active" && state.order.includes(viewer.playerId) && !state.phase.clock.paused,
        ownReady: (state.readyForNext ?? []).includes(viewer.playerId), count: (state.readyForNext ?? []).length, total: state.order.length } };
    else if (key === "finalResults") phase = { phaseKey: key, presentation: finalPresentation(state) };
    else if (key === "awards") phase = { phaseKey: key, presentation: awardPresentation(state) };
    else if (key === "gallery") {
      const query = state.galleryViews?.[viewer.playerId] ?? state.galleryQuery;
      phase = { phaseKey: key, presentation: galleryPresentation(state, query?.page ?? state.galleryPage, query) };
    }
    else throw Error("unsupportedPhase");
    return GameView.parse({
      schemaVersion: 1, roomId: host.roomId, sessionId: host.sessionId, gameKey: "draw-and-vote",
      phaseRevision: state.phase.phaseRevision, serverTimeMs: Timestamp.parse(host.clock.nowMs()),
      clock: state.phase.clock, ownPermissions: viewer.permissions, phase,
    });
  }
  return { initialState, validateCommand, reduce, handleDeadline, projectView } satisfies GamePlugin<DrawVoteSession, Authorized>;
}
