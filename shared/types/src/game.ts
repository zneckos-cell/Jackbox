import { z } from "zod";
import {
  Award,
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
    mode: z.enum(["shared", "parallel", "blind"]),
    describeMs: z.literal([15000, 30000, 60000]),
    lockPrevious: z.boolean(),
    finalVote: z.boolean(),
  })
  .refine((value) => !value.finalVote || value.mode !== "shared");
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

export const GalleryQuery = z.strictObject({
  sort: z.enum(["rating", "reactions", "creator", "prompt"]), direction: z.enum(["asc", "desc"]),
  filters: z.strictObject({ creatorId: PlayerId.optional(), prompt: plainText(200).optional(), reaction: ReactionType.optional() }),
  page: z.int().nonnegative(),
});
export type GalleryQuery = z.infer<typeof GalleryQuery>;
export const defaultGalleryQuery: GalleryQuery = { sort: "rating", direction: "desc", filters: {}, page: 0 };

export function galleryCreators(entries: readonly { authorId: z.infer<typeof PlayerId> }[], names: Readonly<Record<string, string>> = {}) {
  return [...new Set(entries.map((entry) => entry.authorId))].map((playerId) => ({
    playerId, name: names[playerId] ?? playerId.slice(0, 8),
  })).toSorted((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : a.playerId.localeCompare(b.playerId));
}

// The same deterministic ordering is used before pagination in every game.
export function queryGallery<T extends {
  drawingId: DrawingId; authorId: z.infer<typeof PlayerId>; prompt: string;
  score: { sum: number; count: number } | null;
  reactions: readonly { type: z.infer<typeof ReactionType>; count: number }[];
}>(entries: readonly T[], raw: GalleryQuery, names: Readonly<Record<string, string>> = {}) {
  const query = GalleryQuery.parse(raw);
  const normalize = (text: string) => text.normalize("NFC").toLowerCase();
  const compareText = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  const filtered = entries.filter((entry) =>
    (!query.filters.creatorId || entry.authorId === query.filters.creatorId) &&
    (!query.filters.prompt || normalize(entry.prompt) === normalize(query.filters.prompt)) &&
    (!query.filters.reaction || entry.reactions.some((r) => r.type === query.filters.reaction && r.count > 0)));
  return filtered.sort((a, b) => {
    let order = 0;
    if (query.sort === "rating") {
      const ac = a.score?.count ?? 0, bc = b.score?.count ?? 0;
      if (!ac || !bc) { if (ac !== bc) return ac ? -1 : 1; }
      else order = (a.score?.sum ?? 0) * bc - (b.score?.sum ?? 0) * ac;
    } else if (query.sort === "reactions") {
      order = a.reactions.reduce((sum, r) => sum + r.count, 0) - b.reactions.reduce((sum, r) => sum + r.count, 0);
    } else if (query.sort === "creator") {
      order = compareText(normalize(names[a.authorId] ?? a.authorId), normalize(names[b.authorId] ?? b.authorId));
    } else order = compareText(normalize(a.prompt), normalize(b.prompt));
    return (query.direction === "asc" ? order : -order) || compareText(a.drawingId, b.drawingId);
  });
}

export const CommandEnvelope = z.discriminatedUnion("kind", [
  command(entry, "createRoom", { nickname: Nickname, settings: Settings }),
  command(entry, "join", { code: RoomCode, nickname: Nickname }),
  command(base, "leave", {}),
  command(base, "activity", {}),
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
  command(session, "relayVote", { chainId: ChainId }),
  command(session, "setRelayPlayback", { index: z.int().nonnegative(), playing: z.boolean() }),
  command(session, "toggleReaction", { drawingId: DrawingId, type: ReactionType }),
  command(session, "presentationReady", {}),
  command(session, "advance", {}),
  command(session, "finishSession", {}),
  command(session, "setGalleryPage", { page: z.int().nonnegative() }),
  command(session, "setGalleryQuery", { query: GalleryQuery }),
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
// Presentation data is projected only after the relevant reveal. It never grants access to a drawing.
const presentationRef = id<"PresentationRef">();
const rank = z.int().positive().nullable();
const roundPresentation = z.strictObject({
  round: z.int().positive(),
  entries: z.array(z.strictObject({
    playerId: PlayerId, drawingId: DrawingId.nullable(), imageRef: presentationRef.nullable(),
    score: Score.nullable(), points: z.number().min(0).max(10).nullable(), rank,
  }).refine((entry) => (entry.drawingId === null) === (entry.imageRef === null))).max(12),
});
const finalPresentation = z.strictObject({
  entries: z.array(z.strictObject({ playerId: PlayerId, points: z.number().nonnegative(), rank })).max(12),
});
const galleryPresentation = z.strictObject({
  page: z.int().nonnegative(),
  pageCount: z.int().positive(),
  query: GalleryQuery.optional(),
  creators: z.array(z.strictObject({ playerId: PlayerId, name: Nickname })).max(144).optional(),
  entries: z.array(z.strictObject({
    ...image, authorId: PlayerId, score: Score.nullable(),
    reactions: z.array(z.strictObject({ type: ReactionType, count: z.int().nonnegative() })).max(8),
  })).max(144),
}).refine((value) => value.page < value.pageCount);
const relayPresentation = z.strictObject({
  steps: z.array(z.strictObject({
    chainId: ChainId, step: z.int().nonnegative(), describerId: PlayerId, drawerId: PlayerId,
    instruction: plainText(200).nullable(), before: presentationRef.nullable(), after: presentationRef.nullable(),
    drawingId: DrawingId.optional(),
    reactions: z.array(z.strictObject({ type: ReactionType, count: z.int().nonnegative() })).max(8).optional(),
    canReact: z.boolean().optional(), ownReactions: z.array(ReactionType).max(8).optional(),
  })).max(144),
});
const blindRelay = z.strictObject({
  round: z.int().positive(), total: z.int().min(2).max(12),
  submittedCount: z.int().nonnegative(), playerCount: z.int().min(2).max(12), ownSubmitted: z.boolean(),
}).refine((value) => value.round <= value.total && value.submittedCount <= value.playerCount);
const phase = z.discriminatedUnion("phaseKey", [
  z.strictObject({ phaseKey: z.literal("promptSelect"), selection, blindRelay: blindRelay.optional() }),
  z.strictObject({
    phaseKey: z.literal("describe"),
    assignment: z
      .strictObject({
        chainId: ChainId,
        previousImageRef: id<"PresentationRef">().nullable(),
      })
      .nullable(),
  }),
  z.strictObject({ phaseKey: z.literal("draw"), drawingId: DrawingId.nullable(), prompt: plainText(200), blindRelay: blindRelay.optional() }),
  z.strictObject({ phaseKey: z.literal("voting"), ...image, canVote: z.boolean(),
    reactions: z.array(z.strictObject({ type: ReactionType, count: z.int().nonnegative() })).max(8).optional(),
    canReact: z.boolean().optional(), ownReactions: z.array(ReactionType).max(8).optional() }),
  z.strictObject({ phaseKey: z.literal("reveal"), ...image, authorId: PlayerId, score: Score,
    reactions: z.array(z.strictObject({ type: ReactionType, count: z.int().nonnegative() })).max(8).optional(),
    canReact: z.boolean().optional(), ownReactions: z.array(ReactionType).max(8).optional() }),
  z.strictObject({ phaseKey: z.literal("roundResults"), presentation: roundPresentation.optional(),
    ready: z.strictObject({ canReady: z.boolean(), ownReady: z.boolean(), count: z.int().nonnegative(),
      total: z.int().nonnegative() }).optional() }),
  z.strictObject({ phaseKey: z.literal("finalResults"), presentation: finalPresentation.optional() }),
  z.strictObject({ phaseKey: z.literal("awards"), presentation: z.array(Award).max(144).optional() }),
  z.strictObject({ phaseKey: z.literal("gallery"), presentation: galleryPresentation.optional() }),
  z.strictObject({ phaseKey: z.literal("relayReveal"), presentation: relayPresentation.optional(),
    playback: z.strictObject({ index: z.int().nonnegative(), playing: z.boolean() }).optional() }),
  z.strictObject({ phaseKey: z.literal("finalVote"), presentation: z.strictObject({
    choices: z.array(z.strictObject({ chainId: ChainId, drawingId: DrawingId, imageRef: presentationRef })).max(12),
    selectedChainId: ChainId.nullable(),
  }).optional() }),
  z.strictObject({
    phaseKey: z.literal([
      "lobby",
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
  .refine(({ gameKey, phase }) => {
    const { phaseKey } = phase;
    if (["describe", "relayReveal", "finalVote"].includes(phaseKey)) return gameKey === "drawing-relay";
    if ((phaseKey === "promptSelect" || phaseKey === "draw") && phase.blindRelay) return gameKey === "drawing-relay";
    if (["voting", "reveal", "roundResults", "finalResults", "promptSelect"].includes(phaseKey))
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
