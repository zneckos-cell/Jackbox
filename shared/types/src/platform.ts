import { z } from "zod";
import { DrawingId, id, plainText, Revision, Timestamp } from "./primitives.ts";

export const SCHEMA_VERSION = 1;
export const RoomId = id<"RoomId">();
export type RoomId = z.infer<typeof RoomId>;
export const SessionId = id<"SessionId">();
export type SessionId = z.infer<typeof SessionId>;
export const PlayerId = id<"PlayerId">();
export type PlayerId = z.infer<typeof PlayerId>;
export const AccountId = id<"AccountId">();
export type AccountId = z.infer<typeof AccountId>;
export const GuestId = id<"GuestId">();
export const RoundId = id<"RoundId">();
export type RoundId = z.infer<typeof RoundId>;
export const ChainId = id<"ChainId">();
export type ChainId = z.infer<typeof ChainId>;
export const CommandId = id<"CommandId">();
export type CommandId = z.infer<typeof CommandId>;
export const RoomCode = z
  .string()
  .regex(/^[A-HJ-NP-Z2-9]{6}$/)
  .brand<"RoomCode">();
export const Nickname = plainText(32);
export const Role = z.enum(["active", "spectator"]);
export const Locale = z.enum(["sv", "en"]);
export type Locale = z.infer<typeof Locale>;
export const PromptId = z.string().regex(/^[a-z0-9-]{1,64}$/);
export const Prompt = z.strictObject({
  id: PromptId,
  sv: plainText(200),
  en: plainText(200),
  categories: z.array(PromptId).min(1).max(16),
  adult: z.boolean(),
});
export type Prompt = z.infer<typeof Prompt>;
export type Dictionary<Key extends string> = Record<Locale, Record<Key, string>>;
export type Translate<Key extends string> = (
  locale: Locale,
  key: Key,
  values?: Readonly<Record<string, string | number>>,
) => string;

export const Subject = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("guest"), guestId: GuestId }),
  z.strictObject({ kind: z.literal("account"), accountId: AccountId }),
]);
export type Subject = z.infer<typeof Subject>;
export const PublicProfile = z.strictObject({ nickname: Nickname, avatarRef: id<"AvatarRef">().optional() });
export const PrivateProfile = z.strictObject({
  accountId: AccountId,
  profile: PublicProfile.optional(),
  locale: Locale,
  sound: z.boolean(),
  drawingMode: z.enum(["simple", "advanced"]),
});
export type PrivateProfile = z.infer<typeof PrivateProfile>;
export interface AuthGateway {
  startGuest(): Promise<Subject>;
  signIn(email: string, password: string, remember: boolean): Promise<Subject>;
  signUp(email: string, password: string): Promise<void>;
  signOut(scope: "local" | "all"): Promise<void>;
  resetPassword(email: string): Promise<void>;
  completeVerification(code: string): Promise<void>;
  completePasswordReset(code: string, password: string): Promise<void>;
  resumeSession(): Promise<Subject | null>;
  upgradeGuest(email: string, password: string): Promise<void>;
}
export interface AccountSecurity {
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  requestEmailChange(email: string, currentPassword: string): Promise<void>;
  completeEmailChange(code: string): Promise<void>;
}
export interface Profiles {
  getMine(): Promise<PrivateProfile>;
  updateMine(changes: Omit<PrivateProfile, "accountId">): Promise<PrivateProfile>;
}

export const PlayerSummary = z
  .strictObject({
    playerId: PlayerId,
    nickname: Nickname,
    role: Role,
    isHost: z.boolean(),
    connected: z.boolean(),
    afk: z.boolean().optional(),
    ready: z.boolean(),
    startConfirmed: z.boolean(),
  })
  .refine(
    (player) => (!player.startConfirmed || player.ready) && (player.role === "active" || !player.ready),
  );
export type PlayerSummary = z.infer<typeof PlayerSummary>;

export const Permission = z.enum(["admin", "draw", "watch", "vote", "react", "selectPrompt", "describe"]);
// Internal context created by the server, never deserialized from client commands.
export const ViewerContext = z
  .strictObject({
    subject: Subject,
    playerId: PlayerId,
    roomId: RoomId,
    sessionId: SessionId,
    role: Role,
    permissions: z.array(Permission).max(7),
    assignedDrawingIds: z.array(DrawingId).max(12),
    phaseRevision: Revision,
  })
  .refine((viewer) => viewer.role !== "spectator" || !viewer.permissions.includes("draw"));
export type ViewerContext = z.infer<typeof ViewerContext>;

export const Rating = z.int().min(1).max(10);
export const ReactionType = z.enum([
  "heart",
  "art",
  "laugh",
  "like",
  "dislike",
  "surprise",
  "disaster",
  "creative",
]);
const ballot = { drawingId: DrawingId, voterPlayerId: PlayerId };
export const Vote = z.strictObject({ ...ballot, rating: Rating, confirmedAt: Timestamp });
export type Vote = z.infer<typeof Vote>;
export const Reaction = z.strictObject({ ...ballot, type: ReactionType, active: z.boolean() });
export type Reaction = z.infer<typeof Reaction>;
export const Score = z
  .strictObject({ sum: z.int().nonnegative(), count: z.int().nonnegative() })
  .refine(({ sum, count }) => count <= sum && sum <= 10 * count);
export type Score = z.infer<typeof Score>;
const award = { awardType: PromptId, value: z.number(), voteCount: z.int().nonnegative().optional() };
export const Award = z
  .discriminatedUnion("scope", [
    z.strictObject({ ...award, scope: z.literal("image"), subjectIds: z.array(DrawingId).min(1).max(144) }),
    z.strictObject({ ...award, scope: z.literal("player"), subjectIds: z.array(PlayerId).min(1).max(12) }),
    z.strictObject({ ...award, scope: z.literal("session"), subjectIds: z.tuple([SessionId]) }),
  ])
  .refine((a) => new Set<string>(a.subjectIds).size === a.subjectIds.length);
export type Award = z.infer<typeof Award>;
export interface Scoring {
  score(drawingId: DrawingId, votes: readonly Vote[]): Score;
  awards(votes: readonly Vote[], reactions: readonly Reaction[]): readonly Award[];
}
