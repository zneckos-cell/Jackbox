import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defaultGalleryQuery, GalleryQuery, RoomCode, type GameView, type Locale, type RoomSnapshot } from "@jackbox/types";
import { PreviewSegment } from "@jackbox/types/drawing";
import { gameDrawingPage } from "./drawing-page.ts";
import { defaultSettings, LocalGameGateway } from "./local-game-gateway.ts";
import { LocalSessionCookie } from "./local-session-cookie.ts";
import { lobbyControlCommand, lobbyControls } from "./local-lobby-settings.ts";
import { accountMessages, heartbeatMessages, profileMessages } from "../../../modules/localization/index.ts";

export const localPlayLabels = {
  sv: { title: "Lokalt spelrum", name: "Smeknamn", code: "Rumskod", create: "Skapa rum", join: "Gå med",
    invite: "Inbjudningslänk", copy: "Kopiera länk", copied: "Länken kopierad", selectLink: "Markera och kopiera länken", forget: "Glöm smeknamn",
    active: "Spelare", spectators: "Åskådare", connected: "Ansluten", disconnected: "Frånkopplad", you: "Du",
    startHint: "Alla aktiva spelare måste vara redo innan start kan bekräftas.",
    ready: "Redo", unready: "Inte redo", start: "Bekräfta start", refresh: "Uppdatera", leave: "Lämna rum",
    players: "Deltagare", host: "Värd", confirmed: "Start bekräftad", waiting: "Väntar", error: "Åtgärden misslyckades. Uppdatera och försök igen.",
    phase: "Spelfas", switch: "English", back: "Till provsidan", offline: "Den lokala servern är inte tillgänglig." },
  en: { title: "Local game room", name: "Nickname", code: "Room code", create: "Create room", join: "Join",
    invite: "Invitation link", copy: "Copy link", copied: "Link copied", selectLink: "Select and copy the link", forget: "Forget nickname",
    active: "Players", spectators: "Spectators", connected: "Connected", disconnected: "Disconnected", you: "You",
    startHint: "All active players must be ready before confirming the start.",
    ready: "Ready", unready: "Not ready", start: "Confirm start", refresh: "Refresh", leave: "Leave room",
    players: "Participants", host: "Host", confirmed: "Start confirmed", waiting: "Waiting", error: "Action failed. Refresh and try again.",
    phase: "Game phase", switch: "Svenska", back: "Back to preview", offline: "The local server is unavailable." },
} as const;

const gameLabels = {
  sv: { choose: "Välj motiv", custom: "Eget motiv", vote: "Betygsätt", advance: "Gå vidare",
    pause: "Pausa", resume: "Fortsätt", finish: "Avsluta spel", draw: "Rita", describe: "Beskriv",
    promptSelect: "Motivval", voting: "Röstning", reveal: "Avslöjande", roundResults: "Rundresultat",
    finalResults: "Slutresultat", awards: "Priser", gallery: "Galleri", relayReveal: "Stafettvisning",
    finalVote: "Slutomröstning", lobby: "Lobby", saved: "Sparad", saving: "Sparar", failed: "Kunde inte spara. Ladda om sidan.",
    color: "Färg", size: "Storlek", submit: "Lämna in", live: "Följ ritningar live", liveError: "Livevisningen är inte tillgänglig.",
    timeLeft: "Tid kvar", paused: "Pausad" },
  en: { choose: "Choose prompt", custom: "Custom prompt", vote: "Rate", advance: "Continue",
    pause: "Pause", resume: "Resume", finish: "Finish game", draw: "Draw", describe: "Describe",
    promptSelect: "Prompt selection", voting: "Voting", reveal: "Reveal", roundResults: "Round results",
    finalResults: "Final results", awards: "Awards", gallery: "Gallery", relayReveal: "Relay presentation",
    finalVote: "Final vote", lobby: "Lobby", saved: "Saved", saving: "Saving", failed: "Could not save. Reload the page.",
    color: "Color", size: "Size", submit: "Submit drawing", live: "Watch live drawings", liveError: "Live view is unavailable.",
    timeLeft: "Time left", paused: "Paused" },
} as const;

