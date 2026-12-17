import {
  Rating, Reaction, ReactionType, Vote, type DrawingId, type PlayerId,
  type Settings, type ViewerContext,
} from "@jackbox/types";

// All context fields come from the authoritative session and current membership.
export type BallotContext = {
  actor: ViewerContext;
  phase: "voting" | "reveal" | "other";
  phaseRevision: number;
  paused: boolean;
  eligible: boolean;
  drawing: { id: DrawingId; authorId: PlayerId };
  settings: Pick<Settings, "spectatorsEnabled" | "spectatorsCanVote" | "reactionTypes">;
};
type Rejection = "forbidden" | "wrongPhase" | "self" | "invalid" | "alreadyVoted";
type Result<T> = { ok: true; value: T } | { ok: false; code: Rejection };
const reject = (code: Rejection): Result<never> => ({ ok: false, code });

function check(context: BallotContext, permission: "vote" | "react"): Rejection | null {
  const { actor, drawing, settings } = context;
  if (!context.eligible || !actor.permissions.includes(permission) ||
    (actor.role === "spectator" && (!settings.spectatorsEnabled || (permission === "vote" && !settings.spectatorsCanVote))))
    return "forbidden";
  if (context.paused || actor.phaseRevision !== context.phaseRevision ||
    (permission === "vote" ? context.phase !== "voting" : context.phase !== "voting" && context.phase !== "reveal")) return "wrongPhase";
  if (drawing.authorId === actor.playerId) return "self";
  return null;
}

// The caller commits the result atomically with the existing ballot lookup.
export function confirmVote(context: BallotContext, rating: unknown, existing: readonly Vote[], serverTime: number): Result<Vote> {
  const error = check(context, "vote");
  if (error) return reject(error);
  const parsed = Rating.safeParse(rating);
  if (!parsed.success) return reject("invalid");
  const { actor, drawing } = context;
  if (existing.some((vote) => vote.drawingId === drawing.id && vote.voterPlayerId === actor.playerId))
    return reject("alreadyVoted");
  const vote = Vote.safeParse({ drawingId: drawing.id, voterPlayerId: actor.playerId, rating: parsed.data, confirmedAt: serverTime });
  return vote.success ? { ok: true, value: vote.data } : reject("invalid");
}

export function toggleReaction(context: BallotContext, type: unknown, existing: readonly Reaction[]): Result<Reaction> {
  const error = check(context, "react");
  if (error) return reject(error);
  const parsed = ReactionType.safeParse(type);
  if (!parsed.success || !context.settings.reactionTypes.includes(parsed.data)) return reject("invalid");
  const { actor, drawing } = context;
  const previous = existing.find((reaction) => reaction.drawingId === drawing.id &&
    reaction.voterPlayerId === actor.playerId && reaction.type === parsed.data);
  const reaction = Reaction.safeParse({
    drawingId: drawing.id, voterPlayerId: actor.playerId, type: parsed.data, active: !previous?.active,
  });
  return reaction.success ? { ok: true, value: reaction.data } : reject("invalid");
}
