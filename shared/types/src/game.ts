import { z } from "zod";
import {
  ChainId,
  CommandId,
  Locale,
  Nickname,
  Permission,
  PlayerId,
  PlayerSummary,
  Prompt,
  PromptId,
  Rating,
  ReactionType,
  Role,
  RoomCode,
  RoomId,
  SCHEMA_VERSION,
  Score,
  SessionId,
  type ViewerContext,
} from "./platform.ts";
import { DrawingId, id, plainText, Revision, Timestamp } from "./primitives.ts";

const GameKey = z.enum(["draw-and-vote", "drawing-relay"]);
const schemaVersion = z.literal(SCHEMA_VERSION);
const relay = z
  .strictObject({
    mode: z.enum(["shared", "parallel"]),
    describeMs: z.literal([15000, 30000, 60000]),
    lockPrevious: z.boolean(),
    finalVote: z.boolean(),
  })
  .refine((value) => !value.finalVote || value.mode === "parallel");
export const Settings = z
  .strictObject({
    gameKey: GameKey,
    locale: Locale,
    promptLocale: Locale,
    durationMs: z.literal([60000, 120000, 180000, 300000]),
    roundsPolicy: z.union([z.enum(["rotation", "open"]), z.literal([3, 5, 10])]),
    categories: z.array(PromptId).min(1).max(16),
    childFriendly: z.boolean(),
    customPromptEnabled: z.boolean(),
    earlyFinish: z.boolean(),
    spectatorsEnabled: z.boolean(),
    spectatorsCanVote: z.boolean(),
    spectatorLiveEnabled: z.boolean(),
    allowRoleChange: z.boolean(),
    anonymous: z.boolean(),
    reactionTypes: z.array(ReactionType).max(8),
    relaySettings: relay.optional(),
  })
  .refine(
    (s) =>
      (s.gameKey === "drawing-relay") === !!s.relaySettings &&
      (!s.childFriendly || !s.categories.includes("adult")) &&
      (s.spectatorsEnabled || !(s.spectatorsCanVote || s.spectatorLiveEnabled)) &&
      new Set(s.reactionTypes).size === s.reactionTypes.length,
  );
export type Settings = z.infer<typeof Settings>;

export const PhaseKey = z.enum([
  "lobby",
  "promptSelect",
  "draw",
  "voting",
  "reveal",
  "roundResults",
  "finalResults",
  "describe",
  "relayReveal",
  "finalVote",
  "awards",
  "gallery",
]);
export type PhaseKey = z.infer<typeof PhaseKey>;
export const RoomSnapshot = z
  .strictObject({
    schemaVersion,
    roomId: RoomId,
    code: RoomCode,
    hostPlayerId: PlayerId,
    lobbyRevision: Revision,
    serverTimeMs: Timestamp,
    settings: Settings,
    players: z.array(PlayerSummary).min(1).max(64),
    activeSessionSummary: z
      .strictObject({ sessionId: SessionId, phaseKey: PhaseKey, phaseRevision: Revision })
      .nullable(),
  })
  .refine(
    ({ players, hostPlayerId }) =>
      players.filter((p) => p.isHost).length === 1 &&
      players.some((p) => p.isHost && p.playerId === hostPlayerId) &&
      players.filter((p) => p.role === "active").length <= 12 &&
      new Set(players.map((p) => p.playerId)).size === players.length &&
      new Set(players.map((p) => p.nickname.normalize("NFKC").toLowerCase())).size === players.length,
  );
export type RoomSnapshot = z.infer<typeof RoomSnapshot>;

const entry = { schemaVersion, commandId: CommandId };
const base = { ...entry, roomId: RoomId };
const lobby = { ...base, expectedLobbyRevision: Revision };
const session = { ...base, sessionId: SessionId, expectedPhaseRevision: Revision };
const choice = z.discriminatedUnion("source", [
  z.strictObject({ source: z.literal("catalog"), promptId: PromptId }),
  z.strictObject({ source: z.literal("custom"), text: plainText(200) }),
]);
const command = <B extends z.ZodRawShape, K extends string, P extends z.ZodRawShape>(
  envelope: B,
  kind: K,
  fields: P,
) => z.strictObject({ ...envelope, kind: z.literal(kind), payload: z.strictObject(fields) });

export const CommandEnvelope = z.discriminatedUnion("kind", [
  command(entry, "createRoom", { nickname: Nickname, settings: Settings }),
  command(entry, "join", { code: RoomCode, nickname: Nickname }),
  command(base, "leave", {}),
  command(lobby, "setReady", { ready: z.boolean() }),
  command(lobby, "confirmStart", {}),
  command(lobby, "setSettings", { settings: Settings }),
  command(lobby, "changeGame", { gameKey: GameKey }),
  command(lobby, "kick", { targetPlayerId: PlayerId }),
  command(lobby, "setRole", { targetPlayerId: PlayerId, role: Role }),
  command(lobby, "transferHost", { targetPlayerId: PlayerId }),
  command(lobby, "lockRoom", { locked: z.boolean() }),
  command(session, "selectPrompt", { choice }),
  command(session, "describe", { chainId: ChainId, instruction: plainText(200) }),
  command(session, "submitDrawing", { drawingId: DrawingId, expectedRevision: Revision }),
  command(session, "vote", { drawingId: DrawingId, rating: Rating }),
  command(session, "toggleReaction", { drawingId: DrawingId, type: ReactionType }),
  command(session, "advance", {}),
  command(session, "pause", {}),
  command(session, "resume", {}),
  command(session, "rematch", {}),
]);
export type CommandEnvelope = z.infer<typeof CommandEnvelope>;
export const MAX_COMMAND_BYTES = 16 * 1024;
export function parseCommand(bytes: Uint8Array): CommandEnvelope {
  if (bytes.byteLength > MAX_COMMAND_BYTES) throw new RangeError("commandTooLarge");
  return CommandEnvelope.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
}
export const ErrorCode = z.enum([
  "denied",
  "invalid",
  "conflict",
  "expired",
  "paused",
  "duplicateVote",
  "notReady",
  "roomLocked",
]);
export type ErrorCode = z.infer<typeof ErrorCode>;
const receipt = { schemaVersion, commandId: CommandId, latestRevision: Revision };
export const CommandResult = z.discriminatedUnion("ok", [
  z.strictObject({ ...receipt, ok: z.literal(true) }),
  z.strictObject({ ...receipt, ok: z.literal(false), errorCode: ErrorCode }),
]);
export type CommandResult = z.infer<typeof CommandResult>;