const presentationLabels = {
  sv: { points: "Poäng", rank: "Placering", missing: "Ingen bild", next: "Nästa sida", previous: "Föregående sida",
    page: "Sida", rematch: "Tillbaka till lobby", instruction: "Instruktion", vote: "Rösta",
    before: "Före", after: "Efter", reaction: "Reaktion", submit: "Skicka", award: "Pris", download: "Hämta hela galleriet som ZIP", png: "Hämta PNG" },
  en: { points: "Points", rank: "Rank", missing: "No drawing", next: "Next page", previous: "Previous page",
    page: "Page", rematch: "Return to lobby", instruction: "Instruction", vote: "Vote",
    before: "Before", after: "After", reaction: "Reaction", submit: "Send", award: "Award", download: "Download full gallery as ZIP", png: "Download PNG" },
} as const;
const reactionLabels = {
  sv: { heart: "Hjärta", art: "Konst", laugh: "Skratt", like: "Gilla", dislike: "Ogilla",
    surprise: "Förvåning", disaster: "Kaos", creative: "Kreativ" },
  en: { heart: "Heart", art: "Art", laugh: "Laugh", like: "Like", dislike: "Dislike",
    surprise: "Surprise", disaster: "Chaos", creative: "Creative" },
} as const;
const galleryLabels = {
  sv: { sort: "Sortera efter", rating: "Betyg", reactions: "Reaktioner", creator: "Skapare", prompt: "Motiv",
    direction: "Ordning", asc: "Stigande", desc: "Fallande", filter: "Filtrera", all: "Alla", apply: "Visa urval" },
  en: { sort: "Sort by", rating: "Rating", reactions: "Reactions", creator: "Creator", prompt: "Prompt",
    direction: "Order", asc: "Ascending", desc: "Descending", filter: "Filter", all: "All", apply: "Apply selection" },
} as const;

const escapeHtml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
function viewSignature(room: RoomSnapshot, view?: GameView) {
  return createHash("sha256").update(JSON.stringify([
    { ...room, serverTimeMs: 0 }, view ? { ...view, serverTimeMs: 0 } : null,
  ])).digest("hex");
}

