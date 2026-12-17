import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingId, PlayerId, ViewerContext, type Reaction } from "@jackbox/types";
import { confirmVote, toggleReaction, type BallotContext } from "../src/ballots.ts";

function fixture(): BallotContext {
  const actor = ViewerContext.parse({
    subject: { kind: "guest", guestId: crypto.randomUUID() },
    playerId: crypto.randomUUID(), roomId: crypto.randomUUID(), sessionId: crypto.randomUUID(),
    role: "active", permissions: ["vote", "react"], assignedDrawingIds: [], phaseRevision: 4,
  });
  return {
    actor, phase: "voting", phaseRevision: 4, paused: false, eligible: true,
    drawing: { id: DrawingId.parse(crypto.randomUUID()), authorId: PlayerId.parse(crypto.randomUUID()) },
    settings: { spectatorsEnabled: true, spectatorsCanVote: true, reactionTypes: ["heart", "art"] },
  };
}

test("votes validate phase, permission, ownership, range and uniqueness", () => {
  const context = fixture();
  const vote = confirmVote(context, 8, [], 123);
  assert.ok(vote.ok);
  assert.equal(vote.value.voterPlayerId, context.actor.playerId);
  assert.deepEqual(confirmVote(context, 9, [vote.value], 124), { ok: false, code: "alreadyVoted" });
  for (const rating of [0, 11, 1.5, "8", null])
    assert.deepEqual(confirmVote(context, rating, [], 0), { ok: false, code: "invalid" });
  assert.deepEqual(confirmVote(context, 8, [], -1), { ok: false, code: "invalid" });
  assert.deepEqual(confirmVote({ ...context, paused: true }, 8, [], 0), { ok: false, code: "wrongPhase" });
  assert.deepEqual(confirmVote({ ...context, phaseRevision: 5 }, 8, [], 0), { ok: false, code: "wrongPhase" });
  assert.deepEqual(confirmVote({ ...context, eligible: false }, 8, [], 0), { ok: false, code: "forbidden" });
  assert.deepEqual(confirmVote({ ...context, drawing: { ...context.drawing, authorId: context.actor.playerId } }, 8, [], 0),
    { ok: false, code: "self" });
});

test("spectator voting is optional and requires permission", () => {
  const context = fixture();
  context.actor.role = "spectator";
  assert.ok(confirmVote(context, 1, [], 0).ok);
  context.settings.spectatorsCanVote = false;
  assert.deepEqual(confirmVote(context, 1, [], 0), { ok: false, code: "forbidden" });
  context.settings.spectatorsCanVote = true;
  context.actor.permissions = [];
  assert.deepEqual(confirmVote(context, 1, [], 0), { ok: false, code: "forbidden" });
});

test("reactions toggle during voting or legacy reveal and reject self or disabled types", () => {
  const context = { ...fixture(), phase: "reveal" as const };
  const existing: Reaction[] = [];
  const heart = toggleReaction(context, "heart", existing);
  assert.ok(heart.ok && heart.value.active);
  existing.push(heart.value);
  const art = toggleReaction(context, "art", existing);
  assert.ok(art.ok && art.value.active);
  existing.push(art.value);
  const off = toggleReaction(context, "heart", existing);
  assert.ok(off.ok && !off.value.active);
  existing[0] = off.value;
  const on = toggleReaction(context, "heart", existing);
  assert.ok(on.ok && on.value.active);
  assert.deepEqual(toggleReaction(context, "laugh", existing), { ok: false, code: "invalid" });
  assert.ok(toggleReaction({ ...context, phase: "voting" }, "heart", existing).ok);
  assert.deepEqual(toggleReaction({ ...context, phase: "other" }, "heart", existing), { ok: false, code: "wrongPhase" });
  assert.deepEqual(toggleReaction({ ...context, drawing: { ...context.drawing, authorId: context.actor.playerId } }, "heart", existing),
    { ok: false, code: "self" });
});
