import {
  CommandEnvelope, FrozenDrawingRef, PhaseClock, Timestamp, type ChainId, type DrawingId,
  type RoomId, type SessionId, type ViewerContext,
} from "@jackbox/types";
import type { RelayAssignment } from "./relay-plan.ts";

// These fields and adapters must be supplied by the session authority.
export type RelayHandoffContext = {
  actor: ViewerContext;
  roomId: RoomId;
  sessionId: SessionId;
  phase: "describe" | "draw" | "other";
  phaseRevision: number;
  clock: PhaseClock;
  nowMs: number;
  assignments: readonly RelayAssignment[];
  describedChains: ReadonlySet<ChainId>;
  submittedChains: ReadonlySet<ChainId>;
  drawingForChain: (chainId: ChainId) => DrawingId | null;
  frozenDrawing: (drawingId: DrawingId, revision: number) => unknown;
};
type Rejection = "invalid" | "denied" | "stale" | "expired" | "duplicate";
const reject = (code: Rejection) => ({ ok: false as const, code });

export function validateRelayHandoff(raw: unknown, context: RelayHandoffContext) {
  const parsed = CommandEnvelope.safeParse(raw);
  if (!parsed.success) return reject("invalid");
  const command = parsed.data;
  if (command.kind !== "describe" && command.kind !== "submitDrawing") return reject("invalid");
  const { actor } = context;
  if (actor.role !== "active" || actor.roomId !== context.roomId || actor.sessionId !== context.sessionId ||
    command.roomId !== context.roomId || command.sessionId !== context.sessionId) return reject("denied");
  if (command.expectedPhaseRevision !== context.phaseRevision || actor.phaseRevision !== context.phaseRevision)
    return reject("stale");
  if (context.phase !== (command.kind === "describe" ? "describe" : "draw")) return reject("stale");
  const clock = PhaseClock.safeParse(context.clock);
  if (!clock.success || !Timestamp.safeParse(context.nowMs).success) return reject("invalid");
  if (clock.data.paused || (clock.data.deadlineMs !== null && context.nowMs >= clock.data.deadlineMs))
    return reject("expired");
  if (command.kind === "describe") {
    if (!actor.permissions.includes("describe")) return reject("denied");
    const assignment = context.assignments.find((a) => a.chainId === command.payload.chainId && a.describerId === actor.playerId);
    if (!assignment) return reject("denied");
    if (context.describedChains.has(assignment.chainId)) return reject("duplicate");
    return { ok: true as const, kind: "describe" as const, assignment, instruction: command.payload.instruction };
  }
  if (!actor.permissions.includes("draw") || !actor.assignedDrawingIds.includes(command.payload.drawingId))
    return reject("denied");
  const assignment = context.assignments.find((a) => a.drawerId === actor.playerId &&
    context.drawingForChain(a.chainId) === command.payload.drawingId);
  if (!assignment) return reject("denied");
  if (context.submittedChains.has(assignment.chainId)) return reject("duplicate");
  const frozen = FrozenDrawingRef.safeParse(context.frozenDrawing(command.payload.drawingId, command.payload.expectedRevision));
  if (!frozen.success || frozen.data.drawingId !== command.payload.drawingId ||
    frozen.data.revision !== command.payload.expectedRevision) return reject("stale");
  return { ok: true as const, kind: "submitDrawing" as const, assignment, frozen: frozen.data };
}
