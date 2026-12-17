import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  Award,
  CommandEnvelope,
  CommandResult,
  GameEvent,
  GameView,
  MAX_COMMAND_BYTES,
  parseCommand,
  PhaseClock,
  PlayerSummary,
  Prompt,
  PublicProfile,
  RoomSnapshot,
  Score,
  Settings,
  Subject,
  Vote,
} from "../src/index.ts";
import { roomFixture } from "../src/testing.ts";

const playerId = randomUUID();
const member = {
  playerId,
  nickname: "Robin",
  role: "active",
  connected: true,
  isHost: true,
  ready: true,
  startConfirmed: true,
};
const room = { schemaVersion: 1, roomId: randomUUID() };
const session = { ...room, sessionId: randomUUID() };
const { settings } = roomFixture();
const snapshot = {
  ...room,
  hostPlayerId: playerId,
  code: "ABC238",
  lobbyRevision: 3,
  serverTimeMs: 100,
  settings,
  players: [member],
  activeSessionSummary: null,
};
const command = { ...session, commandId: randomUUID(), expectedPhaseRevision: 1 };
const drawingId = randomUUID();
const phase = { phaseKey: "voting", drawingId, imageRef: randomUUID(), prompt: "Moon", canVote: true };
const view = {
  ...session,
  serverTimeMs: 100,
  phaseRevision: 1,
  gameKey: "draw-and-vote",
  clock: { paused: false, deadlineMs: null },
  ownPermissions: ["vote"],
  phase,
};

test("R01 join needs only code and nickname, not internal room or participant IDs", () => {
  const join = {
    schemaVersion: 1,
    commandId: randomUUID(),
    kind: "join",
    payload: { code: "ABC238", nickname: "Robin" },
  };
  assert.deepEqual(parseCommand(new TextEncoder().encode(JSON.stringify(join))), join);
  assert.throws(() => parseCommand(new Uint8Array(MAX_COMMAND_BYTES + 1)), /commandTooLarge/);
  assert.equal(CommandEnvelope.safeParse({ ...join, roomId: room.roomId }).success, false);
  assert.equal(
    CommandEnvelope.safeParse({ ...join, payload: { ...join.payload, code: "abc" } }).success,
    false,
  );
});

test("R02/R03 room contract enforces one host, distinct names and separate confirmations", () => {
  assert.deepEqual(RoomSnapshot.parse(snapshot), snapshot);
  const extra = { ...member, playerId: randomUUID(), nickname: "Sam", isHost: false };
  for (const other of [
    { ...extra, nickname: " ROBIN " },
    { ...extra, isHost: true },
    { ...extra, playerId },
  ]) {
    assert.equal(RoomSnapshot.safeParse({ ...snapshot, players: [member, other] }).success, false);
  }
  assert.equal(PlayerSummary.safeParse({ ...member, role: "spectator" }).success, false);
  assert.equal(PlayerSummary.safeParse({ ...member, ready: false }).success, false);
  const start = { ...room, commandId: randomUUID(), kind: "confirmStart", payload: {} };
  assert.equal(CommandEnvelope.safeParse(start).success, false);
  assert.ok(CommandEnvelope.safeParse({ ...start, expectedLobbyRevision: 3 }).success);
});

test("R04/G05 command accepts only intent and rejects caller-supplied authority and ratings", () => {
  const vote = { ...command, kind: "vote", payload: { drawingId, rating: 7 } };
  assert.deepEqual(CommandEnvelope.parse(vote), vote);
  for (const patch of [
    { schemaVersion: 2 },
    { playerId },
    { isHost: true },
    { score: 11 },
    { kind: "setState" },
    { serverTimeMs: 10 },
    { expectedPhaseRevision: undefined },
    { sessionId: undefined },
    ...[0, 11, 5.5, "10"].map((rating) => ({ payload: { drawingId, rating } })),
    { payload: { ...vote.payload, voterPlayerId: playerId } },
  ])
    assert.equal(CommandEnvelope.safeParse({ ...vote, ...patch }).success, false);
  const result = { commandId: command.commandId, schemaVersion: 1, latestRevision: 3, ok: false };
  assert.ok(CommandResult.safeParse({ ...result, errorCode: "denied" }).success);
  assert.equal(CommandResult.safeParse(result).success, false);
});

