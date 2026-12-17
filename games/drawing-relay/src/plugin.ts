import { advanceDuePhase, advancePhase, createPhase, pausePhase, resumePhase, type PhaseState } from "@jackbox/game-engine";
import {
  Award, defaultGalleryQuery, DrawingId, galleryCreators, GameView, queryGallery, Settings, type ChainId, type Clock, type FrozenDrawingRef,
  type GalleryQuery, type GamePlugin, type PlayerId, type Reaction, type RoomId, type SessionId,
} from "@jackbox/types";
import { validateRelayHandoff } from "./handoff.ts";
import { planRelay, type RelayAssignment } from "./relay-plan.ts";
export { createBlindRelayPlugin, type BlindRelayDependencies, type BlindRelayState } from "./blind-plugin.ts";

type PresentationRef = NonNullable<Extract<GameView["phase"], { phaseKey: "describe" }>["assignment"]>["previousImageRef"];
type Dependencies = {
  roomId: RoomId;
  sessionId: SessionId;
  clock: Clock;
  chainIds: (seed: string, count: number) => readonly ChainId[];
  drawingFor: (chainId: ChainId, step: number) => DrawingId | null;
  frozenDrawing: (drawingId: DrawingId, revision: number) => unknown;
  presentationFor: (drawing: FrozenDrawingRef) => PresentationRef;
  // Public, localized text for viewers without an assigned drawing.
  publicDrawLabel: string;
};
type Entry = {
  chainId: ChainId;
  step: number;
  instruction?: string;
  frozen?: FrozenDrawingRef;
};
export type RelayState = {
  phase: PhaseState;
  step: number;
  plan: readonly (readonly RelayAssignment[])[];
  roster: readonly PlayerId[];
  spectatorsEnabled: boolean;
  spectatorsCanVote: boolean;
  entries: readonly Entry[];
  describeMs: number;
  drawMs: number;
  finalVote: boolean;
  reactionTypes: Reaction["type"][];
  votes: { playerId: PlayerId; chainId: ChainId }[];
  reactions: Reaction[];
  galleryPage: number;
  galleryQuery?: GalleryQuery;
  galleryViews?: Record<string, GalleryQuery>;
  creatorNames?: Record<string, string>;
};
type HandoffAccepted = {
  phaseRevision: number;
  assignment: RelayAssignment;
} & ({ kind: "describe"; instruction: string } | { kind: "submitDrawing"; frozen: FrozenDrawingRef });
type Accepted = HandoffAccepted | { phaseRevision: number; kind: "transition"; phase: PhaseState }
  | { phaseRevision: number; kind: "reaction"; reaction: Reaction }
  | { phaseRevision: number; kind: "vote"; playerId: PlayerId; chainId: ChainId }
  | { phaseRevision: number; kind: "galleryQuery"; playerId: PlayerId; query: GalleryQuery };

function relayFinals(state: Readonly<RelayState>, presentationFor: Dependencies["presentationFor"]) {
  const seen = new Set<ChainId>();
  return [...state.entries].reverse().flatMap((entry) => {
    if (!entry.frozen || seen.has(entry.chainId)) return [];
    seen.add(entry.chainId);
    const assignment = state.plan[entry.step]?.find((a) => a.chainId === entry.chainId);
    const imageRef = presentationFor(entry.frozen);
    if (!assignment || !imageRef) return [];
    return [{ chainId: entry.chainId, step: entry.step, drawingId: DrawingId.parse(imageRef), imageRef,
      authorId: assignment.drawerId, instruction: entry.instruction }];
  }).sort((a, b) => a.chainId.localeCompare(b.chainId));
}

