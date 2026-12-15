import { Settings, type Locale, type RoomSnapshot } from "@jackbox/types";

const labels = {
  sv: { settings: "Spelinställningar", save: "Spara", game: "Spel", draw: "Rita & rösta", relay: "Ritstafetten",
    duration: "Rittid", rounds: "Omgångar", rotation: "Alla väljer", open: "Öppet", language: "Motivspråk",
    categories: "Motivkategorier", easy: "Enkla", absurd: "Absurda", situations: "Situationer", fantasy: "Fantasy",
    games: "Spel och film", kids: "Barnvänliga", adult: "Vuxenhumor", childFriendly: "Barnvänligt",
    customPromptEnabled: "Egna motiv", earlyFinish: "Tidigt avslut", spectatorsEnabled: "Åskådare",
    spectatorsCanVote: "Åskådare får rösta", spectatorLiveEnabled: "Livevisning för åskådare",
    allowRoleChange: "Tillåt rollbyte", anonymous: "Anonym röstning", mode: "Stafettläge",
    shared: "Gemensam", parallel: "Parallell", describe: "Beskrivningstid", lockPrevious: "Lås tidigare lager",
    finalVote: "Slutomröstning", role: "Roll", active: "Spelare", spectator: "Åskådare",
    kick: "Ta bort", transfer: "Överlåt värdskap", lock: "Lås rum", unlock: "Lås upp rum" },
  en: { settings: "Game settings", save: "Save", game: "Game", draw: "Draw & Vote", relay: "Drawing Relay",
    duration: "Drawing time", rounds: "Rounds", rotation: "Everyone chooses", open: "Open", language: "Prompt language",
    categories: "Prompt categories", easy: "Easy", absurd: "Absurd", situations: "Situations", fantasy: "Fantasy",
    games: "Games and film", kids: "Child-friendly", adult: "Adult humor", childFriendly: "Child-friendly mode",
    customPromptEnabled: "Custom prompts", earlyFinish: "Early finish", spectatorsEnabled: "Spectators",
    spectatorsCanVote: "Spectators can vote", spectatorLiveEnabled: "Spectator live view",
    allowRoleChange: "Allow role changes", anonymous: "Anonymous voting", mode: "Relay mode",
    shared: "Shared", parallel: "Parallel", describe: "Description time", lockPrevious: "Lock previous layers",
    finalVote: "Final vote", role: "Role", active: "Player", spectator: "Spectator",
    kick: "Remove", transfer: "Transfer host", lock: "Lock room", unlock: "Unlock room" },
} as const;
const categories = ["easy", "absurd", "situations", "fantasy", "games", "kids", "adult"] as const;
const flags = ["childFriendly", "customPromptEnabled", "earlyFinish", "spectatorsEnabled", "spectatorsCanVote",
  "spectatorLiveEnabled", "allowRoleChange", "anonymous"] as const;
const escapeHtml = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export function lobbyControls(room: RoomSnapshot, playerId: string | undefined, locale: Locale, csrf: string) {
  if (!room.players.some((p) => p.playerId === playerId && p.isHost)) return "";
  const l = labels[locale];
  const s = room.settings;
  const form = (action: string, content: string, button: string) => `<form method="post">
    <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"><input type="hidden" name="action" value="${action}">
    ${content}<button>${escapeHtml(button)}</button></form>`;
  const select = (name: string, label: string, options: readonly (readonly [string, string])[], value: string) =>
    `<label>${escapeHtml(label)} <select name="${name}">${options.map(([v, text]) =>
      `<option value="${escapeHtml(v)}"${v === value ? " selected" : ""}>${escapeHtml(text)}</option>`).join("")}</select></label>`;
  const checkbox = (name: string, label: string, checked: boolean, value = "1") =>
    `<label><input type="checkbox" name="${name}" value="${escapeHtml(value)}"${checked ? " checked" : ""}> ${escapeHtml(label)}</label>`;
  const relay = s.relaySettings;
  const settings = `<fieldset><legend>${l.settings}</legend>` +
    select("gameKey", l.game, [["draw-and-vote", l.draw], ["drawing-relay", l.relay]], s.gameKey) +
    select("durationMs", l.duration, [60000, 120000, 180000, 300000].map((n) => [String(n), `${n / 60000} min`]), String(s.durationMs)) +
    select("roundsPolicy", l.rounds, [["rotation", l.rotation], ["open", l.open], ["3", "3"], ["5", "5"], ["10", "10"]], String(s.roundsPolicy)) +
    select("promptLocale", l.language, [["sv", "Svenska"], ["en", "English"]], s.promptLocale) +
    `<fieldset><legend>${l.categories}</legend>${categories.map((c) => checkbox("categories", l[c], s.categories.includes(c), c)).join("")}</fieldset>` +
    flags.map((f) => checkbox(f, l[f], s[f])).join("") +
    select("mode", l.mode, [["shared", l.shared], ["parallel", l.parallel]], relay?.mode ?? "parallel") +
    select("describeMs", l.describe, [15000, 30000, 60000].map((n) => [String(n), `${n / 1000} s`]), String(relay?.describeMs ?? 30000)) +
    checkbox("lockPrevious", l.lockPrevious, relay?.lockPrevious ?? true) +
    checkbox("finalVote", l.finalVote, relay?.finalVote ?? false) + "</fieldset>";
  const players = room.players.filter((p) => p.playerId !== playerId).map((p) => {
    const target = `<input type="hidden" name="target" value="${escapeHtml(p.playerId)}">`;
    return `<section><h3>${escapeHtml(p.nickname)}</h3>` +
      form("role", target + select("role", l.role, [["active", l.active], ["spectator", l.spectator]], p.role), l.save) +
      form("kick", target, l.kick) + form("transfer", target, l.transfer) + "</section>";
  }).join("");
  return form("settings", settings, l.save) + players + form("lock", "", l.lock) + form("unlock", "", l.unlock);
}

export function lobbyControlCommand(fields: URLSearchParams, room: RoomSnapshot): unknown {
  const base = { roomId: room.roomId, expectedLobbyRevision: room.lobbyRevision };
  const action = fields.get("action");
  if (action === "lock" || action === "unlock") return { ...base, kind: "lockRoom", payload: { locked: action === "lock" } };
  if (action === "role" || action === "kick" || action === "transfer") {
    const targetPlayerId = fields.get("target");
    if (action === "role") return { ...base, kind: "setRole", payload: { targetPlayerId, role: fields.get("role") } };
    return { ...base, kind: action === "kick" ? "kick" : "transferHost", payload: { targetPlayerId } };
  }
  if (action !== "settings") throw Error("invalidAction");
  const gameKey = fields.get("gameKey");
  const rounds = fields.get("roundsPolicy");
  const settings = Settings.parse({
    ...room.settings, gameKey, durationMs: Number(fields.get("durationMs")),
    roundsPolicy: rounds === "rotation" || rounds === "open" ? rounds : Number(rounds),
    promptLocale: fields.get("promptLocale"), categories: fields.getAll("categories"),
    ...Object.fromEntries(flags.map((f) => [f, fields.has(f)])),
    relaySettings: gameKey === "drawing-relay" ? {
      mode: fields.get("mode"), describeMs: Number(fields.get("describeMs")),
      lockPrevious: fields.has("lockPrevious"), finalVote: fields.has("finalVote"),
    } : undefined,
  });
  return { ...base, kind: "setSettings", payload: { settings } };
}
