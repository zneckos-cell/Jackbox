import { advanceDuePhase, advancePhase, createPhase, pausePhase, resumePhase, type PhaseState } from "@jackbox/game-engine";
import {
  Award, defaultGalleryQuery, DrawingId, FrozenDrawingRef, galleryCreators, GameView, Prompt, queryGallery, Settings,
  type ChainId, type Clock, type FrozenDrawingRef as Frozen, type GalleryQuery, type GamePlugin,
  type PlayerId, type Reaction, type RoomId, type SessionId,
} from "@jackbox/types";
import { planRelay, type RelayAssignment } from "./relay-plan.ts";

type PresentationRef = NonNullable<Extract<GameView["phase"], { phaseKey: "describe" }>["assignment"]>["previousImageRef"];
export type BlindRelayDependencies = {
  roomId: RoomId;
  sessionId: SessionId;
  clock: Clock;
  chainIds: (seed: string, count: number) => readonly ChainId[];
  drawingFor: (chainId: ChainId, step: number) => DrawingId | null;
  frozenDrawing: (drawingId: DrawingId, revision: number) => unknown;
  latestDrawing: (drawingId: DrawingId) => unknown;
  presentationFor: (drawing: Frozen) => PresentationRef;
  selectOptions: (playerId: PlayerId, seed: string) => readonly Prompt[];
  publicDrawLabel: string;
};
type Contribution = { chainId: ChainId; step: number; frozen: Frozen };
export type BlindRelayState = {
  phase: PhaseState;
  version: number;
  step: number;
  plan: readonly (readonly RelayAssignment[])[];
  roster: readonly PlayerId[];
  settings: Settings;
  options: Record<string, readonly Prompt[]>;
  prompts: Record<string, string>;
  entries: readonly Contribution[];
  votes: { playerId: PlayerId; chainId: ChainId }[];
  reactions: Reaction[];
  creatorNames: Record<string, string>;
  galleryViews: Record<string, GalleryQuery>;
  playback: { index: number; playing: boolean };
};