const selection = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("waiting"), chooserId: PlayerId }),
  z
    .strictObject({ kind: z.literal("choosing"), options: z.tuple([Prompt, Prompt, Prompt]) })
    .refine((v) => new Set(v.options.map((p) => p.id)).size === 3),
]);
const image = { drawingId: DrawingId, imageRef: id<"PresentationRef">(), prompt: plainText(200) };
const phase = z.discriminatedUnion("phaseKey", [
  z.strictObject({ phaseKey: z.literal("promptSelect"), selection }),
  z.strictObject({
    phaseKey: z.literal("describe"),
    assignment: z
      .strictObject({
        chainId: ChainId,
        previousImageRef: id<"PresentationRef">().nullable(),
      })
      .nullable(),
  }),
  z.strictObject({ phaseKey: z.literal("draw"), drawingId: DrawingId.nullable(), prompt: plainText(200) }),
  z.strictObject({ phaseKey: z.literal("voting"), ...image, canVote: z.boolean() }),
  z.strictObject({ phaseKey: z.literal("reveal"), ...image, authorId: PlayerId, score: Score }),
  z.strictObject({
    phaseKey: z.literal([
      "lobby",
      "roundResults",
      "finalResults",
      "relayReveal",
      "finalVote",
      "awards",
      "gallery",
    ]),
  }),
]);
export const PhaseClock = z.discriminatedUnion("paused", [
  z.strictObject({ paused: z.literal(false), deadlineMs: Timestamp.nullable() }),
  z.strictObject({ paused: z.literal(true), pausedRemainingMs: Revision.nullable() }),
]);
export type PhaseClock = z.infer<typeof PhaseClock>;
export const GameView = z
  .strictObject({
    schemaVersion,
    roomId: RoomId,
    sessionId: SessionId,
    gameKey: GameKey,
    phaseRevision: Revision,
    serverTimeMs: Timestamp,
    clock: PhaseClock,
    ownPermissions: z.array(Permission).max(7),
    phase,
  })
  .refine(({ gameKey, phase: { phaseKey } }) => {
    if (["describe", "relayReveal", "finalVote"].includes(phaseKey)) return gameKey === "drawing-relay";
    if (["promptSelect", "voting", "reveal", "roundResults", "finalResults"].includes(phaseKey))
      return gameKey === "draw-and-vote";
    return true;
  });
export type GameView = z.infer<typeof GameView>;
const event = {
  schemaVersion,
  eventId: id<"EventId">(),
  roomId: RoomId,
  revision: Revision,
  serverTimeMs: Timestamp,
};
export const GameEvent = z
  .discriminatedUnion("kind", [
    z.strictObject({ ...event, kind: z.literal("roomChanged"), payload: RoomSnapshot }),
    z.strictObject({ ...event, kind: z.literal("viewChanged"), sessionId: SessionId, payload: GameView }),
  ])
  .refine(
    (e) =>
      e.roomId === e.payload.roomId &&
      e.serverTimeMs === e.payload.serverTimeMs &&
      (e.kind === "roomChanged"
        ? e.revision === e.payload.lobbyRevision
        : e.sessionId === e.payload.sessionId),
  );
export type GameEvent = z.infer<typeof GameEvent>;

export interface RoomGateway {
  enter(
    command: Extract<CommandEnvelope, { kind: "join" | "createRoom" }>,
  ): Promise<
    { ok: true; room: RoomSnapshot; playerId: z.infer<typeof PlayerId> } | { ok: false; code: ErrorCode }
  >;
  send(command: Exclude<CommandEnvelope, { kind: "join" | "createRoom" }>): Promise<CommandResult>;
  resume(roomId: z.infer<typeof RoomId>): Promise<{ room: RoomSnapshot; view: GameView | null }>;
  subscribe(roomId: z.infer<typeof RoomId>, listener: (event: GameEvent) => void): () => void;
}

export interface Clock {
  nowMs(): number;
}
export interface GamePlugin<State, AuthorizedCommand> {
  initialState(config: Settings, participants: readonly PlayerSummary[], seed: string): State;
  validateCommand(
    state: Readonly<State>,
    actor: ViewerContext,
    command: CommandEnvelope,
    clock: Clock,
  ): { ok: true; command: AuthorizedCommand } | { ok: false; code: ErrorCode };
  reduce(state: Readonly<State>, command: AuthorizedCommand): State;
  handleDeadline(state: Readonly<State>, expectedPhaseRevision: number, clock: Clock): State;
  projectView(state: Readonly<State>, viewer: ViewerContext): GameView;
}