export function relayGalleryPresentation(
  state: Readonly<RelayState>, page: number, presentationFor: Dependencies["presentationFor"], publicDrawLabel: string,
  query: GalleryQuery = state.galleryQuery ?? defaultGalleryQuery,
) {
  const entries = relayFinals(state, presentationFor).map(({ drawingId, imageRef, authorId, instruction }) => ({
    drawingId, imageRef, authorId, prompt: instruction ?? publicDrawLabel, score: null,
    reactions: state.reactionTypes.map((type) => ({ type, count: state.reactions.filter((r) =>
      r.drawingId === drawingId && r.type === type && r.active).length })).filter((r) => r.count > 0),
  }));
  const sorted = queryGallery(entries, { ...query, page }, state.creatorNames);
  const pageCount = Math.max(1, Math.ceil(sorted.length / 144));
  return { page, pageCount, query: { ...query, page }, creators: galleryCreators(entries, state.creatorNames),
    entries: sorted.slice(page * 144, (page + 1) * 144) };
}

// Local plugin. Adapters resolve authoritative resources and enforce drawing access independently.
export function createRelayPlugin(deps: Dependencies): GamePlugin<RelayState, Accepted> {
  function finals(state: Readonly<RelayState>) {
    return relayFinals(state, deps.presentationFor);
  }
  function prizes(state: Readonly<RelayState>) {
    const images = finals(state);
    const awards: Award[] = [];
    const voteCounts = images.map((image) => ({ id: image.drawingId,
      count: state.votes.filter((vote) => vote.chainId === image.chainId).length }));
    const favorite = Math.max(0, ...voteCounts.map((item) => item.count));
    if (favorite) awards.push(Award.parse({ scope: "image", awardType: "relay-favorite",
      subjectIds: voteCounts.filter((item) => item.count === favorite).map((item) => item.id),
      value: favorite, voteCount: favorite }));
    for (const type of state.reactionTypes) {
      const counts = images.map((image) => ({ id: image.drawingId,
        count: state.reactions.filter((r) => r.drawingId === image.drawingId && r.type === type && r.active).length }));
      const best = Math.max(0, ...counts.map((c) => c.count));
      if (best) awards.push(Award.parse({ scope: "image", awardType: `image-${type}`,
        subjectIds: counts.filter((c) => c.count === best).map((c) => c.id), value: best, voteCount: best }));
    }
    return awards;
  }
  return {
    initialState(raw, participants, seed) {
      const settings = Settings.parse(raw);
      if (settings.gameKey !== "drawing-relay" || !settings.relaySettings) throw Error("invalidRelaySettings");
      const relay = settings.relaySettings;
      const roster = participants.filter((p) => p.role === "active").map((p) => p.playerId);
      const plan = planRelay(roster, deps.chainIds(seed, relay.mode === "shared" ? 1 : roster.length), relay);
      return {
        phase: createPhase(deps.sessionId, { phaseKey: "describe", durationMs: relay.describeMs }, deps.clock),
        step: 0, plan, roster: Object.freeze(roster), spectatorsEnabled: settings.spectatorsEnabled,
        spectatorsCanVote: settings.spectatorsCanVote,
        entries: [], describeMs: relay.describeMs, drawMs: settings.durationMs,
        finalVote: relay.finalVote, reactionTypes: settings.reactionTypes, votes: [], reactions: [],
        galleryPage: 0, creatorNames: Object.fromEntries(participants.map((p) => [p.playerId, p.nickname])),
      };
    },
    validateCommand(state, actor, command, clock) {
      if (actor.roomId !== deps.roomId || actor.sessionId !== deps.sessionId ||
        !("roomId" in command) || command.roomId !== deps.roomId || !("sessionId" in command) || command.sessionId !== deps.sessionId ||
        !("expectedPhaseRevision" in command) || command.expectedPhaseRevision !== state.phase.phaseRevision ||
        actor.phaseRevision !== state.phase.phaseRevision) return { ok: false, code: "denied" };
      const eligible = actor.role === "active" ? state.roster.includes(actor.playerId)
        : (state.spectatorsEnabled || state.roster.includes(actor.playerId)) && actor.permissions.includes("watch");
      if (!eligible) return { ok: false, code: "denied" };
      if (command.kind === "pause" || command.kind === "resume") {
        if (!actor.permissions.includes("admin")) return { ok: false, code: "denied" };
        const change = command.kind === "pause" ? pausePhase(state.phase, state.phase.phaseRevision, clock)
          : resumePhase(state.phase, state.phase.phaseRevision, clock);
        return change.changed ? { ok: true, command: { kind: "transition", phaseRevision: state.phase.phaseRevision, phase: change.state } }
          : { ok: false, code: change.reason === "expired" ? "expired" : "conflict" };
      }
      if (state.phase.clock.paused) return { ok: false, code: "paused" };
      if (state.phase.clock.deadlineMs !== null && clock.nowMs() >= state.phase.clock.deadlineMs)
        return { ok: false, code: "expired" };
      const key = state.phase.phaseKey;
      if ((command.kind === "setGalleryPage" || command.kind === "setGalleryQuery") && key === "gallery") {
        const query = command.kind === "setGalleryQuery" ? command.payload.query
          : { ...(state.galleryViews?.[actor.playerId] ?? state.galleryQuery ?? defaultGalleryQuery), page: command.payload.page };
        const pages = relayGalleryPresentation(state, 0, deps.presentationFor, deps.publicDrawLabel, query).pageCount;
        if (query.page >= pages) return { ok: false, code: "invalid" };
        return { ok: true, command: { kind: "galleryQuery", phaseRevision: state.phase.phaseRevision, playerId: actor.playerId, query } };
      }
      if (command.kind === "advance" && actor.permissions.includes("admin")) {
        const target = key === "relayReveal" ? state.finalVote && finals(state).length > 1 ? "finalVote" : "awards"
          : key === "finalVote" ? "awards" : key === "awards" ? "gallery" : null;
        if (!target) return { ok: false, code: "denied" };
        const change = advancePhase(state.phase, state.phase.phaseRevision,
          { phaseKey: target, durationMs: target === "finalVote" ? 30000 : target === "awards" ? 15000 : null }, clock);
        return change.changed ? { ok: true, command: { kind: "transition", phaseRevision: state.phase.phaseRevision, phase: change.state } }
          : { ok: false, code: "conflict" };
      }
      if (command.kind === "relayVote" && key === "finalVote") {
        if (!actor.permissions.includes("vote") || (actor.role !== "active" && !state.spectatorsCanVote) ||
          !finals(state).some((image) => image.chainId === command.payload.chainId)) return { ok: false, code: "denied" };
        if (state.votes.some((vote) => vote.playerId === actor.playerId)) return { ok: false, code: "conflict" };
        return { ok: true, command: { kind: "vote", phaseRevision: state.phase.phaseRevision,
          playerId: actor.playerId, chainId: command.payload.chainId } };
      }
      if (command.kind === "toggleReaction" && key === "relayReveal" && actor.permissions.includes("react")) {
        const { drawingId, type } = command.payload;
        const final = finals(state).find((f) => f.drawingId === drawingId);
        if (!state.reactionTypes.includes(type) || !final || final.authorId === actor.playerId)
          return { ok: false, code: "denied" };
        const previous = state.reactions.find((r) => r.drawingId === drawingId && r.type === type && r.voterPlayerId === actor.playerId);
        return { ok: true, command: { kind: "reaction", phaseRevision: state.phase.phaseRevision,
          reaction: { drawingId, type, voterPlayerId: actor.playerId, active: !previous?.active } } };
      }
      if (!state.roster.includes(actor.playerId)) return { ok: false, code: "denied" };
      const assignments = state.plan[state.step] ?? [];
      const current = state.entries.filter((entry) => entry.step === state.step);
      const usable = state.phase.phaseKey === "draw"
        ? assignments.filter((a) => current.some((e) => e.chainId === a.chainId && e.instruction !== undefined))
        : assignments;
      const result = validateRelayHandoff(command, {
        actor, roomId: deps.roomId, sessionId: deps.sessionId,
        phase: state.phase.phaseKey === "describe" ? "describe" : state.phase.phaseKey === "draw" ? "draw" : "other",
        phaseRevision: state.phase.phaseRevision, clock: state.phase.clock, nowMs: clock.nowMs(),
        assignments: usable,
        describedChains: new Set(current.filter((e) => e.instruction !== undefined).map((e) => e.chainId)),
        submittedChains: new Set(current.filter((e) => e.frozen !== undefined).map((e) => e.chainId)),
        drawingForChain: (id) => deps.drawingFor(id, state.step),
        frozenDrawing: deps.frozenDrawing,
      });
      if (!result.ok) return { ok: false, code: result.code === "denied" ? "denied" :
        result.code === "expired" ? "expired" : result.code === "invalid" ? "invalid" : "conflict" };
      return { ok: true, command: { ...result, phaseRevision: state.phase.phaseRevision } };
    },
    reduce(state, command) {
      if (state.phase.phaseRevision !== command.phaseRevision) throw Error("staleCommand");
      if (command.kind === "transition") return { ...state, phase: command.phase };
      if (command.kind === "vote") {
        if (state.phase.phaseKey !== "finalVote" || state.votes.some((vote) => vote.playerId === command.playerId))
          throw Error("duplicateCommand");
        return { ...state, votes: [...state.votes, { playerId: command.playerId, chainId: command.chainId }] };
      }
      if (command.kind === "galleryQuery") {
        if (state.phase.phaseKey !== "gallery") throw Error("staleCommand");
        return { ...state, galleryViews: { ...state.galleryViews, [command.playerId]: command.query } };
      }
      if (command.kind === "reaction") {
        if (state.phase.phaseKey !== "relayReveal") throw Error("staleCommand");
        const r = command.reaction;
        return { ...state, reactions: [...state.reactions.filter((v) => v.drawingId !== r.drawingId ||
          v.voterPlayerId !== r.voterPlayerId || v.type !== r.type), r] };
      }
      if (state.phase.phaseRevision !== command.phaseRevision || state.step !== command.assignment.step ||
        state.phase.phaseKey !== (command.kind === "describe" ? "describe" : "draw")) throw Error("staleCommand");
      const chainId = command.assignment.chainId;
      const existing = state.entries.find((e) => e.step === state.step && e.chainId === chainId);
      if ((command.kind === "describe" && existing?.instruction !== undefined) ||
        (command.kind === "submitDrawing" && (!existing?.instruction || existing.frozen))) throw Error("duplicateCommand");
      const entry: Entry = command.kind === "describe"
        ? { chainId, step: state.step, instruction: command.instruction }
        : { ...existing, chainId, step: state.step, frozen: command.frozen };
      return { ...state, entries: [...state.entries.filter((e) => e !== existing), entry] };
    },
    handleDeadline(state, expected, clock) {
      const key = state.phase.phaseKey;
      if (key === "relayReveal" || key === "finalVote" || key === "awards") {
        const phaseKey = key === "relayReveal" ? "awards"
          : key === "finalVote" ? "awards" : "gallery";
        const change = advanceDuePhase(state.phase, expected, { phaseKey,
          durationMs: phaseKey === "awards" ? 15000 : null }, clock);
        return change.changed ? { ...state, phase: change.state } : state;
      }
      if (key !== "describe" && key !== "draw") return state;
      const nextStep = key === "draw" ? state.step + 1 : state.step;
      const phaseKey = key === "describe" ? "draw" : nextStep < state.plan.length ? "describe" : "relayReveal";
      const durationMs = phaseKey === "draw" ? state.drawMs : phaseKey === "describe" ? state.describeMs : 15000;
      const change = advanceDuePhase(state.phase, expected, { phaseKey, durationMs }, clock);
      return change.changed ? { ...state, phase: change.state, step: nextStep } : state;
    },
    projectView(state, viewer) {
      if (viewer.roomId !== deps.roomId || viewer.sessionId !== deps.sessionId ||
        viewer.phaseRevision !== state.phase.phaseRevision) throw Error("denied");
      if (viewer.role === "active" ? !state.roster.includes(viewer.playerId) :
        (!state.spectatorsEnabled && !state.roster.includes(viewer.playerId)) || !viewer.permissions.includes("watch")) throw Error("denied");
      const key = state.phase.phaseKey;
      const assignments = state.plan[state.step] ?? [];
      const describe = viewer.role === "active" && viewer.permissions.includes("describe")
        ? assignments.find((a) => a.describerId === viewer.playerId) : undefined;
      const draw = viewer.role === "active" && viewer.permissions.includes("draw")
        ? assignments.find((a) => a.drawerId === viewer.playerId) : undefined;
      let phase: unknown;
      if (key === "describe") {
        const previous = describe && [...state.entries].reverse().find((e) =>
          e.chainId === describe.chainId && e.step < state.step && e.frozen);
        const submitted = describe && state.entries.some((e) => e.chainId === describe.chainId && e.step === state.step && e.instruction !== undefined);
        phase = { phaseKey: key, assignment: describe && !submitted ? {
          chainId: describe.chainId, previousImageRef: previous?.frozen ? deps.presentationFor(previous.frozen) : null,
        } : null };
      } else if (key === "draw") {
        const entry = draw && state.entries.find((e) => e.step === state.step && e.chainId === draw.chainId);
        const instruction = entry?.instruction;
        const id = draw && instruction ? deps.drawingFor(draw.chainId, state.step) : null;
        phase = { phaseKey: key, drawingId: id && !entry?.frozen && viewer.assignedDrawingIds.includes(id) ? id : null,
          prompt: instruction && id && viewer.assignedDrawingIds.includes(id) ? instruction : deps.publicDrawLabel };
      } else if (key === "relayReveal") {
        const steps = state.plan.flatMap((assignmentsAtStep) => assignmentsAtStep.map((assignment) => {
          const entry = state.entries.find((e) => e.chainId === assignment.chainId && e.step === assignment.step);
          const previous = [...state.entries].reverse().find((e) =>
            e.chainId === assignment.chainId && e.step < assignment.step && e.frozen);
          const final = finals(state).find((f) => f.chainId === assignment.chainId && f.step === assignment.step);
          return {
            chainId: assignment.chainId, step: assignment.step, describerId: assignment.describerId,
            drawerId: assignment.drawerId, instruction: entry?.instruction ?? null,
            before: previous?.frozen ? deps.presentationFor(previous.frozen) : null,
            after: entry?.frozen ? deps.presentationFor(entry.frozen) : null,
            ...(final ? { drawingId: final.drawingId,
              reactions: state.reactionTypes.map((type) => ({ type, count: state.reactions.filter((r) =>
                r.active && r.drawingId === final.drawingId && r.type === type).length })),
              ownReactions: state.reactions.filter((r) => r.active && r.drawingId === final.drawingId &&
                r.voterPlayerId === viewer.playerId).map((r) => r.type),
              canReact: viewer.permissions.includes("react") && viewer.playerId !== final.authorId && !state.phase.clock.paused,
            } : {}),
          };
        }));
        phase = { phaseKey: key, presentation: { steps } };
      } else if (key === "finalVote") {
        phase = { phaseKey: key, presentation: { choices: finals(state).map(({ chainId, drawingId, imageRef }) =>
          ({ chainId, drawingId, imageRef })), selectedChainId: state.votes.find((v) => v.playerId === viewer.playerId)?.chainId ?? null } };
      } else if (key === "awards") phase = { phaseKey: key, presentation: prizes(state) };
      else if (key === "gallery") {
        const query = state.galleryViews?.[viewer.playerId] ?? state.galleryQuery ?? defaultGalleryQuery;
        phase = { phaseKey: key, presentation: relayGalleryPresentation(state, query.page, deps.presentationFor, deps.publicDrawLabel, query) };
      } else throw Error("invalidRelayPhase");
      return GameView.parse({
        schemaVersion: 1, roomId: deps.roomId, sessionId: deps.sessionId, gameKey: "drawing-relay",
        phaseRevision: state.phase.phaseRevision, serverTimeMs: deps.clock.nowMs(), clock: state.phase.clock,
        ownPermissions: viewer.permissions, phase,
      });
    },
  };
}