export function createBlindRelayPlugin(deps: BlindRelayDependencies): GamePlugin<BlindRelayState, { baseVersion: number; next: BlindRelayState }> {
  function assignment(state: Readonly<BlindRelayState>, playerId: PlayerId) {
    return state.plan[state.step]?.find((a) => a.drawerId === playerId);
  }
  function entry(state: Readonly<BlindRelayState>, chainId: ChainId, step: number) {
    return state.entries.find((e) => e.chainId === chainId && e.step === step);
  }
  function finals(state: Readonly<BlindRelayState>) {
    return (state.plan[0] ?? []).flatMap((a) => {
      const latest = [...state.entries].reverse().find((e) => e.chainId === a.chainId);
      const ref = latest && deps.presentationFor(latest.frozen);
      return ref ? [{ chainId: a.chainId, drawingId: DrawingId.parse(ref), imageRef: ref,
        authorId: a.drawerId, prompt: state.prompts[a.drawerId] ?? deps.publicDrawLabel }] : [];
    });
  }
  function gallery(state: Readonly<BlindRelayState>, playerId: PlayerId) {
    const query = state.galleryViews[playerId] ?? defaultGalleryQuery;
    const items = finals(state).map(({ drawingId, imageRef, authorId, prompt }) => ({
      drawingId, imageRef, authorId, prompt, score: null,
      reactions: state.settings.reactionTypes.map((type) => ({ type, count: state.reactions.filter((r) =>
        r.drawingId === drawingId && r.type === type && r.active).length })).filter((r) => r.count > 0),
    }));
    const sorted = queryGallery(items, query, state.creatorNames);
    const pageCount = Math.max(1, Math.ceil(sorted.length / 144));
    return { page: query.page, pageCount, query, creators: galleryCreators(items, state.creatorNames),
      entries: sorted.slice(query.page * 144, (query.page + 1) * 144) };
  }
  function move(state: BlindRelayState, key: PhaseState["phaseKey"], durationMs: number | null, clock: Clock, due = false) {
    const change = due ? advanceDuePhase(state.phase, state.phase.phaseRevision, { phaseKey: key, durationMs }, clock)
      : advancePhase(state.phase, state.phase.phaseRevision, { phaseKey: key, durationMs }, clock);
    return change.changed ? { ...state, phase: change.state } : state;
  }
  function nextDraw(state: BlindRelayState, clock: Clock, due: boolean) {
    const step = state.step + 1;
    const done = step >= state.roster.length;
    const next = move(state, done ? "relayReveal" : "draw", done ? null : state.settings.durationMs, clock, due);
    return next === state ? state : { ...next, step };
  }
  function begin(state: BlindRelayState, clock: Clock, due: boolean) {
    return move(state, "draw", state.settings.durationMs, clock, due);
  }
  return {
    initialState(raw, participants, seed) {
      const settings = Settings.parse(raw);
      if (settings.gameKey !== "drawing-relay" || settings.relaySettings?.mode !== "blind") throw Error("invalidBlindSettings");
      const roster = participants.filter((p) => p.role === "active").map((p) => p.playerId);
      const plan = planRelay(roster, deps.chainIds(seed, roster.length), { mode: "parallel", lockPrevious: settings.relaySettings.lockPrevious });
      const options = Object.fromEntries(roster.map((id) => {
        const choices = deps.selectOptions(id, seed).map((p) => Prompt.parse(p));
        if (choices.length !== 3 || new Set(choices.map((p) => p.id)).size !== 3) throw Error("invalidPromptOptions");
        return [id, choices];
      }));
      return { phase: createPhase(deps.sessionId, { phaseKey: "promptSelect", durationMs: 30000 }, deps.clock),
        version: 0, step: 0, plan, roster: Object.freeze(roster), settings, options, prompts: {}, entries: [], votes: [],
        reactions: [], galleryViews: {}, playback: { index: 0, playing: false },
        creatorNames: Object.fromEntries(participants.map((p) => [p.playerId, p.nickname])) };
    },
    validateCommand(state, actor, command, clock) {
      const fail = (code: "denied" | "conflict" | "expired" | "paused" | "invalid") => ({ ok: false as const, code });
      if (actor.roomId !== deps.roomId || actor.sessionId !== deps.sessionId ||
        !("roomId" in command) || command.roomId !== deps.roomId || !("sessionId" in command) ||
        command.sessionId !== deps.sessionId || !("expectedPhaseRevision" in command) ||
        command.expectedPhaseRevision !== state.phase.phaseRevision || actor.phaseRevision !== state.phase.phaseRevision) return fail("denied");
      const active = actor.role === "active" && state.roster.includes(actor.playerId);
      const spectator = actor.role !== "active" && actor.permissions.includes("watch") &&
        (state.settings.spectatorsEnabled || state.roster.includes(actor.playerId));
      if (!active && !spectator) return fail("denied");
      let next: BlindRelayState = { ...state, version: state.version + 1 };
      if (command.kind === "pause" || command.kind === "resume") {
        if (!actor.permissions.includes("admin")) return fail("denied");
        const change = command.kind === "pause" ? pausePhase(state.phase, state.phase.phaseRevision, clock)
          : resumePhase(state.phase, state.phase.phaseRevision, clock);
        if (!change.changed) return fail("conflict");
        next.phase = change.state;
      } else {
        if (state.phase.clock.paused) return fail("paused");
        if (state.phase.clock.deadlineMs !== null && clock.nowMs() >= state.phase.clock.deadlineMs) return fail("expired");
        const key = state.phase.phaseKey;
        if (command.kind === "selectPrompt" && key === "promptSelect") {
          if (!active || !actor.permissions.includes("selectPrompt")) return fail("denied");
          if (state.prompts[actor.playerId]) return fail("conflict");
          const choice = command.payload.choice;
          const prompt = choice.source === "custom" ? state.settings.customPromptEnabled ? choice.text : null
            : state.options[actor.playerId]?.find((p) => p.id === choice.promptId)?.[state.settings.promptLocale];
          if (!prompt) return fail("invalid");
          next.prompts = { ...state.prompts, [actor.playerId]: prompt };
          if (state.roster.every((id) => !!next.prompts[id])) next = begin(next, clock, false);
        } else if (command.kind === "submitDrawing" && key === "draw") {
          const assigned = assignment(state, actor.playerId);
          if (!active || !actor.permissions.includes("draw") || !assigned ||
            deps.drawingFor(assigned.chainId, state.step) !== command.payload.drawingId ||
            !actor.assignedDrawingIds.includes(command.payload.drawingId)) return fail("denied");
          if (entry(state, assigned.chainId, state.step)) return fail("conflict");
          const frozen = FrozenDrawingRef.safeParse(deps.frozenDrawing(command.payload.drawingId, command.payload.expectedRevision));
          if (!frozen.success || frozen.data.drawingId !== command.payload.drawingId ||
            frozen.data.revision !== command.payload.expectedRevision) return fail("invalid");
          next.entries = [...state.entries, { chainId: assigned.chainId, step: state.step, frozen: frozen.data }];
          if ((state.plan[state.step] ?? []).every((a) => !!entry(next, a.chainId, state.step)))
            next = nextDraw(next, clock, false);
        } else if (command.kind === "setRelayPlayback" && key === "relayReveal") {
          if (!actor.permissions.includes("admin") || command.payload.index >= state.roster.length * (state.roster.length + 2))
            return fail("denied");
          next.playback = command.payload;
        } else if (command.kind === "relayVote" && key === "finalVote") {
          if ((!active && !state.settings.spectatorsCanVote) || !actor.permissions.includes("vote") ||
            !finals(state).some((f) => f.chainId === command.payload.chainId)) return fail("denied");
          if (state.votes.some((v) => v.playerId === actor.playerId)) return fail("conflict");
          next.votes = [...state.votes, { playerId: actor.playerId, chainId: command.payload.chainId }];
        } else if (command.kind === "toggleReaction" && key === "relayReveal") {
          const { drawingId, type } = command.payload;
          if (!actor.permissions.includes("react") || !state.settings.reactionTypes.includes(type) ||
            !finals(state).some((f) => f.drawingId === drawingId)) return fail("denied");
          const previous = state.reactions.find((r) => r.drawingId === drawingId && r.type === type && r.voterPlayerId === actor.playerId);
          next.reactions = [...state.reactions.filter((r) => r !== previous), { drawingId, type, voterPlayerId: actor.playerId, active: !previous?.active }];
        } else if (command.kind === "advance" && actor.permissions.includes("admin")) {
          const target = key === "relayReveal" ? state.settings.relaySettings?.finalVote && finals(state).length > 1 ? "finalVote" : "awards"
            : key === "finalVote" ? "awards" : key === "awards" ? "gallery" : null;
          if (!target) return fail("denied");
          next = move(next, target, target === "finalVote" ? 30000 : target === "awards" ? 15000 : null, clock);
        } else if ((command.kind === "setGalleryPage" || command.kind === "setGalleryQuery") && key === "gallery") {
          const query = command.kind === "setGalleryQuery" ? command.payload.query
            : { ...(state.galleryViews[actor.playerId] ?? defaultGalleryQuery), page: command.payload.page };
          next.galleryViews = { ...state.galleryViews, [actor.playerId]: query };
          if (query.page >= gallery(next, actor.playerId).pageCount) return fail("invalid");
        } else return fail("denied");
      }
      return { ok: true, command: { baseVersion: state.version, next } };
    },
    reduce(state, command) {
      if (state.version !== command.baseVersion) throw Error("staleCommand");
      return command.next;
    },
    handleDeadline(state, expected, clock) {
      if (state.phase.phaseRevision !== expected || state.phase.clock.paused ||
        state.phase.clock.deadlineMs === null || clock.nowMs() < state.phase.clock.deadlineMs) return state as BlindRelayState;
      let next: BlindRelayState = { ...state, version: state.version + 1 };
      if (state.phase.phaseKey === "promptSelect") {
        next.prompts = { ...state.prompts };
        for (const id of state.roster) if (!next.prompts[id]) {
          const option = state.options[id]?.[0];
          if (!option) throw Error("invalidPromptOptions");
          next.prompts[id] = option[state.settings.promptLocale];
        }
        return begin(next, clock, true);
      }
      if (state.phase.phaseKey === "draw") {
        const entries = [...state.entries];
        for (const a of state.plan[state.step] ?? []) {
          if (entry(state, a.chainId, state.step)) continue;
          const id = deps.drawingFor(a.chainId, state.step);
          const frozen = id && FrozenDrawingRef.safeParse(deps.latestDrawing(id));
          if (frozen?.success && frozen.data.drawingId === id)
            entries.push({ chainId: a.chainId, step: state.step, frozen: frozen.data });
        }
        next = { ...next, entries };
        return nextDraw(next, clock, true);
      }
      if (state.phase.phaseKey === "finalVote") return move(next, "awards", 15000, clock, true);
      if (state.phase.phaseKey === "awards") return move(next, "gallery", null, clock, true);
      return state as BlindRelayState;
    },
    projectView(state, viewer) {
      if (viewer.roomId !== deps.roomId || viewer.sessionId !== deps.sessionId || viewer.phaseRevision !== state.phase.phaseRevision ||
        (viewer.role === "active" ? !state.roster.includes(viewer.playerId) : !viewer.permissions.includes("watch") ||
          (!state.settings.spectatorsEnabled && !state.roster.includes(viewer.playerId)))) throw Error("denied");
      const active = viewer.role === "active" && state.roster.includes(viewer.playerId);
      const key = state.phase.phaseKey;
      let phase: unknown;
      const meta = { round: Math.min(state.step + 1, state.roster.length), total: state.roster.length,
        playerCount: state.roster.length, submittedCount: 0, ownSubmitted: false };
      if (key === "promptSelect") {
        const chosen = active && !!state.prompts[viewer.playerId];
        const options = active && !chosen ? state.options[viewer.playerId] : null;
        phase = { phaseKey: key, selection: options ? { kind: "choosing", options } : { kind: "waiting", chooserId: viewer.playerId },
          blindRelay: { ...meta, submittedCount: Object.keys(state.prompts).length, ownSubmitted: chosen } };
      } else if (key === "draw") {
        const assigned = active ? assignment(state, viewer.playerId) : undefined;
        const submitted = !!assigned && !!entry(state, assigned.chainId, state.step);
        const id = assigned && !submitted ? deps.drawingFor(assigned.chainId, state.step) : null;
        phase = { phaseKey: key, drawingId: id && viewer.assignedDrawingIds.includes(id) ? id : null,
          prompt: state.step === 0 && active ? state.prompts[viewer.playerId] ?? deps.publicDrawLabel : deps.publicDrawLabel,
          blindRelay: { ...meta, submittedCount: (state.plan[state.step] ?? []).filter((a) => !!entry(state, a.chainId, state.step)).length,
            ownSubmitted: submitted } };
      } else if (key === "relayReveal") {
        phase = { phaseKey: key, playback: state.playback, presentation: { steps: (state.plan[0] ?? []).flatMap((original) =>
          state.plan.map((_, step) => {
            const a = state.plan[step]?.find((item) => item.chainId === original.chainId);
            const current = entry(state, original.chainId, step);
            const previous = [...state.entries].reverse().find((e) => e.chainId === original.chainId && e.step < step);
            const final = finals(state).find((f) => f.chainId === original.chainId);
            return { chainId: original.chainId, step, describerId: original.drawerId, drawerId: a?.drawerId ?? original.drawerId,
              instruction: step === 0 ? state.prompts[original.drawerId] ?? null : null,
              before: previous ? deps.presentationFor(previous.frozen) : null,
              after: current ? deps.presentationFor(current.frozen) : null,
              ...(final && step === state.roster.length - 1 ? { drawingId: final.drawingId,
                reactions: state.settings.reactionTypes.map((type) => ({ type, count: state.reactions.filter((r) =>
                  r.active && r.drawingId === final.drawingId && r.type === type).length })),
                ownReactions: state.reactions.filter((r) => r.active && r.drawingId === final.drawingId && r.voterPlayerId === viewer.playerId).map((r) => r.type),
                canReact: viewer.permissions.includes("react") && !state.phase.clock.paused,
              } : {}) };
          })) } };
      } else if (key === "finalVote") phase = { phaseKey: key, presentation: {
        choices: finals(state).map(({ chainId, drawingId, imageRef }) => ({ chainId, drawingId, imageRef })),
        selectedChainId: state.votes.find((v) => v.playerId === viewer.playerId)?.chainId ?? null } };
      else if (key === "awards") {
        const counts = (state.plan[0] ?? []).map((a) => ({ id: a.chainId, count: state.votes.filter((v) => v.chainId === a.chainId).length }));
        const best = Math.max(0, ...counts.map((c) => c.count));
        const winners = finals(state).filter((f) => counts.some((c) => c.id === f.chainId && c.count === best));
        const awards: Award[] = [];
        if (best && winners.length) awards.push(Award.parse({ scope: "image", awardType: "relay-favorite",
          subjectIds: winners.map((f) => f.drawingId), value: best, voteCount: best }));
        for (const type of state.settings.reactionTypes) {
          const reactions = finals(state).map((f) => ({ id: f.drawingId, count: state.reactions.filter((r) =>
            r.drawingId === f.drawingId && r.type === type && r.active).length }));
          const maximum = Math.max(0, ...reactions.map((r) => r.count));
          if (maximum) awards.push(Award.parse({ scope: "image", awardType: `image-${type}`,
            subjectIds: reactions.filter((r) => r.count === maximum).map((r) => r.id), value: maximum, voteCount: maximum }));
        }
        phase = { phaseKey: key, presentation: awards };
      } else if (key === "gallery") phase = { phaseKey: key, presentation: gallery(state, viewer.playerId) };
      else throw Error("invalidBlindPhase");
      return GameView.parse({ schemaVersion: 1, roomId: deps.roomId, sessionId: deps.sessionId, gameKey: "drawing-relay",
        phaseRevision: state.phase.phaseRevision, serverTimeMs: deps.clock.nowMs(), clock: state.phase.clock,
        ownPermissions: viewer.permissions, phase });
    },
  };
}