test("open session finish is an empty revision-bound command", () => {
  const finish = { ...command, kind: "finishSession", payload: {} };
  assert.deepEqual(CommandEnvelope.parse(finish), finish);
  assert.equal(CommandEnvelope.safeParse({ ...finish, expectedPhaseRevision: undefined }).success, false);
  assert.equal(CommandEnvelope.safeParse({ ...finish, payload: { score: 10 } }).success, false);
});

test("presentation views validate results and reject incomplete image references", () => {
  const entry = { playerId, drawingId, imageRef: randomUUID(), score: { sum: 16, count: 2 }, points: 8, rank: 1 };
  const round = { ...view, phase: { phaseKey: "roundResults", presentation: { round: 1, entries: [entry] } } };
  assert.ok(GameView.safeParse(round).success);
  assert.equal(GameView.safeParse({ ...round, phase: { ...round.phase, presentation: {
    round: 1, entries: [{ ...entry, imageRef: null }],
  } } }).success, false);
  const relay = { ...view, gameKey: "drawing-relay", phase: { phaseKey: "relayReveal", presentation: { steps: [{
    chainId: randomUUID(), step: 0, describerId: playerId, drawerId: randomUUID(),
    instruction: "A cat", before: null, after: randomUUID(),
  }] } } };
  assert.ok(GameView.safeParse(relay).success);
  assert.equal(GameView.safeParse({ ...relay, gameKey: "draw-and-vote" }).success, false);
});

test("blind relay settings and private phase progress coexist with existing modes", () => {
  const relaySettings = { mode: "blind", describeMs: 30000, lockPrevious: true, finalVote: true };
  assert.ok(Settings.safeParse({ ...settings, gameKey: "drawing-relay", relaySettings }).success);
  assert.equal(Settings.safeParse({ ...settings, gameKey: "drawing-relay", relaySettings: { ...relaySettings, mode: "shared" } }).success, false);
  const blindRelay = { round: 2, total: 4, submittedCount: 3, playerCount: 4, ownSubmitted: true };
  const relayView = { ...view, gameKey: "drawing-relay", phase: { phaseKey: "draw", drawingId: null, prompt: "Continue drawing", blindRelay } };
  assert.ok(GameView.safeParse(relayView).success);
  assert.equal(GameView.safeParse({ ...relayView, gameKey: "draw-and-vote" }).success, false);
  for (const patch of [{ round: 5 }, { submittedCount: 5 }, { playerCount: 13 }, { originalPrompt: "Secret" }])
    assert.equal(GameView.safeParse({ ...relayView, phase: { ...relayView.phase, blindRelay: { ...blindRelay, ...patch } } }).success, false);
  const selection = { kind: "waiting", chooserId: playerId };
  const promptView = { ...relayView, phase: { phaseKey: "promptSelect", selection, blindRelay: { ...blindRelay, round: 1 } } };
  assert.ok(GameView.safeParse(promptView).success);
  assert.equal(GameView.safeParse({ ...promptView, gameKey: "draw-and-vote" }).success, false);
  assert.ok(CommandEnvelope.safeParse({ ...command, kind: "setRelayPlayback", payload: { index: 0, playing: true } }).success);
  assert.equal(CommandEnvelope.safeParse({ ...command, kind: "setRelayPlayback", payload: { index: -1, playing: true } }).success, false);
});

test("A04 public profiles and room summaries exclude private identity and credentials", () => {
  assert.ok(Subject.safeParse({ kind: "guest", guestId: randomUUID() }).success);
  assert.ok(Subject.safeParse({ kind: "account", accountId: randomUUID() }).success);
  for (const key of ["email", "accountId", "password", "token"]) {
    assert.equal(PublicProfile.safeParse({ nickname: "Robin", [key]: "x" }).success, false);
    assert.equal(PlayerSummary.safeParse({ ...member, [key]: "x" }).success, false);
  }
});