export function localPlayHandler(gateway: LocalGameGateway, cookies = new LocalSessionCookie(process.env.JACKBOX_WEB_SECRET)) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.url === "/play/api/gallery.zip") {
      res.setHeader("Cache-Control", "no-store");
      try {
        const session = cookies.decode(req.headers.cookie);
        if (req.method !== "GET" || !session?.roomId || Date.now() - session.touched > 86_400_000) throw Error("denied");
        const room = await gateway.room(session.token, session.roomId);
        const sessionId = room.activeSessionSummary?.sessionId;
        if (!sessionId) throw Error("denied");
        const bytes = await gateway.galleryZip(session.token, sessionId);
        res.writeHead(200, { "content-type": "application/zip", "content-disposition": 'attachment; filename="gallery.zip"',
          "x-content-type-options": "nosniff" }).end(bytes);
      } catch { res.writeHead(403).end(); }
      return true;
    }
    if (req.url === "/play/api/heartbeat") {
      res.setHeader("Cache-Control", "no-store");
      try {
        const session = cookies.decode(req.headers.cookie);
        if (req.method !== "GET" || !session?.roomId) throw new Error("denied");
        const room = await gateway.room(session.token, session.roomId);
        const view = room.activeSessionSummary ? await gateway.session(session.token, room.activeSessionSummary.sessionId) : undefined;
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
          signature: viewSignature(room, view), phaseRevision: view?.phaseRevision ?? null, sessionId: view?.sessionId ?? null,
          viewKey: view ? `${view.sessionId}:${view.phaseRevision}:${view.phase.phaseKey}` : "lobby",
          clock: view?.clock ?? null, serverTimeMs: view?.serverTimeMs ?? room.serverTimeMs,
        }));
      } catch (error) {
        res.writeHead(error instanceof Error && error.message === "denied" ? 403 : 503).end();
      }
      return true;
    }
    const liveApi = /^\/play\/api\/live\/([a-f0-9-]{36})$/i.exec(req.url ?? "");
    const livePage = /^\/play\/live\/(sv|en)(?:\/([a-f0-9-]{36}))?$/i.exec(req.url ?? "");
    if (liveApi || livePage) {
      res.setHeader("Cache-Control", "no-store");
      const session = cookies.decode(req.headers.cookie);
      try {
        if (!session?.roomId || Date.now() - session.touched > 86_400_000) throw new Error("denied");
        if (req.method === "POST" && (req.headers["x-csrf-token"] !== session.csrf ||
          (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host))) throw new Error("denied");
        const room = await gateway.room(session.token, session.roomId);
        const sessionId = room.activeSessionSummary?.sessionId;
        if (!sessionId) throw new Error("denied");
        const view = await gateway.session(session.token, sessionId);
        if (view.phase.phaseKey !== "draw") throw new Error("denied");
        if (liveApi && req.method === "GET") {
          const value = await gateway.liveRead(session.token, sessionId, liveApi[1] ?? "");
          if (!value || typeof value !== "object") throw new Error("invalid");
          res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
            ...value, clock: view.clock, serverTimeMs: view.serverTimeMs,
          }));
        } else if (liveApi && req.method === "POST") {
          let raw = "";
          for await (const chunk of req) {
            raw += String(chunk);
            if (Buffer.byteLength(raw) > 16384) { res.writeHead(413).end(); return true; }
          }
          const segment = PreviewSegment.parse(JSON.parse(raw));
          if (segment.drawingId !== liveApi[1]) throw new Error("denied");
          const value = await gateway.livePublish(session.token, sessionId, segment.drawingId, {
            expectedPhaseRevision: view.phaseRevision, segment,
          });
          res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value));
        } else if (livePage && req.method === "GET") {
          const entries = await gateway.liveList(session.token, sessionId);
          const locale = livePage[1] === "en" ? "en" : "sv";
          const g = gameLabels[locale];
          const id = livePage[2];
          if (id && !entries.some((entry) => entry.drawingId === id)) throw new Error("denied");
          const nonce = randomBytes(18).toString("base64");
          res.setHeader("Content-Security-Policy", `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'`);
          const content = id ? `<p>${escapeHtml(view.phase.prompt)}</p>
            <p id="live-clock" data-server-time="${view.serverTimeMs}"
              data-deadline="${view.clock.paused ? "" : view.clock.deadlineMs ?? ""}"
              data-remaining="${view.clock.paused ? view.clock.pausedRemainingMs ?? "" : ""}"
              data-label="${g.timeLeft}" data-paused="${g.paused}"></p>
            <canvas data-drawing-id="${id}" aria-label="${g.live}"></canvas>
            <p id="status" role="status" data-error="${g.liveError}"></p>
            <script type="importmap" nonce="${nonce}">{"imports":{"@jackbox/drawing-engine":"/engine/index.js","@jackbox/drawing-engine/journal":"/engine/storage/journal.js","@jackbox/drawing-ui/tool-actions":"/drawing-ui/tool-actions.js","@jackbox/types/drawing":"/types/drawing.js","zod":"/zod/index.js"}}</script>
            <script type="module" src="/local-live-view.js"></script>`
            : `<ul>${entries.map((entry) => `<li><a href="/play/live/${locale}/${entry.drawingId}">${escapeHtml(entry.nickname)}</a></li>`).join("")}</ul>`;
          res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(`<!doctype html><html lang="${locale}">
            <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
            <style nonce="${nonce}">body{font:1rem system-ui;max-width:70rem;margin:auto;padding:1rem;background:#121722;color:white}canvas{width:100%;aspect-ratio:16/9;background:white}a{color:#bdb2ff}</style></head>
            <body><main><h1>${g.live}</h1>${content}<a href="/play/live/${locale}">${localPlayLabels[locale].refresh}</a>
            · <a href="/play/${locale}">${localPlayLabels[locale].title}</a></main></body></html>`);
        } else throw new Error("denied");
      } catch (error) {
        const denied = error instanceof Error && error.message === "denied";
        if (!res.headersSent) res.writeHead(denied ? 403 : 503, { "content-type": "application/json" })
          .end(JSON.stringify({ error: denied ? "denied" : "unavailable" }));
      }
      return true;
    }
    const drawingRoute = /^\/play\/api\/drawings\/([a-f0-9-]{36})$/i.exec(req.url ?? "");
    const imageRoute = /^\/play\/api\/images\/([a-f0-9-]{36})$/i.exec(req.url ?? "");
    const drawPage = /^\/play\/draw\/(sv|en)$/.exec(req.url ?? "");
    const submitRoute = req.url === "/play/api/submit";
    if (drawingRoute || imageRoute || drawPage || submitRoute) {
      res.setHeader("Cache-Control", "no-store");
      const session = cookies.decode(req.headers.cookie);
      try {
        if (!session?.roomId || Date.now() - session.touched > 86_400_000) throw new Error("denied");
        if (req.method === "POST" && (req.headers["x-csrf-token"] !== session.csrf ||
          (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host))) throw new Error("denied");
        const room = await gateway.room(session.token, session.roomId);
        const sessionId = room.activeSessionSummary?.sessionId;
        if (!sessionId) throw new Error("denied");
        const view = await gateway.session(session.token, sessionId);
        if (imageRoute && req.method === "GET") {
          const bytes = await gateway.image(session.token, imageRoute[1] ?? "");
          res.writeHead(200, { "content-type": "image/png", "x-content-type-options": "nosniff" }).end(bytes);
        } else if (drawPage && req.method === "GET" && view.phase.phaseKey === "draw" && view.phase.drawingId) {
          const drawingId = view.phase.drawingId;
          await gateway.writeDrawing(session.token, drawingId, {
            sessionId, commandId: randomUUID(), expectedPhaseRevision: view.phaseRevision,
          });
          const nonce = randomBytes(18).toString("base64");
          const locale = drawPage[1] === "en" ? "en" : "sv";
          const g = gameLabels[locale];
          res.setHeader("Content-Security-Policy", `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'`);
          res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(gameDrawingPage(locale, nonce, {
            drawingId, csrf: session.csrf, phaseRevision: view.phaseRevision, sessionId,
            prompt: view.phase.prompt, submitLabel: g.submit, backLabel: localPlayLabels[locale].back,
            saved: g.saved, saving: g.saving, failed: g.failed, clock: view.clock, serverTimeMs: view.serverTimeMs,
            ...(session.accountId ? { accountId: session.accountId } : {}),
          }));
        } else if (drawingRoute && req.method === "GET") {
          const result = await gateway.drawing(session.token, drawingRoute[1] ?? "", sessionId);
          res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(result));
        } else if ((drawingRoute || submitRoute) && req.method === "POST") {
          if (view.phase.phaseKey !== "draw" || !view.phase.drawingId) throw new Error("denied");
          let raw = "";
          for await (const chunk of req) {
            raw += String(chunk);
            if (Buffer.byteLength(raw) > 1024 * 1024 + 4096) { res.writeHead(413).end(); return true; }
          }
          const input = JSON.parse(raw) as { operations?: unknown; revision?: number };
          if (submitRoute) {
            const command = gateway.command({ kind: "submitDrawing", roomId: room.roomId, sessionId,
              expectedPhaseRevision: view.phaseRevision, payload: { drawingId: view.phase.drawingId, expectedRevision: input.revision } });
            await gateway.send(session.token, command as Parameters<LocalGameGateway["send"]>[1]);
            res.writeHead(200, { "content-type": "application/json" }).end("{}");
          } else {
            if (drawingRoute?.[1] !== view.phase.drawingId || !Array.isArray(input.operations)) throw new Error("denied");
            const result = await gateway.writeDrawing(session.token, view.phase.drawingId, {
              sessionId, commandId: randomUUID(), expectedPhaseRevision: view.phaseRevision, operations: input.operations,
            });
            res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(result));
          }
        } else throw new Error("denied");
      } catch {
        if (!res.headersSent) res.writeHead(403, { "content-type": "application/json" }).end('{"error":"denied"}');
      }
      return true;
    }
    const route = /^\/play\/(sv|en)(?:\?[^#]*)?$/.exec(req.url ?? "");
    if (!route) return false;
    if ((req.method !== "GET" && req.method !== "POST") || (req.method === "POST" && req.url?.includes("?"))) {
      res.writeHead(405).end(); return true;
    }
    const locale: Locale = route[1] === "en" ? "en" : "sv";
    const t = localPlayLabels[locale];
    const requestedCode = new URLSearchParams((req.url ?? "").split("?")[1] ?? "").get("code")?.trim().toUpperCase() ?? "";
    const ended = new URLSearchParams((req.url ?? "").split("?")[1] ?? "").get("session") === "ended";
    const inviteCode = RoomCode.safeParse(requestedCode);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
    let session = cookies.decode(req.headers.cookie) ?? undefined;
    let error = "";
    try {
      if (!session) {
        if (req.method !== "GET") { res.writeHead(403).end(); return true; }
        session = { token: await gateway.guest(), csrf: randomBytes(32).toString("hex"), touched: Date.now() };
      }
      session.touched = Date.now();
      if (req.method === "POST") {
        if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) {
          res.writeHead(403).end(); return true;
        }
        let raw = "";
        for await (const chunk of req) {
          raw += String(chunk);
          if (raw.length > 4096) { res.writeHead(413).end(); return true; }
        }
        const fields = new URLSearchParams(raw);
        if (fields.get("csrf") !== session.csrf) { res.writeHead(403).end(); return true; }
        const action = fields.get("action");
        if (action === "guest" && session.accountId) {
          session = { token: await gateway.guest(), csrf: randomBytes(32).toString("hex"), touched: Date.now() };
        } else if (action === "create" || action === "join") {
          const nickname = fields.get("name") ?? "";
          const command = gateway.command(action === "create"
            ? { kind: "createRoom", payload: { nickname, settings: defaultSettings(locale) } }
            : { kind: "join", payload: { nickname, code: (fields.get("code") ?? "").trim().toUpperCase() } });
          const joined = await gateway.enter(session.token, command as Parameters<LocalGameGateway["enter"]>[1]);
          session.roomId = joined.room.roomId; session.playerId = joined.playerId;
        } else if (["settings", "role", "kick", "transfer", "lock", "unlock"].includes(action ?? "") && session.roomId) {
          const room = await gateway.room(session.token, session.roomId);
          await gateway.send(session.token, gateway.command(lobbyControlCommand(fields, room)) as Parameters<LocalGameGateway["send"]>[1]);
        } else if (action === "leave" && session.roomId) {
          await gateway.send(session.token, gateway.command({ kind: "leave", roomId: session.roomId }) as Parameters<LocalGameGateway["send"]>[1]);
          delete session.roomId; delete session.playerId;
        } else if ((action === "ready" || action === "start") && session.roomId) {
          const room = await gateway.room(session.token, session.roomId);
          const player = room.players.find((p) => p.playerId === session?.playerId);
          if (!player) throw new Error("denied");
          const common = { roomId: room.roomId, expectedLobbyRevision: room.lobbyRevision };
          const command = gateway.command(action === "ready"
            ? { ...common, kind: "setReady", payload: { ready: !player.ready } }
            : { ...common, kind: "confirmStart", payload: {} });
          await gateway.send(session.token, command as Parameters<LocalGameGateway["send"]>[1]);
        } else if (action?.startsWith("game-") && session.roomId) {
          const room = await gateway.room(session.token, session.roomId);
          const id = room.activeSessionSummary?.sessionId;
          if (!id) throw new Error("conflict");
          const view = await gateway.session(session.token, id);
          if (String(view.phaseRevision) !== fields.get("revision")) throw new Error("conflict");
          const common = { roomId: room.roomId, sessionId: id, expectedPhaseRevision: view.phaseRevision };
          const value = fields.get("value") ?? "";
          const command = action === "game-prompt"
            ? { ...common, kind: "selectPrompt", payload: { choice: { source: "catalog", promptId: value } } }
            : action === "game-custom"
            ? { ...common, kind: "selectPrompt", payload: { choice: { source: "custom", text: value } } }
            : action === "game-vote" && view.phase.phaseKey === "voting"
            ? { ...common, kind: "vote", payload: { drawingId: view.phase.drawingId, rating: Number(value) } }
            : action === "game-advance" ? { ...common, kind: "advance", payload: {} }
            : action === "game-pause" ? { ...common, kind: "pause", payload: {} }
            : action === "game-resume" ? { ...common, kind: "resume", payload: {} }
            : action === "game-finish" ? { ...common, kind: "finishSession", payload: {} }
            : action === "game-describe" ? { ...common, kind: "describe",
              payload: { chainId: value, instruction: fields.get("instruction") ?? "" } }
            : action === "game-relay-vote" ? { ...common, kind: "relayVote", payload: { chainId: value } }
            : action === "game-page" ? { ...common, kind: "setGalleryPage", payload: { page: Number(value) } }
            : action === "game-query" ? { ...common, kind: "setGalleryQuery", payload: { query: GalleryQuery.parse({
              sort: fields.get("sort"), direction: fields.get("direction"), page: 0,
              filters: { ...(fields.get("creator") ? { creatorId: fields.get("creator") } : {}),
                ...(fields.get("prompt")?.trim() ? { prompt: fields.get("prompt")?.trim() } : {}),
                ...(fields.get("reaction") ? { reaction: fields.get("reaction") } : {}) },
            }) } }
            : action === "game-reaction" ? { ...common, kind: "toggleReaction",
              payload: { drawingId: value.split("|")[0], type: value.split("|")[1] } }
            : action === "game-rematch" ? { ...common, kind: "rematch", payload: {} }
            : null;
          if (!command) throw new Error("invalid");
          await gateway.send(session.token, gateway.command(command) as Parameters<LocalGameGateway["send"]>[1]);
        }
        res.setHeader("Set-Cookie", [cookies.header(session), cookies.clearLegacyHeader()]);
        res.writeHead(303, { Location: `/play/${locale}` }).end(); return true;
      }
    } catch (cause) {
      error = session?.accountId && cause instanceof Error && cause.message === "denied"
        ? accountMessages[locale].sessionExpired : session ? t.error : t.offline;
    }
    let room: RoomSnapshot | undefined;
    let view: GameView | undefined;
    if (session?.roomId) {
      try {
        room = await gateway.room(session.token, session.roomId);
        if (room.activeSessionSummary) view = await gateway.session(session.token, room.activeSessionSummary.sessionId);
      } catch (cause) {
        error = session.accountId && cause instanceof Error && cause.message === "denied"
          ? accountMessages[locale].sessionExpired : t.error;
      }
    }
    const csrf = `<input type="hidden" name="csrf" value="${session?.csrf ?? ""}">`;
    const form = (action: string, label: string, disabled = false) => `<form method="post">${csrf}<button name="action" value="${action}"${action === "start" ? ' aria-describedby="start-hint"' : ""}${disabled ? " disabled" : ""}>${label}</button></form>`;
    const g = gameLabels[locale];
    const gameForm = (action: string, label: string, value = "") =>
      `<form method="post">${csrf}<input type="hidden" name="revision" value="${view?.phaseRevision ?? 0}">
      <button name="action" value="game-${action}">${escapeHtml(label)}</button>
      <input type="hidden" name="value" value="${escapeHtml(value)}"></form>`;
    function gameContent(current: GameView) {
      const p = current.phase;
      const l = presentationLabels[locale];
      const r = reactionLabels[locale];
      const player = (id: string) => escapeHtml(room?.players.find((entry) => entry.playerId === id)?.nickname ?? id);
      const image = (ref: string | null) => ref ? `<img class="result-image" src="/play/api/images/${ref}" alt="">` : `<p>${l.missing}</p>`;
      const points = (value: number | null) => value === null ? "" : ` · ${l.points}: ${new Intl.NumberFormat(locale).format(value)}`;
      const title = p.phaseKey === "draw" ? g.draw : p.phaseKey === "describe" ? g.describe : g[p.phaseKey];
      let html = `<h2 id="game-phase" tabindex="-1">${t.phase}: ${title}</h2>`;
      if (current.clock.paused || current.clock.deadlineMs !== null) {
        const clock = current.clock;
        html += `<p id="game-clock" data-server-time="${current.serverTimeMs}"
          data-deadline="${clock.paused ? "" : clock.deadlineMs ?? ""}"
          data-remaining="${clock.paused ? clock.pausedRemainingMs ?? "" : ""}"
          data-label="${g.timeLeft}" data-paused="${g.paused}"></p>`;
      }
      if (p.phaseKey === "promptSelect" && p.selection.kind === "choosing") {
        html += p.selection.options.map((option) => gameForm("prompt", option[locale], option.id)).join("");
        html += `<form method="post">${csrf}<input type="hidden" name="revision" value="${current.phaseRevision}">
          <label>${g.custom}<input name="value" maxlength="200" required></label>
          <button name="action" value="game-custom">${g.choose}</button></form>`;
      }
      if (p.phaseKey === "draw") {
        html += `<p>${escapeHtml(p.prompt)}</p>` +
          (p.drawingId ? `<a href="/play/draw/${locale}">${g.draw}</a>` : "");
        const shared = room?.settings.gameKey === "drawing-relay" && room.settings.relaySettings?.mode === "shared";
        if (current.ownPermissions.includes("watch") || shared)
          html += `<p><a href="/play/live/${locale}">${g.live}</a></p>`;
      }
      if (p.phaseKey === "describe" && p.assignment) {
        const assignment = p.assignment;
        if (assignment.previousImageRef) html += image(assignment.previousImageRef);
        html += `<form method="post">${csrf}<input type="hidden" name="revision" value="${current.phaseRevision}">
          <input type="hidden" name="value" value="${assignment.chainId}">
          <label>${l.instruction}<input name="instruction" maxlength="200" required></label>
          <button name="action" value="game-describe">${l.submit}</button></form>`;
      }
      if (p.phaseKey === "voting") {
        html += `<p>${escapeHtml(p.prompt)}</p><img src="/play/api/images/${p.imageRef}" alt="">`;
        if (p.canVote) html += Array.from({ length: 10 }, (_, index) =>
          gameForm("vote", `${g.vote} ${index + 1}`, String(index + 1))).join("");
      }
      if (p.phaseKey === "reveal") {
        html += `<p>${escapeHtml(p.prompt)}</p><img src="/play/api/images/${p.imageRef}" alt="">
          <p>${player(p.authorId)}${p.score.count ? points(p.score.sum / p.score.count) : ""}</p>`;
        for (const type of room?.settings.reactionTypes ?? []) {
          const count = p.reactions?.find((r) => r.type === type)?.count ?? 0;
          const label = `${l.reaction}: ${r[type]} (${count})${p.ownReactions?.includes(type) ? " ✓" : ""}`;
          html += p.canReact ? gameForm("reaction", label, `${p.drawingId}|${type}`) : `<span>${escapeHtml(label)}</span>`;
        }
      }
      if (p.phaseKey === "roundResults" && p.presentation) {
        html += `<ol>${p.presentation.entries.map((entry) => `<li>${player(entry.playerId)}
          ${entry.rank === null ? "" : ` · ${l.rank}: ${entry.rank}`}${points(entry.points)}${image(entry.imageRef)}</li>`).join("")}</ol>`;
      }
      if (p.phaseKey === "finalResults" && p.presentation) {
        html += `<ol>${p.presentation.entries.map((entry) => `<li>${player(entry.playerId)}
          ${entry.rank === null ? "" : ` · ${l.rank}: ${entry.rank}`}${points(entry.points)}</li>`).join("")}</ol>`;
      }
      if (p.phaseKey === "awards" && p.presentation) {
        html += `<ul>${p.presentation.map((award) => {
          const parts = award.awardType.split("-");
          const key = parts.at(-1) ?? "";
          const label = key in r ? r[key as keyof typeof r] : key === "masterpiece" ? g.draw : key === "allround" ? l.award : award.awardType;
          const subjects = award.scope === "player" ? award.subjectIds.map(player).join(", ") : "";
          return `<li>${l.award}: ${escapeHtml(label)} ${subjects}${points(award.value)}</li>`;
        }).join("")}</ul>`;
      }
      if (p.phaseKey === "gallery" && p.presentation) {
        const gallery = p.presentation;
        html += `<p><a href="/play/api/gallery.zip" download>${l.download}</a></p>`;
        if (current.ownPermissions.includes("admin")) {
          const q = gallery.query ?? defaultGalleryQuery;
          const f = galleryLabels[locale];
          const select = (name: string, label: string, options: readonly (readonly [string, string])[], selected: string) =>
            `<label>${label}<select name="${name}">${options.map(([value, text]) =>
              `<option value="${escapeHtml(value)}"${value === selected ? " selected" : ""}>${escapeHtml(text)}</option>`).join("")}</select></label>`;
          html += `<form method="post">${csrf}<input type="hidden" name="revision" value="${current.phaseRevision}">
            ${select("sort", f.sort, ["rating", "reactions", "creator", "prompt"].map((key) =>
              [key, f[key as "rating" | "reactions" | "creator" | "prompt"]] as const), q.sort)}
            ${select("direction", f.direction, [["asc", f.asc], ["desc", f.desc]], q.direction)}
            ${select("creator", f.creator, [["", f.all], ...(gallery.creators ?? (room?.players ?? []).map((p) =>
              ({ playerId: p.playerId, name: p.nickname }))).map((p) =>
              [p.playerId, p.name] as const)], q.filters.creatorId ?? "")}
            <label>${f.prompt}<input name="prompt" maxlength="200" value="${escapeHtml(q.filters.prompt ?? "")}"></label>
            ${select("reaction", f.reactions, [["", f.all], ...(room?.settings.reactionTypes ?? []).map((type) =>
              [type, r[type]] as const)], q.filters.reaction ?? "")}
            <button name="action" value="game-query">${f.apply}</button></form>`;
        }
        html += gallery.entries.map((entry) => `<article><h3>${player(entry.authorId)}</h3>
          <p>${escapeHtml(entry.prompt)}</p>${image(entry.imageRef)}
          <p><a href="/play/api/images/${entry.imageRef}" download="${entry.imageRef}.png">${l.png}</a></p>
          ${entry.score?.count ? points(entry.score.sum / entry.score.count) : ""}
          <p>${entry.reactions.map((reaction) => `${r[reaction.type]} (${reaction.count})`).join(" · ")}</p></article>`).join("");
        html += `<p>${l.page} ${gallery.page + 1} / ${gallery.pageCount}</p>`;
        if (current.ownPermissions.includes("admin")) {
          if (gallery.page > 0) html += gameForm("page", l.previous, String(gallery.page - 1));
          if (gallery.page + 1 < gallery.pageCount) html += gameForm("page", l.next, String(gallery.page + 1));
        }
      }
      if (p.phaseKey === "relayReveal" && p.presentation) {
        html += p.presentation.steps.map((step) => `<article><h3>${step.step + 1} · ${player(step.drawerId)}</h3>
          <p>${l.instruction}: ${escapeHtml(step.instruction ?? l.missing)}</p>
          <p>${l.before}</p>${image(step.before)}<p>${l.after}</p>${image(step.after)}
          ${step.drawingId ? (room?.settings.reactionTypes ?? []).map((type) => {
            const count = step.reactions?.find((r) => r.type === type)?.count ?? 0;
            const label = `${l.reaction}: ${r[type]} (${count})${step.ownReactions?.includes(type) ? " ✓" : ""}`;
            return step.canReact ? gameForm("reaction", label, `${step.drawingId}|${type}`) : `<span>${escapeHtml(label)}</span>`;
          }).join("") : ""}</article>`).join("");
      }
      if (p.phaseKey === "finalVote" && p.presentation) {
        html += p.presentation.choices.map((choice) => `<article>${image(choice.imageRef)}
          ${current.ownPermissions.includes("vote") && !p.presentation?.selectedChainId
            ? gameForm("relay-vote", l.vote, choice.chainId) : ""}</article>`).join("");
      }
      if (current.ownPermissions.includes("admin")) {
        html += current.clock.paused ? gameForm("resume", g.resume) : gameForm("pause", g.pause);
        if (p.phaseKey === "gallery") html += gameForm("rematch", l.rematch);
        else html += gameForm("advance", g.advance);
        if (p.phaseKey === "roundResults") html += gameForm("finish", g.finish);
      }
      return html;
    }
    const me = room?.players.find((p) => p.playerId === session?.playerId);
    const active = room?.players.filter((p) => p.role === "active") ?? [];
    const canConfirm = active.length >= 2 && active.every((p) => p.connected && p.ready);
    const playerList = (role: "active" | "spectator") => {
      const players = room?.players.filter((p) => p.role === role) ?? [];
      if (!players.length) return "";
      return `<section><h2>${role === "active" ? t.active : t.spectators}</h2><ul>${players.map((p) =>
        `<li>${escapeHtml(p.nickname)}${p.isHost ? ` · ${t.host}` : ""}${p.playerId === me?.playerId ? ` · ${t.you}` : ""} · ${p.connected ? t.connected : t.disconnected} · ${p.startConfirmed ? t.confirmed : p.ready ? t.ready : t.waiting}</li>`).join("")}</ul></section>`;
    };
    const content = room ? `
      <h2${view ? "" : ' id="game-phase" tabindex="-1"'}>${t.code} <strong>${escapeHtml(room.code)}</strong></h2>
      <label>${t.invite}<input id="invite-link" readonly value="/play/${locale}?code=${room.code}"></label>
      <button type="button" id="copy-invite" data-copied="${t.copied}" data-select="${t.selectLink}">${t.copy}</button>
      <span id="invite-status" role="status"></span>
      ${playerList("active")}${playerList("spectator")}
      ${view ? gameContent(view) : `
      ${lobbyControls(room, session?.playerId, locale, session?.csrf ?? "")}
      ${me?.role === "active" ? `${form("ready", me.ready ? t.unready : t.ready, !me.connected)}
      <p id="start-hint">${t.startHint}</p>${form("start", t.start, !canConfirm || !!me.startConfirmed || !me.connected)}` : ""}`}
      ${form("leave", t.leave)}
      <a href="/play/${locale}">${t.refresh}</a>`
      : `<form method="post" action="/play/${locale}" id="guest-entry">${csrf}
      <label>${t.name}<input name="name" maxlength="32" required autocomplete="nickname"></label>
      <button type="button" id="forget-name">${t.forget}</button>
      <label>${t.code}<input name="code" maxlength="6" autocomplete="off" value="${inviteCode.success ? inviteCode.data : ""}"></label>
      <button name="action" value="create">${t.create}</button>
      <button name="action" value="join">${t.join}</button></form>`;
    if (session) res.setHeader("Set-Cookie", [cookies.header(session), cookies.clearLegacyHeader()]);
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><html lang="${locale}"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t.title}</title>
      <script type="module" src="/local-invites.js"></script>
      <script type="module" src="/local-heartbeat.js"></script>
      <style>body{background:#121722;color:#f5f7fc;font:1rem system-ui;margin:2rem auto;max-width:38rem;padding:1rem}a{color:#bdb2ff}button,input{font:inherit;padding:.7rem;margin:.3rem;border-radius:.4rem}label{display:block}button{cursor:pointer}form{margin:.5rem 0}.result-image,article img{max-width:100%;height:auto}</style></head>
      <body data-heartbeat="${room ? "view" : ""}" data-signature="${room ? viewSignature(room, view) : ""}"
        data-view-key="${view ? `${view.sessionId}:${view.phaseRevision}:${view.phase.phaseKey}` : "lobby"}"
        data-sound-account="${session?.accountId ?? ""}" data-sound-key="${view ? `${view.sessionId}:${view.phaseRevision}` : ""}"
        data-sound-phase="${view?.phase.phaseKey ?? ""}"><main><nav><a href="/play/${locale === "sv" ? "en" : "sv"}${!room && inviteCode.success ? `?code=${inviteCode.data}` : ""}">${t.switch}</a> · <a href="/">${t.back}</a>${process.env.JACKBOX_ACCOUNT_ORIGIN ? ` · <a href="/accounts/${locale}">${accountMessages[locale].title}</a>` : ""}</nav>
      ${room ? `<p id="connection-status" role="status" aria-live="polite" data-lost="${escapeHtml(heartbeatMessages[locale].connectionLost)}"
        data-restored="${escapeHtml(heartbeatMessages[locale].connectionRestored)}" data-phase="${escapeHtml(heartbeatMessages[locale].phaseChanged)}"
        data-confirm="${escapeHtml(heartbeatMessages[locale].reloadUnsaved)}"></p><button id="phase-reload" type="button" hidden>${heartbeatMessages[locale].reloadPhase}</button>` : ""}
      <section>${session?.accountId ? "" : `<label><input id="sound-enabled" type="checkbox">${profileMessages[locale].soundEnabled}</label>`}
        <label>${profileMessages[locale].soundVolume}<input id="sound-volume" type="range" min="0" max="100" value="30"></label></section>
      <h1>${t.title}</h1>${error || ended ? `<p role="alert">${error || accountMessages[locale].gameSessionEnded}</p>` : ""}${content}
      ${session?.accountId ? `<section><a href="/accounts/${locale}">${accountMessages[locale].title}</a>
        ${form("guest", accountMessages[locale].playAsGuest)}</section>` : ""}</main></body></html>`);
    return true;
  };
}

export function configuredLocalPlay(cookies?: LocalSessionCookie) {
  return localPlayHandler(new LocalGameGateway(process.env.JACKBOX_API_URL ?? "http://127.0.0.1:3001"), cookies);
}
