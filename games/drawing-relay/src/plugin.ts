import { advanceDuePhase, createPhase, type PhaseState } from "@jackbox/game-engine";
import {
  GameView, Settings, type ChainId, type Clock, type DrawingId, type FrozenDrawingRef,
  type GamePlugin, type PlayerId, type RoomId, type SessionId,
} from "@jackbox/types";
import { validateRelayHandoff } from "./handoff.ts";
import { planRelay, type RelayAssignment } from "./relay-plan.ts";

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
  entries: readonly Entry[];
  describeMs: number;
  drawMs: number;
};
type Accepted = {
  phaseRevision: number;
  assignment: RelayAssignment;
} & ({ kind: "describe"; instruction: string } | { kind: "submitDrawing"; frozen: FrozenDrawingRef });

// Local plugin. Adapters resolve authoritative resources and enforce drawing access independently.
export function createRelayPlugin(deps: Dependencies): GamePlugin<RelayState, Accepted> {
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
        entries: [], describeMs: relay.describeMs, drawMs: settings.durationMs,
      };
    },
    validateCommand(state, actor, command, clock) {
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
      if (key !== "describe" && key !== "draw") return state;
      const nextStep = key === "draw" ? state.step + 1 : state.step;
      const phaseKey = key === "describe" ? "draw" : nextStep < state.plan.length ? "describe" : "relayReveal";
      const durationMs = phaseKey === "draw" ? state.drawMs : phaseKey === "describe" ? state.describeMs : null;
      const change = advanceDuePhase(state.phase, expected, { phaseKey, durationMs }, clock);
      return change.changed ? { ...state, phase: change.state, step: nextStep } : state;
    },
    projectView(state, viewer) {
      if (viewer.roomId !== deps.roomId || viewer.sessionId !== deps.sessionId ||
        viewer.phaseRevision !== state.phase.phaseRevision) throw Error("denied");
      if (viewer.role === "active" ? !state.roster.includes(viewer.playerId) :
        !state.spectatorsEnabled || !viewer.permissions.includes("watch")) throw Error("denied");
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
        phase = { phaseKey: key, assignment: describe ? {
          chainId: describe.chainId, previousImageRef: previous?.frozen ? deps.presentationFor(previous.frozen) : null,
        } : null };
      } else if (key === "draw") {
        const instruction = draw && state.entries.find((e) => e.step === state.step && e.chainId === draw.chainId)?.instruction;
        const id = draw && instruction ? deps.drawingFor(draw.chainId, state.step) : null;
        phase = { phaseKey: key, drawingId: id && viewer.assignedDrawingIds.includes(id) ? id : null,
          prompt: instruction && id && viewer.assignedDrawingIds.includes(id) ? instruction : deps.publicDrawLabel };
      } else if (key === "relayReveal") phase = { phaseKey: key };
      else throw Error("invalidRelayPhase");
      return GameView.parse({
        schemaVersion: 1, roomId: deps.roomId, sessionId: deps.sessionId, gameKey: "drawing-relay",
        phaseRevision: state.phase.phaseRevision, serverTimeMs: deps.clock.nowMs(), clock: state.phase.clock,
        ownPermissions: viewer.permissions, phase,
      });
    },
  };
}
