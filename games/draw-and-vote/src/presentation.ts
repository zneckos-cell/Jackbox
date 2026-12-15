import { localScoring } from "@jackbox/awards";
import { Award, defaultGalleryQuery, galleryCreators, queryGallery, type GalleryQuery, type PlayerId, type Reaction, type Score } from "@jackbox/types";
import type { DrawVoteSession } from "./session.ts";

type Fraction = { n: bigint; d: bigint };
const fraction = (score: Score): Fraction => score.count
  ? { n: BigInt(score.sum), d: BigInt(score.count) } : { n: 0n, d: 1n };
const compare = (a: Fraction, b: Fraction) => a.n * b.d - b.n * a.d;
function gcd(a: bigint, b: bigint): bigint { return b ? gcd(b, a % b) : a; }
function add(a: Fraction, b: Fraction): Fraction {
  const n = a.n * b.d + b.n * a.d;
  const d = a.d * b.d;
  const divisor = gcd(n, d);
  return { n: n / divisor, d: d / divisor };
}
function ranked<T extends { playerId: PlayerId; exact: Fraction }>(entries: T[]) {
  const sorted = entries.toSorted((a, b) => {
    const difference = compare(b.exact, a.exact);
    return difference > 0n ? 1 : difference < 0n ? -1 : a.playerId.localeCompare(b.playerId);
  });
  let rank = 0;
  return sorted.map((entry, index) => {
    const previous = sorted[index - 1];
    if (!previous || compare(entry.exact, previous.exact) !== 0n) rank = index + 1;
    return { ...entry, rank, points: Number(entry.exact.n) / Number(entry.exact.d) };
  });
}
function scoreFor(id: string | null, votes: DrawVoteSession["votes"]): Score {
  const selected = id === null ? [] : votes.filter((vote) => vote.drawingId === id);
  return { sum: selected.reduce((sum, vote) => sum + vote.rating, 0), count: selected.length };
}
export function roundPresentation(state: DrawVoteSession) {
  const round = state.completedRounds.at(-1);
  if (!round) return { round: state.roundIndex + 1, entries: [] };
  const entries = round.assignments.map(({ authorId }) => {
    const final = round.finals.find((item) => item.authorId === authorId);
    const score = scoreFor(final?.presentationId ?? null, round.votes);
    return { playerId: authorId, drawingId: final?.presentationId ?? null,
      imageRef: final?.imageRef ?? null, score: final ? score : null, exact: fraction(score) };
  });
  return { round: round.roundIndex + 1, entries: ranked(entries).map(({ exact: _exact, ...entry }) => entry) };
}
export function finalPresentation(state: DrawVoteSession) {
  const entries = state.order.map((playerId) => {
    let exact: Fraction = { n: 0n, d: 1n };
    for (const round of state.completedRounds) {
      const final = round.finals.find((item) => item.authorId === playerId);
      exact = add(exact, fraction(scoreFor(final?.presentationId ?? null, round.votes)));
    }
    return { playerId, exact };
  });
  return { entries: ranked(entries).map(({ exact: _exact, ...entry }) => entry) };
}
export function awardPresentation(state: DrawVoteSession) {
  const votes = state.completedRounds.flatMap((round) => round.votes);
  const reactions = state.completedRounds.flatMap((round) => round.reactions);
  const awards = [...localScoring.awards(votes, reactions)];
  const authors = new Map(state.completedRounds.flatMap((round) =>
    round.finals.map((final) => [final.presentationId, final.authorId] as const)));
  const categories = ["art", "laugh", "heart", "disaster", "creative"] as const;
  for (const type of categories) {
    const counts = new Map<PlayerId, number>();
    for (const reaction of reactions) {
      const author = authors.get(reaction.drawingId);
      if (author && reaction.active && reaction.type === type) counts.set(author, (counts.get(author) ?? 0) + 1);
    }
    const max = Math.max(0, ...counts.values());
    if (max) awards.push(Award.parse({ scope: "player", awardType: `player-${type}`,
      subjectIds: [...counts].filter(([, count]) => count === max).map(([id]) => id).toSorted(), value: max, voteCount: max }));
  }
  const breadth = new Map<PlayerId, Set<string>>();
  for (const reaction of reactions) {
    const author = authors.get(reaction.drawingId);
    if (!author || !reaction.active) continue;
    const types = breadth.get(author) ?? new Set<string>();
    types.add(reaction.type);
    breadth.set(author, types);
  }
  const best = Math.max(0, ...[...breadth.values()].map((types) => types.size));
  if (best) awards.push(Award.parse({ scope: "player", awardType: "player-allround",
    subjectIds: [...breadth].filter(([, types]) => types.size === best).map(([id]) => id).toSorted(), value: best }));
  return awards;
}
export function galleryPresentation(state: DrawVoteSession, page: number, query: GalleryQuery = state.galleryQuery ?? defaultGalleryQuery) {
  const entries = state.completedRounds.flatMap((round) => round.finals.map((final) => ({
    drawingId: final.presentationId, imageRef: final.imageRef, prompt: round.prompt, authorId: final.authorId,
    score: scoreFor(final.presentationId, round.votes),
    reactions: Object.entries(round.reactions.filter((r) => r.active && r.drawingId === final.presentationId)
      .reduce<Partial<Record<Reaction["type"], number>>>((counts, r) => { counts[r.type] = (counts[r.type] ?? 0) + 1; return counts; }, {}))
      .map(([type, count]) => ({ type: type as Reaction["type"], count: count ?? 0 })),
  })));
  const sorted = queryGallery(entries, { ...query, page }, state.creatorNames);
  const pageCount = Math.max(1, Math.ceil(sorted.length / 144));
  return { page, pageCount, query: { ...query, page }, creators: galleryCreators(entries, state.creatorNames),
    entries: sorted.slice(page * 144, (page + 1) * 144) };
}
