import { Award, type DrawingId, type Reaction, type Score, type Scoring, type Vote } from "@jackbox/types";
import { ReactionType, Score as ScoreSchema, Vote as VoteSchema, Reaction as ReactionSchema } from "@jackbox/types";

function checkedVotes(votes: readonly Vote[]) {
  const seen = new Set<string>();
  return votes.map((raw) => {
    const vote = VoteSchema.parse(raw);
    const key = `${vote.drawingId}:${vote.voterPlayerId}`;
    if (seen.has(key)) throw Error("duplicateVote");
    seen.add(key);
    return vote;
  });
}

function totals(votes: readonly Vote[]) {
  const scores = new Map<DrawingId, Score>();
  for (const vote of votes) {
    const score = scores.get(vote.drawingId) ?? { sum: 0, count: 0 };
    score.sum += vote.rating;
    score.count++;
    scores.set(vote.drawingId, score);
  }
  return scores;
}

export const localScoring: Scoring = {
  score(drawingId, votes) {
    return ScoreSchema.parse(totals(checkedVotes(votes)).get(drawingId) ?? { sum: 0, count: 0 });
  },
  awards(votes, reactions) {
    const scores = totals(checkedVotes(votes));
    const counts = new Map<Reaction["type"], Map<DrawingId, number>>();
    const seen = new Set<string>();
    for (const raw of reactions) {
      const reaction = ReactionSchema.parse(raw);
      const key = `${reaction.drawingId}:${reaction.voterPlayerId}:${reaction.type}`;
      if (seen.has(key)) throw Error("duplicateReaction");
      seen.add(key);
      if (!reaction.active) continue;
      const category = counts.get(reaction.type) ?? new Map<DrawingId, number>();
      category.set(reaction.drawingId, (category.get(reaction.drawingId) ?? 0) + 1);
      counts.set(reaction.type, category);
    }
    const awards: Award[] = [];
    let best: Score | undefined;
    let winners: DrawingId[] = [];
    for (const [id, score] of scores) {
      const comparison = best ? BigInt(score.sum) * BigInt(best.count) - BigInt(best.sum) * BigInt(score.count) : 1n;
      if (comparison > 0n) { best = score; winners = [id]; }
      else if (comparison === 0n) winners.push(id);
    }
    if (best) awards.push(Award.parse({
      scope: "image", awardType: "image-masterpiece", subjectIds: winners.toSorted(),
      value: best.sum / best.count,
    }));
    for (const type of ReactionType.options) {
      const category = counts.get(type);
      if (!category) continue;
      const max = Math.max(...category.values());
      const ids = [...category].filter(([, count]) => count === max).map(([id]) => id).toSorted();
      awards.push(Award.parse({ scope: "image", awardType: `image-${type}`, subjectIds: ids, value: max, voteCount: max }));
    }
    return awards;
  },
};
