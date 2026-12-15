import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { defaultGalleryQuery, DrawingId, PlayerId, type GameView } from "@jackbox/types";
import { finalPresentation, galleryPresentation, roundPresentation } from "../src/presentation.ts";
import type { DrawVoteSession } from "../src/session.ts";

test("presentation ranks exact sums, preserves missing drawings and pages the gallery", () => {
  const players = [PlayerId.parse(randomUUID()), PlayerId.parse(randomUUID()), PlayerId.parse(randomUUID())];
  const ids = players.map(() => DrawingId.parse(randomUUID()));
  const refs = ids.map(() => randomUUID() as Extract<GameView["phase"], { phaseKey: "reveal" }>["imageRef"]);
  const first = players[0];
  const second = players[1];
  const third = players[2];
  const a = ids[0];
  const b = ids[1];
  const ra = refs[0];
  const rb = refs[1];
  assert.ok(first && second && third && a && b && ra && rb);
  const round = {
    roundIndex: 0, chooserId: first, prompt: "Cat",
    assignments: [{ authorId: first, drawingId: a }, { authorId: second, drawingId: b },
      { authorId: third, drawingId: DrawingId.parse(randomUUID()) }],
    finals: [{ authorId: first, drawingId: a, presentationId: a, imageRef: ra },
      { authorId: second, drawingId: b, presentationId: b, imageRef: rb }],
    votes: [{ drawingId: a, voterPlayerId: second, rating: 7, confirmedAt: 1 },
      { drawingId: a, voterPlayerId: third, rating: 9, confirmedAt: 1 },
      { drawingId: b, voterPlayerId: first, rating: 8, confirmedAt: 1 }],
    reactions: [],
  };
  const state = { order: players, completedRounds: [round], roundIndex: 0 } as unknown as DrawVoteSession;
  const result = roundPresentation(state);
  assert.deepEqual(result.entries.map((entry) => entry.rank), [1, 1, 3]);
  assert.equal(result.entries.find((entry) => entry.playerId === third)?.score, null);
  assert.deepEqual(finalPresentation(state).entries.map((entry) => entry.points), [8, 8, 0]);
  assert.equal(galleryPresentation(state, 0).entries.length, 2);
  assert.equal(galleryPresentation(state, 0).pageCount, 1);
});

test("gallery filters and sorts the entire archive before paging", () => {
  const author = PlayerId.parse(randomUUID());
  const other = PlayerId.parse(randomUUID());
  const rounds = Array.from({ length: 150 }, (_, i) => {
    const drawingId = DrawingId.parse(randomUUID());
    const authorId = i === 149 ? other : author;
    return { roundIndex: i, chooserId: author, prompt: i === 149 ? "Rare moon" : "Cat",
      assignments: [], finals: [{ authorId, drawingId, presentationId: drawingId, imageRef: randomUUID() }],
      votes: [{ drawingId, voterPlayerId: other, rating: i === 149 ? 10 : 1, confirmedAt: 1 }],
      reactions: i === 149 ? [{ drawingId, voterPlayerId: author, type: "heart", active: true }] : [] };
  });
  const state = { completedRounds: rounds, creatorNames: { [author]: "Zoe", [other]: "Ada" } } as unknown as DrawVoteSession;
  assert.equal(galleryPresentation(state, 0).pageCount, 2);
  const query = { ...defaultGalleryQuery, sort: "creator" as const, direction: "asc" as const,
    filters: { creatorId: other, prompt: "rare moon", reaction: "heart" as const } };
  const filtered = galleryPresentation(state, 0, query);
  assert.equal(filtered.pageCount, 1);
  assert.equal(filtered.entries.length, 1);
  assert.equal(filtered.entries[0]?.authorId, other);
  assert.deepEqual(filtered.creators, [{ playerId: other, name: "Ada" }, { playerId: author, name: "Zoe" }]);
  const sorted = galleryPresentation(state, 0, { ...query, filters: {} });
  assert.equal(sorted.entries[0]?.authorId, other);
  assert.equal(galleryPresentation(state, 0).entries[0]?.authorId, other);
});
