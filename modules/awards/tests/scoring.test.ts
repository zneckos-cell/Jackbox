import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingId, PlayerId, type Reaction, type Vote } from "@jackbox/types";
import { localScoring, scoreRound } from "../src/index.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const a = DrawingId.parse(id(1));
const b = DrawingId.parse(id(2));
const p = (n: number) => PlayerId.parse(id(n + 10));
const vote = (drawingId: DrawingId, voter: number, rating: number): Vote =>
  ({ drawingId, voterPlayerId: p(voter), rating, confirmedAt: 100 });
const reaction = (drawingId: DrawingId, voter: number, type: Reaction["type"], active = true): Reaction =>
  ({ drawingId, voterPlayerId: p(voter), type, active });

test("missing and unrated submissions contribute zero without fabricated votes", () => {
  const scores = scoreRound([
    { authorId: p(1), presentationId: a }, { authorId: p(2), presentationId: b },
    { authorId: p(3), presentationId: null },
  ], [vote(a, 2, 8), vote(a, 3, 9)]);
  assert.deepEqual(scores.map((entry) => [entry.points, entry.score.count]), [[8.5, 2], [0, 0], [0, 0]]);
});

test("scores retain exact sums and unrated drawings remain unscored", () => {
  const votes = [vote(a, 1, 8), vote(a, 2, 9), vote(b, 1, 5)];
  assert.deepEqual(localScoring.score(a, votes), { sum: 17, count: 2 });
  assert.deepEqual(localScoring.score(b, []), { sum: 0, count: 0 });
  assert.throws(() => localScoring.score(a, [...votes, vote(a, 1, 8)]), /duplicateVote/);
  assert.throws(() => localScoring.score(a, [vote(a, 1, 11)]));
});

test("image awards preserve exact ties and count distinct active reactions", () => {
  const votes = [vote(a, 1, 8), vote(a, 2, 10), vote(b, 1, 9)];
  const reactions = [reaction(a, 1, "heart"), reaction(b, 1, "heart"), reaction(b, 2, "laugh"),
    reaction(a, 2, "laugh", false)];
  const awards = localScoring.awards(votes, reactions);
  assert.deepEqual(awards.map((award) => [award.awardType, award.subjectIds, award.value]), [
    ["image-masterpiece", [a, b], 9],
    ["image-heart", [a, b], 1],
    ["image-laugh", [b], 1],
  ]);
  assert.deepEqual(localScoring.awards([], []), []);
  assert.throws(() => localScoring.awards(votes, [...reactions, reaction(a, 1, "heart")]), /duplicateReaction/);
});

test("large tied categories are split into bounded award entries", () => {
  const drawings = Array.from({ length: 145 }, (_, n) => DrawingId.parse(id(n + 100)));
  const awards = localScoring.awards(drawings.map((drawing) => vote(drawing, 1, 8)), []);
  assert.deepEqual(awards.map((award) => award.subjectIds.length), [144, 1]);
});
