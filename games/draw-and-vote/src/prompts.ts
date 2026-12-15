import {
  CommandEnvelope, PlayerId, Prompt, Settings, Timestamp, type Clock, type Locale, type PhaseKey,
  type PlayerId as Player, type Prompt as CatalogPrompt, type RoomId, type SessionId, type ViewerContext,
} from "@jackbox/types";

type Random = () => number;

function shuffled<T>(items: readonly T[], random: Random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const value = random();
    if (!Number.isFinite(value) || value < 0 || value >= 1) throw Error("invalidRandom");
    const j = Math.floor(value * (i + 1));
    const a = result[i] as T;
    result[i] = result[j] as T;
    result[j] = a;
  }
  return result;
}

// Freeze this order at session start. Reconnected players retain the same slot.
export function createChooserOrder(players: readonly Player[], random: Random): Player[] {
  const ids = players.map((id) => PlayerId.parse(id));
  if (ids.length < 2 || new Set(ids).size !== ids.length) throw Error("invalidParticipants");
  return shuffled(ids.sort(), random);
}

export function chooserForRound(order: readonly Player[], roundIndex: number): Player {
  if (!Number.isSafeInteger(roundIndex) || roundIndex < 0 || order.length < 2 ||
    new Set(order).size !== order.length) throw Error("invalidRotation");
  return PlayerId.parse(order[roundIndex % order.length]);
}

export type PromptSelection =
  | { kind: "choices"; locale: Locale; options: [CatalogPrompt, CatalogPrompt, CatalogPrompt] }
  | { kind: "exhausted"; available: number };

// Used IDs contain selected prompts, including selections made in earlier rounds.
export function selectPromptChoices(
  catalog: readonly CatalogPrompt[],
  rawSettings: Settings,
  usedIds: readonly string[],
  random: Random,
): PromptSelection {
  const settings = Settings.parse(rawSettings);
  if (settings.gameKey !== "draw-and-vote") throw Error("invalidGame");
  const prompts = catalog.map((entry) => Prompt.parse(entry));
  if (new Set(prompts.map((entry) => entry.id)).size !== prompts.length) throw Error("duplicatePromptId");
  const used = new Set(usedIds);
  const categories = new Set(settings.categories);
  const locale = settings.promptLocale;
  const eligible = prompts.filter((entry) =>
    !used.has(entry.id) && entry.categories.some((category) => categories.has(category)) &&
    (!entry.adult || (!settings.childFriendly && categories.has("adult") && entry.categories.includes("adult"))),
  ).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  // Avoid offering identical localized wording under different catalog IDs.
  const unique = new Set<string>();
  const distinct = eligible.filter((entry) => {
    const text = entry[locale].normalize("NFC").toLocaleLowerCase(locale);
    if (unique.has(text)) return false;
    unique.add(text);
    return true;
  });
  if (distinct.length < 3) return { kind: "exhausted", available: distinct.length };
  const [a, b, c] = shuffled(distinct, random);
  if (!a || !b || !c) throw Error("invalidCatalog");
  return { kind: "choices", locale, options: [a, b, c] };
}

// Internal server state, loaded under the session lock. Persist the result and receipt atomically.
export type PromptChoiceState = {
  roomId: RoomId;
  sessionId: SessionId;
  phaseKey: PhaseKey;
  phaseRevision: number;
  chooserId: Player;
  deadlineMs: number | null;
  paused: boolean;
  settings: Settings;
  options: readonly CatalogPrompt[];
  usedIds: readonly string[];
};

export type PromptResolution =
  | { ok: true; source: "catalog"; promptId: string; text: string }
  | { ok: true; source: "custom"; text: string }
  | { ok: false; reason: "invalid" | "denied" | "stale" | "paused" | "expired" | "notDue" };

function validOptions(state: PromptChoiceState): CatalogPrompt[] | null {
  const settings = Settings.safeParse(state.settings);
  if (!settings.success || settings.data.gameKey !== "draw-and-vote" || state.options.length !== 3) return null;
  const options = state.options.map((option) => Prompt.safeParse(option));
  if (options.some((option) => !option.success)) return null;
  const parsed = options.flatMap((option) => option.success ? [option.data] : []);
  const used = new Set(state.usedIds);
  const categories = new Set(settings.data.categories);
  if (new Set(parsed.map((option) => option.id)).size !== 3 ||
    new Set(parsed.map((option) => option[settings.data.promptLocale].normalize("NFC").toLocaleLowerCase(settings.data.promptLocale))).size !== 3 ||
    parsed.some((option) =>
    used.has(option.id) || !option.categories.some((category) => categories.has(category)) ||
    (option.adult && (settings.data.childFriendly || !categories.has("adult") || !option.categories.includes("adult")))))
    return null;
  return parsed;
}

function catalogResolution(option: CatalogPrompt, locale: Locale): PromptResolution {
  return { ok: true, source: "catalog", promptId: option.id, text: option[locale] };
}

export function confirmPromptChoice(
  state: PromptChoiceState, actor: ViewerContext, rawCommand: unknown, clock: Clock,
): PromptResolution {
  const command = CommandEnvelope.safeParse(rawCommand);
  if (!command.success || command.data.kind !== "selectPrompt") return { ok: false, reason: "invalid" };
  const entry = command.data;
  if (actor.roomId !== state.roomId || actor.sessionId !== state.sessionId || actor.playerId !== state.chooserId ||
    actor.role !== "active" || !actor.permissions.includes("selectPrompt") ||
    entry.roomId !== state.roomId || entry.sessionId !== state.sessionId) return { ok: false, reason: "denied" };
  if (state.phaseKey !== "promptSelect" || entry.expectedPhaseRevision !== state.phaseRevision ||
    actor.phaseRevision !== state.phaseRevision) return { ok: false, reason: "stale" };
  if (state.paused) return { ok: false, reason: "paused" };
  if (state.deadlineMs !== null && Timestamp.parse(clock.nowMs()) >= Timestamp.parse(state.deadlineMs))
    return { ok: false, reason: "expired" };
  const options = validOptions(state);
  if (!options) return { ok: false, reason: "invalid" };
  const choice = entry.payload.choice;
  if (choice.source === "custom")
    return state.settings.customPromptEnabled ? { ok: true, source: "custom", text: choice.text } : { ok: false, reason: "denied" };
  const option = options.find((item) => item.id === choice.promptId);
  return option ? catalogResolution(option, state.settings.promptLocale) : { ok: false, reason: "invalid" };
}

// The host supplies randomness and invokes this only while holding the session lock.
export function fallbackPromptChoice(
  state: PromptChoiceState, expectedPhaseRevision: number, clock: Clock, random: Random,
): PromptResolution {
  if (state.phaseKey !== "promptSelect" || expectedPhaseRevision !== state.phaseRevision) return { ok: false, reason: "stale" };
  if (state.paused) return { ok: false, reason: "paused" };
  if (state.deadlineMs === null || Timestamp.parse(clock.nowMs()) < Timestamp.parse(state.deadlineMs))
    return { ok: false, reason: "notDue" };
  const options = validOptions(state);
  if (!options) return { ok: false, reason: "invalid" };
  const option = shuffled(options, random)[0];
  return option ? catalogResolution(option, state.settings.promptLocale) : { ok: false, reason: "invalid" };
}