test("G02/L01 both prompt languages are required, only chooser receives three distinct options", () => {
  const raw: unknown[] = JSON.parse(
    readFileSync(new URL("../../../docs/prompts-seed.example.json", import.meta.url), "utf8"),
  );
  const prompts = raw.map((item) => Prompt.parse(item));
  assert.equal(new Set(prompts.map((p) => p.id)).size, prompts.length);
  assert.equal(Prompt.safeParse({ ...prompts[0], en: "" }).success, false);
  const selection = { kind: "choosing", options: prompts.slice(0, 3) };
  const select = (value: unknown) =>
    GameView.safeParse({ ...view, phase: { phaseKey: "promptSelect", selection: value } }).success;
  assert.ok(select(selection));
  assert.ok(select({ kind: "waiting", chooserId: playerId }));
  assert.equal(select({ ...selection, kind: "waiting", chooserId: playerId }), false);
  assert.equal(select({ ...selection, options: Array(3).fill(prompts[0]) }), false);
  assert.equal(Settings.safeParse({ ...settings, categories: ["adult"] }).success, false);
  for (const text of ["", " ", "x".repeat(201), "<img>", "a\u0000b"]) {
    assert.equal(
      CommandEnvelope.safeParse({
        ...command,
        kind: "selectPrompt",
        payload: { choice: { source: "custom", text } },
      }).success,
      false,
    );
  }
});

test("G04/G05 events cannot carry author in voting, mixed rooms or two clocks", () => {
  const event = {
    ...session,
    eventId: randomUUID(),
    revision: 3,
    kind: "viewChanged",
    serverTimeMs: 100,
    payload: view,
  };
  assert.deepEqual(GameEvent.parse(event), event);
  assert.equal(GameEvent.safeParse({ ...event, roomId: randomUUID() }).success, false);
  assert.equal(GameEvent.safeParse({ ...event, sessionId: randomUUID() }).success, false);
  assert.equal(GameView.safeParse({ ...view, phase: { ...phase, authorId: playerId } }).success, false);
  assert.ok(PhaseClock.safeParse({ paused: true, pausedRemainingMs: 10 }).success);
  assert.equal(PhaseClock.safeParse({ paused: true, pausedRemainingMs: 10, deadlineMs: 110 }).success, false);
});

test("G08/G09 retain numerator and count including unrated and tied results", () => {
  assert.ok(Vote.safeParse({ drawingId, voterPlayerId: playerId, rating: 10, confirmedAt: 300 }).success);
  assert.ok(Score.safeParse({ sum: 0, count: 0 }).success);
  assert.ok(Score.safeParse({ sum: 28, count: 3 }).success);
  assert.equal(Score.safeParse({ sum: 1, count: 0 }).success, false);
  const award = { awardType: "art", scope: "image", subjectIds: [drawingId, randomUUID()], value: 3 };
  assert.deepEqual(Award.parse(award), award);
  assert.equal(Award.safeParse({ ...award, subjectIds: [drawingId, drawingId] }).success, false);
});

test("T01/T02 proposed relay ring covers every seat with no self assignment", () => {
  for (const n of [2, 3, 5, 12]) {
    const seats = Array.from({ length: n }, (_, index) => index);
    for (const mode of ["shared", "parallel"]) {
      const relaySettings = { mode, describeMs: 30000, lockPrevious: true, finalVote: false };
      assert.ok(Settings.safeParse({ ...settings, gameKey: "drawing-relay", relaySettings }).success);
      const chains = mode === "shared" ? [0] : seats;
      const assignments = chains.map((j) =>
        seats.map((s) => {
          const describe = (j + s) % n;
          const draw = (describe + 1) % n;
          assert.notEqual(describe, draw);
          return { describe, draw };
        }),
      );
      for (const task of ["describe", "draw"] as const) {
        for (const chain of assignments) assert.equal(new Set(chain.map((step) => step[task])).size, n);
        for (const s of seats)
          assert.equal(new Set(assignments.map((chain) => chain[s]?.[task])).size, chains.length);
      }
    }
  }
});
