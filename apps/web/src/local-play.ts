import { exhibit, exhibitText, Exhibitions } from "./exhibition.ts";
import { gala, rememberCredits } from "./gala.ts";
import { resultsBoard } from "./results-board.ts";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defaultGalleryQuery, GalleryQuery, RoomCode, type GameView, type Locale, type RoomSnapshot } from "@jackbox/types";
import { PreviewSegment } from "@jackbox/types/drawing";
import { gameDrawingPage } from "./drawing-page.ts";
import { defaultSettings, InvalidSessionError, LocalGameGateway } from "./local-game-gateway.ts";
import { type BrowserSession, LocalSessionCookie } from "./local-session-cookie.ts";
import { avatars, neonCards } from "./neon-cards.ts";
import { hostDrawer } from "./host-drawer.ts";
import { labels as settingsLabels, lobbyControlCommand, lobbyControls } from "./local-lobby-settings.ts";
import { accountMessages, heartbeatMessages, profileMessages } from "../../../modules/localization/index.ts";
import { tunnel } from "./tunnel.ts";
const arrivalStyles = ["tunnel.css","arrival.css"].map(file=>readFileSync(new URL(file,import.meta.url),"utf8")).join("\n");

const playStyles = ["local-play.css", "neon-shell.css", "neon-lobby.css", "neon-views.css", "arena.css", "voting.css", "results.css", "gala.css", "exhibition.css", "neon-cards.css", "host-drawer.css"]
  .map((file) => readFileSync(new URL(file, import.meta.url), "utf8")).join("\n");
const interfaceLabels = {
  sv: { inviteTitle: "Bjud in spelare", actions: "Dina åtgärder", choose:"Välj din avatar", or:"eller", pause:"Pausa rörelse", prev:"Föregående avatar", next:"Nästa avatar",
    sound: "Spelljud", navigation: "Navigering", sections: "Snabblänkar", settings: "Spelinställningar", hostTools: "Värdverktyg", stage: "Spelfas", readyConfirmed: "Du är redo" },
  en: { inviteTitle: "Invite players", actions: "Your actions", choose:"Choose your avatar", or:"or", pause:"Pause motion", prev:"Previous avatar", next:"Next avatar",
    sound: "Game sound", navigation: "Navigation", sections: "Quick links", settings: "Game settings", hostTools: "Host tools", stage: "Game phase", readyConfirmed: "You are ready" },
} as const;

export const localPlayLabels = {
  sv: { title: "Lokalt spelrum", name: "Smeknamn", code: "Rumskod", create: "Skapa rum", join: "Gå med",
    invite: "Inbjudningslänk", copy: "Kopiera länk", copied: "Länken kopierad", selectLink: "Markera och kopiera länken", forget: "Glöm smeknamn",
    active: "Spelare", spectators: "Åskådare", connected: "Ansluten", disconnected: "Frånkopplad", you: "Du",
    startHint: "Alla aktiva spelare måste vara redo innan start kan bekräftas.",
    ready: "Redo", unready: "Inte redo", start: "Bekräfta start", refresh: "Uppdatera", leave: "Lämna rum", leaveLobby: "Lämna lobbyn",
    players: "Deltagare", host: "Värd", confirmed: "Start bekräftad", waiting: "Väntar", waitingForHost: "Väntar på att värden öppnar lobbyn.", error: "Åtgärden misslyckades. Uppdatera och försök igen.",
    phase: "Spelfas", switch: "English", back: "Till startsidan", offline: "Den lokala servern är inte tillgänglig." },
  en: { title: "Local game room", name: "Nickname", code: "Room code", create: "Create room", join: "Join",
    invite: "Invitation link", copy: "Copy link", copied: "Link copied", selectLink: "Select and copy the link", forget: "Forget nickname",
    active: "Players", spectators: "Spectators", connected: "Connected", disconnected: "Disconnected", you: "You",
    startHint: "All active players must be ready before confirming the start.",
    ready: "Ready", unready: "Not ready", start: "Confirm start", refresh: "Refresh", leave: "Leave room", leaveLobby: "Leave lobby",
    players: "Participants", host: "Host", confirmed: "Start confirmed", waiting: "Waiting", waitingForHost: "Waiting for the host to open the lobby.", error: "Action failed. Refresh and try again.",
    phase: "Game phase", switch: "Svenska", back: "Back to home", offline: "The local server is unavailable." },
} as const;

const gameLabels = {
  sv: { choose: "Välj motiv", custom: "Eget motiv", vote: "Betygsätt", advance: "Gå vidare",
    pause: "Pausa", resume: "Fortsätt", finish: "Avsluta spel", draw: "Rita", describe: "Beskriv",
    promptSelect: "Motivval", voting: "Röstning", reveal: "Avslöjande", roundResults: "Rundresultat",
    finalResults: "Slutresultat", awards: "Kvällens priser", gallery: "Galleri", relayReveal: "Stafettvisning",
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
const blindLabels = {
  sv: { round: "Ritomgång", submitted: "Inlämnade", done: "Din teckning är inlämnad.",
    received: "Du har fått en ny teckning. Vad tror du att det här ska bli? Rita vidare!",
    secret: "Välj ditt hemliga motiv", hint: "De andra får se det först vid slutet.",
    waiting: "Motivet är valt. Vänta på att alla ska börja rita.",
    chain: "Teckning", original: "Ursprungligt motiv", contributor: "Bidrag av",
    final: "Färdig teckning", previous: "Föregående steg", next: "Nästa steg",
    replay: "Visa från början", pause: "Pausa visningen", play: "Fortsätt visningen",
    vote: "Rösta på den roligaste eller bästa färdiga teckningen." },
  en: { round: "Drawing round", submitted: "Submitted", done: "Your drawing has been submitted.",
    received: "You have received a new drawing. What do you think it will become? Keep drawing!",
    secret: "Choose your secret prompt", hint: "Everyone else will see it at the end.",
    waiting: "Your prompt is chosen. Wait for everyone to start drawing.",
    chain: "Drawing", original: "Original prompt", contributor: "Contribution by",
    final: "Finished drawing", previous: "Previous step", next: "Next step",
    replay: "Replay from start", pause: "Pause presentation", play: "Resume presentation",
    vote: "Vote for the funniest or best finished drawing." },
} as const;

const presentationLabels = {
  sv: { points: "Poäng", rank: "Placering", missing: "Ingen bild", next: "Nästa sida", previous: "Föregående sida",
    page: "Sida", rematch: "Tillbaka till lobby", instruction: "Instruktion", vote: "Rösta",
    before: "Före", after: "Efter", reaction: "Reaktion", submit: "Skicka", described: "Beskrivningen är skickad. Vänta på nästa ritfas.", award: "Pris", download: "Hämta hela galleriet som ZIP", png: "Hämta PNG" },
  en: { points: "Points", rank: "Rank", missing: "No drawing", next: "Next page", previous: "Previous page",
    page: "Page", rematch: "Return to lobby", instruction: "Instruction", vote: "Vote",
    before: "Before", after: "After", reaction: "Reaction", submit: "Send", described: "Description sent. Waiting for the drawing phase.", award: "Award", download: "Download full gallery as ZIP", png: "Download PNG" },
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
function viewSignature(done: ReadonlySet<string>, room: RoomSnapshot, view: GameView | undefined, choices: ReadonlyMap<string,string>) {
  return createHash("sha256").update(JSON.stringify([
    [...done],
    !view && !room.activeSessionSummary ? room.players.map(p => choices.get(p.playerId)) : null,
    { ...room, serverTimeMs: 0 }, view ? { ...view, serverTimeMs: 0,
      phase: view.phase.phaseKey === "relayReveal" ? { ...view.phase, playback: undefined } : view.phase } : null,
  ])).digest("hex");
}

export function localPlayHandler(gateway: LocalGameGateway, cookies = new LocalSessionCookie(process.env.JACKBOX_WEB_SECRET)) {
  // Cosmetic state only, isolated per local web server and room.
  const picks = new Map<string, Map<string,string>>();
  const choices = (room: RoomSnapshot) => picks.get(room.roomId) ?? new Map<string,string>();
  function chooseAvatar(room:RoomSnapshot,id:string,name:string){
    const current = choices(room);
    for (const key of current.keys()) if (!room.players.some(p => p.playerId === key)) current.delete(key);
    current.set(id, name);
    picks.delete(room.roomId);
    picks.set(room.roomId, current);
    if (picks.size > 512) picks.delete(picks.keys().next().value ?? "");
  }
  // Display only. Never infer completion from an absent drawing or expose its contents.
  const receipts = new Map<string, Set<string>>();
  function completed(view?: GameView) {
    if (!view) return new Set<string>();
    const key = [view.sessionId, view.phaseRevision, view.phase.phaseKey].join(":");
    let ids = receipts.get(key);
    if (!ids) {
      ids = new Set<string>();
      receipts.set(key, ids);
      if (receipts.size > 1024) receipts.delete(receipts.keys().next().value ?? "");
    }
    return ids;
  }
  // Short-lived presentation events, scoped to one game and drawing. No voter or rating in bursts.
  const bursts = new Map<string, { id: number; icon: string; at: number }[]>();
  let sequence = 0;
  const icons = { heart:"❤️", laugh:"😂", surprise:"😮", creative:"💡", like:"👍", dislike:"👎", disaster:"🌪️", art:"🎨" };
  function recent(key: string) {
    return (bursts.get(key) ?? []).filter(event => Date.now() - event.at < 5000);
  }
  const exhibitions = new Exhibitions();
  const credits = new Map<string, Map<string,string[]>>();
  async function currentView(session: BrowserSession, room: RoomSnapshot) {
    const activeId = room.activeSessionSummary?.sessionId;
    if (session.lastSessionId && session.lastSessionId !== activeId && session.lastSessionId !== session.dismissedSessionId) {
      try {
        const previous = await gateway.session(session.token, session.lastSessionId);
        if (previous.phase.phaseKey === "gallery") return previous;
      } catch (error) {
        if (!(error instanceof Error) || error.message !== "denied") throw error;
      }
    }
    if (!activeId || activeId === session.dismissedSessionId) return undefined;
    const view = await gateway.session(session.token, activeId);
    if (view.phase.phaseKey === "awards") exhibitions.get(activeId).awards = view.phase.presentation ?? [];
    if (["roundResults","reveal","relayReveal"].includes(view.phase.phaseKey)) {
      const known = credits.get(activeId) ?? new Map<string,string[]>();
      rememberCredits(view,known);
      credits.set(activeId,known);
      if (credits.size > 128) credits.delete(credits.keys().next().value ?? "");
    }
    return view;
  }
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method === "GET" && req.url && /^\/avatars\/(arena|robert|maria|jocke|linda|dan|andreas)\.png$/.test(req.url)) {
      const asset = await readFile(new URL(req.url.slice(1), import.meta.url)).catch(() => null);
      if (!asset) { res.writeHead(404).end(); return true; }
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600" })
        .end(asset);
      return true;
    }
    if (req.url === "/play/api/relay-playback") {
      res.setHeader("Cache-Control", "no-store");
      try {
        const session = cookies.decode(req.headers.cookie);
        if (req.method !== "POST" || !session?.roomId || req.headers["x-jackbox-csrf"] !== session.csrf ||
          (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)) throw Error("denied");
        let body = "";
        for await (const chunk of req) {
          body += String(chunk);
          if (Buffer.byteLength(body) > 1024) throw Error("invalid");
        }
        const input = JSON.parse(body) as { revision?: unknown; index?: unknown; playing?: unknown; previousIndex?: unknown; previousPlaying?: unknown };
        const room = await gateway.room(session.token, session.roomId);
        const id = room.activeSessionSummary?.sessionId;
        if (!id) throw Error("denied");
        const view = await gateway.session(session.token, id);
        if (view.phase.phaseKey !== "relayReveal" || !view.phase.playback || !view.ownPermissions.includes("admin") ||
          view.phaseRevision !== input.revision || view.phase.playback.index !== input.previousIndex ||
          view.phase.playback.playing !== input.previousPlaying) throw Error("conflict");
        const command = gateway.command({ kind: "setRelayPlayback", roomId: room.roomId, sessionId: id,
          expectedPhaseRevision: view.phaseRevision, payload: { index: input.index, playing: input.playing } });
        await gateway.send(session.token, command as Parameters<LocalGameGateway["send"]>[1]);
        const updated = await gateway.session(session.token, id);
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(
          updated.phase.phaseKey === "relayReveal" ? updated.phase.playback : null));
      } catch { res.writeHead(409).end(); }
      return true;
    }
    if (req.url === "/play/api/activity") {
      res.setHeader("Cache-Control", "no-store");
      try {
        const session = cookies.decode(req.headers.cookie);
        if (req.method !== "POST" || !session?.roomId || req.headers["x-jackbox-csrf"] !== session.csrf ||
          (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)) throw Error("denied");
        await gateway.send(session.token, gateway.command({ kind: "activity", roomId: session.roomId, payload: {} }) as
          Parameters<LocalGameGateway["send"]>[1]);
        res.writeHead(204).end();
      } catch { res.writeHead(403).end(); }
      return true;
    }
    if (req.url === "/play/api/gallery.zip") {
      res.setHeader("Cache-Control", "no-store");
      try {
        const session = cookies.decode(req.headers.cookie);
        if (req.method !== "GET" || !session?.roomId || Date.now() - session.touched > 86_400_000) throw Error("denied");
        const room = await gateway.room(session.token, session.roomId);
        const sessionId = session.lastSessionId ?? room.activeSessionSummary?.sessionId;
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
        const view = await currentView(session, room);
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
          feedback: view?.phase.phaseKey === "gallery" ? exhibitions.feedback(view.sessionId,session.playerId ?? "") : undefined,
          signature: viewSignature(completed(view), room, view, choices(room)), phaseRevision: view?.phaseRevision ?? null, sessionId: view?.sessionId ?? null,
          viewKey: view ? `${view.sessionId}:${view.phaseRevision}:${view.phase.phaseKey}` : "lobby",
          canDraw: view?.phase.phaseKey === "draw" && !!view.phase.drawingId && !view.clock.paused,
          blindRelay: view && (view.phase.phaseKey === "draw" || view.phase.phaseKey === "promptSelect")
            ? view.phase.blindRelay ?? null : null,
          relayPlayback: view?.phase.phaseKey === "relayReveal" ? view.phase.playback ?? null : null,
          ballot: view && (view.phase.phaseKey === "voting" || view.phase.phaseKey === "reveal") ? {
            canVote: view.phase.phaseKey === "voting" && view.phase.canVote,
            voters: [...completed(view)], bursts: recent(view.sessionId + view.phase.drawingId),
            reactions: view.phase.reactions, ownReactions: view.phase.ownReactions } : null,
          roundReady: view?.phase.phaseKey === "roundResults" ? view.phase.ready : null,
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
        if (imageRoute && req.method === "GET") {
          const bytes = await gateway.image(session.token, imageRoute[1] ?? "");
          res.writeHead(200, { "content-type": "image/png", "x-content-type-options": "nosniff" }).end(bytes);
          return true;
        }
        const room = await gateway.room(session.token, session.roomId);
        const sessionId = room.activeSessionSummary?.sessionId;
        if (!sessionId) throw new Error("denied");
        const view = await gateway.session(session.token, sessionId);
        if (drawPage && req.method === "GET" && view.phase.phaseKey === "draw" && view.phase.drawingId) {
          const drawingId = view.phase.drawingId;
          await gateway.writeDrawing(session.token, drawingId, {
            sessionId, commandId: randomUUID(), expectedPhaseRevision: view.phaseRevision,
          });
          const nonce = randomBytes(18).toString("base64");
          const locale = drawPage[1] === "en" ? "en" : "sv";
          const g = gameLabels[locale];
          res.setHeader("Content-Security-Policy", `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'`);
          res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(gameDrawingPage(locale, nonce, {
            drawingId, csrf: session.csrf, phaseRevision: view.phaseRevision, sessionId,
            prompt: view.phase.prompt, submitLabel: g.submit, backLabel: localPlayLabels[locale].back, leaveLabel: localPlayLabels[locale].leaveLobby,
            saved: g.saved, saving: g.saving, failed: g.failed, clock: view.clock, serverTimeMs: view.serverTimeMs,
            ...(view.phase.blindRelay ? { blindRelay: {
              ...view.phase.blindRelay, instruction: view.phase.blindRelay.round > 1
                ? blindLabels[locale].received : view.phase.prompt,
            } } : {}),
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
            if (session.playerId) completed(view).add(session.playerId);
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
        if (action === "gallery-feedback" && session.roomId && session.playerId) {
          const room = await gateway.room(session.token,session.roomId);
          const view = await currentView(session,room);
          if (!view || view.sessionId !== fields.get("session") || !exhibitions.react(view,room,session.playerId,fields.get("key") ?? "")) {
            res.writeHead(403).end(); return true;
          }
          res.writeHead(200,{"content-type":"application/json"}).end(JSON.stringify(exhibitions.feedback(view.sessionId,session.playerId)));
          return true;
        }
        if (action === "avatar" && session.roomId && session.playerId) {
          const name = fields.get("avatar") ?? "";
          if (!avatars.includes(name)) { res.writeHead(400).end(); return true; }
          const room = await gateway.room(session.token, session.roomId);
          const id = session.playerId;
          if (room.activeSessionSummary || !room.players.some(p => p.playerId === id && p.role === "active")) {
            res.writeHead(403).end(); return true;
          }
          chooseAvatar(room,id,name);
        } else if (action === "guest" && session.accountId) {
          session = { token: await gateway.guest(), csrf: randomBytes(32).toString("hex"), touched: Date.now() };
        } else if (action === "create" || action === "join") {
          const avatar = fields.get("avatar");
          if (avatar && !avatars.includes(avatar)) {res.writeHead(400).end();return true;}
          const nickname = fields.get("name") ?? "";
          const command = gateway.command(action === "create"
            ? { kind: "createRoom", payload: { nickname, settings: defaultSettings(locale) } }
            : { kind: "join", payload: { nickname, code: (fields.get("code") ?? "").trim().toUpperCase() } });
          const enter = (token: string) => gateway.enter(token, command as Parameters<LocalGameGateway["enter"]>[1]);
          let joined: Awaited<ReturnType<typeof enter>>;
          try {
            joined = await enter(session.token);
          } catch (cause) {
            // The API rejects invalid credentials before processing the command.
            if (!(cause instanceof InvalidSessionError) || action !== "create" || session.accountId) throw cause;
            session = { token: await gateway.guest(), csrf: randomBytes(32).toString("hex"), touched: Date.now() };
            joined = await enter(session.token);
          }
          session.roomId = joined.room.roomId; session.playerId = joined.playerId;
          if(avatar) chooseAvatar(joined.room,joined.playerId,avatar);
          delete session.lastSessionId; delete session.dismissedSessionId;
        } else if (["settings", "role", "kick", "transfer", "lock", "unlock"].includes(action ?? "") && session.roomId) {
          const room = await gateway.room(session.token, session.roomId);
          await gateway.send(session.token, gateway.command(lobbyControlCommand(fields, room)) as Parameters<LocalGameGateway["send"]>[1]);
        } else if (action === "leave" && session.roomId) {
          await gateway.send(session.token, gateway.command({ kind: "leave", roomId: session.roomId, payload: {} }) as Parameters<LocalGameGateway["send"]>[1]);
          delete session.roomId; delete session.playerId; delete session.lastSessionId; delete session.dismissedSessionId;
        } else if (action === "gallery-return" && session.roomId) {
          const room = await gateway.room(session.token, session.roomId);
          const view = await currentView(session, room);
          if (view?.phase.phaseKey !== "gallery" || fields.get("session") !== view.sessionId) throw Error("conflict");
          if (room.hostPlayerId === session.playerId && room.activeSessionSummary?.sessionId === view.sessionId) {
            const response = await gateway.send(session.token, gateway.command({ kind: "rematch", roomId: room.roomId,
              sessionId: view.sessionId, expectedPhaseRevision: view.phaseRevision, payload: {} }) as Parameters<LocalGameGateway["send"]>[1]);
            if (!response.ok) throw Error("conflict");
          }
          session.dismissedSessionId = view.sessionId;
          delete session.lastSessionId;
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
          const id = (action === "game-page" || action === "game-query") && session.lastSessionId
            ? session.lastSessionId : room.activeSessionSummary?.sessionId;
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
            : action === "game-relay-vote" && view.phase.phaseKey === "finalVote"
            ? { ...common, kind: "relayVote", payload: { chainId: value } }
            : action === "game-ready" ? { ...common, kind: "presentationReady", payload: {} }
            : action === "game-advance" ? { ...common, kind: "advance", payload: {} }
            : action === "game-pause" ? { ...common, kind: "pause", payload: {} }
            : action === "game-resume" ? { ...common, kind: "resume", payload: {} }
            : action === "game-finish" ? { ...common, kind: "finishSession", payload: {} }
            : action === "game-describe" ? { ...common, kind: "describe",
              payload: { chainId: value, instruction: fields.get("instruction") ?? "" } }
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
          const receipt = await gateway.send(session.token, gateway.command(command) as Parameters<LocalGameGateway["send"]>[1]);
          if (!receipt.ok) throw new Error("denied");
          if (session.playerId && ["game-prompt","game-custom","game-describe","game-vote"].includes(action)) completed(view).add(session.playerId);
          const ballot = view.phase;
          if (ballot.phaseKey === "voting" || ballot.phaseKey === "reveal") {
            if (action === "game-reaction") {
              const type = ballot.reactions?.find(item => value === ballot.drawingId + "|" + item.type)?.type;
              if (type && !ballot.ownReactions?.includes(type)) {
                const key = view.sessionId + ballot.drawingId;
                const events = recent(key).slice(-47);
                events.push({ id: ++sequence, icon: icons[type], at: Date.now() });
                bursts.delete(key);
                bursts.set(key, events);
                if (bursts.size > 128) bursts.delete(bursts.keys().next().value ?? "");
              }
            }
            if (req.headers["x-arena"] === "1" && (action === "game-vote" || action === "game-reaction")) {
              res.setHeader("Set-Cookie", cookies.header(session));
              res.writeHead(204).end(); return true;
            }
          }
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
        view = await currentView(session, room);
        if (view) session.lastSessionId = view.sessionId;
      } catch (cause) {
        const denied = cause instanceof Error && cause.message === "denied";
        if (req.method === "GET" && !room && !session.accountId && denied) {
          // A saved room can outlive either the API guest or the membership.
          // Never re-enter a denied room or discard a session on transport errors.
          if (cause instanceof InvalidSessionError) {
            try {
              session = { token: await gateway.guest(), csrf: randomBytes(32).toString("hex"), touched: Date.now() };
            } catch {
              error = t.offline;
            }
          } else {
            delete session.roomId;
            delete session.playerId;
            delete session.lastSessionId;
            delete session.dismissedSessionId;
          }
        } else {
          error = session.accountId && denied ? accountMessages[locale].sessionExpired : t.error;
        }
      }
    }
    if (req.method === "GET" && !error && view?.phase.phaseKey === "draw" && view.phase.drawingId && !view.clock.paused) {
      if (session) res.setHeader("Set-Cookie", [cookies.header(session), cookies.clearLegacyHeader()]);
      res.writeHead(303, { Location: `/play/draw/${locale}` }).end();
      return true;
    }
    const csrf = `<input type="hidden" name="csrf" value="${session?.csrf ?? ""}">`;
    const form = (action: string, label: string, disabled = false) => `<form method="post">${csrf}<button name="action" value="${action}"${action === "start" ? ' aria-describedby="start-hint"' : ""}${disabled ? " disabled" : ""}>${label}</button></form>`;
    const g = gameLabels[locale];
    const gameForm = (action: string, label: string, value = "", aria = "") =>
      `<form method="post">${csrf}<input type="hidden" name="revision" value="${view?.phaseRevision ?? 0}">
      <button name="action" value="game-${action}"${aria ? ` aria-label="${escapeHtml(aria)}"` : ""}>${escapeHtml(label)}</button>
      <input type="hidden" name="value" value="${escapeHtml(value)}"></form>`;
    const galleryReturn = () => `<form method="post">${csrf}<input type="hidden" name="session" value="${view?.sessionId ?? ""}">
      <button name="action" value="gallery-return">${me?.isHost ? exhibitText[locale].again : presentationLabels[locale].rematch}</button></form>`;
    const stage = {
      sv: { choose: "Välj ditt motiv", wait: "Väntar på övriga spelare", chosen: "Valda motiv", done: "Klar", selecting: "väljer motiv" },
      en: { choose: "Choose your prompt", wait: "Waiting for other players", chosen: "Prompts chosen", done: "Done", selecting: "is choosing a prompt" },
    }[locale];
    function gameContent(current: GameView) {
      const p = current.phase;
      const l = presentationLabels[locale];
      const b = blindLabels[locale];
      const blind = room?.settings.gameKey === "drawing-relay" && room.settings.relaySettings?.mode === "blind";
      const r = reactionLabels[locale];
      const player = (id: string) => escapeHtml(room?.players.find((entry) => entry.playerId === id)?.nickname ?? id);
      const image = (ref: string | null) => ref ? `<img class="result-image" loading="lazy" src="/play/api/images/${ref}" alt="">` : `<p>${l.missing}</p>`;
      const points = (value: number | null) => value === null ? "" : ` · ${l.points}: ${new Intl.NumberFormat(locale).format(value)}`;
      const title = p.phaseKey === "draw" ? g.draw : p.phaseKey === "describe" ? g.describe : g[p.phaseKey];
      const choosing = p.phaseKey === "promptSelect" && p.selection.kind === "choosing";
      const finished = p.phaseKey === "draw" && (p.blindRelay?.ownSubmitted || completed(current).has(session?.playerId ?? ""));
      let html = `<h2 id="game-phase" tabindex="-1" aria-label="${t.phase}: ${title}">${choosing ? (blind ? b.secret : stage.choose) : finished ? stage.wait : title}</h2>`;
      if (p.phaseKey === "gallery") html += galleryReturn();
      if (current.clock.paused || current.clock.deadlineMs !== null) {
        const clock = current.clock;
        html += `<p id="game-clock" data-server-time="${current.serverTimeMs}"
          data-deadline="${clock.paused ? "" : clock.deadlineMs ?? ""}"
          data-remaining="${clock.paused ? clock.pausedRemainingMs ?? "" : ""}"
          data-label="${g.timeLeft}" data-paused="${g.paused}"></p>`;
      }
      if (p.phaseKey === "promptSelect" && p.selection.kind === "choosing") {
        if (blind) html += `<p>${b.hint}</p>`;
        html += `<div class="motifs">${p.selection.options.map((option) => gameForm("prompt", option[locale], option.id)).join("")}</div>`;
        if (room?.settings.customPromptEnabled) html += `<form method="post">${csrf}<input type="hidden" name="revision" value="${current.phaseRevision}">
          <label>${g.custom}<input name="value" maxlength="200" required></label>
          <button name="action" value="game-custom">${g.choose}</button></form>`;
      }
      if (!blind && p.phaseKey === "promptSelect" && p.selection.kind === "waiting") html += `<p role="status">${player(p.selection.chooserId)} ${stage.selecting}…</p>`;
      if (blind && p.phaseKey === "promptSelect" && p.selection.kind !== "choosing")
        html += `<p role="status">${b.waiting}</p>`;
      if (blind && (p.phaseKey === "draw" || p.phaseKey === "promptSelect") && p.blindRelay) {
        const status = p.blindRelay;
        html += `<p class="relay-progress" role="status">${b.round} ${status.round} / ${status.total}
          · ${p.phaseKey === "draw" ? b.submitted : stage.chosen} ${status.submittedCount} / ${status.playerCount}</p>`;
      }
      if (p.phaseKey === "draw") {
        if (!p.blindRelay && !(room?.settings.gameKey === "drawing-relay" && room.settings.relaySettings?.mode === "shared")) {
          const count = active.filter(p => completed(current).has(p.playerId)).length;
          html += `<p class="relay-progress">${b.submitted} ${count} / ${active.length}</p>`;
        }
        if (finished) html += `<p class="sent" role="status">✓ ${b.done}</p>`;
        html += `<p>${blind && p.blindRelay && p.blindRelay.round > 1 ? b.received : escapeHtml(p.prompt)}</p>` +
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
      if (p.phaseKey === "describe" && !p.assignment && current.ownPermissions.includes("describe"))
        html += `<p role="status">${l.described}</p>`;
      if (p.phaseKey === "voting" || p.phaseKey === "reveal") {
        const copy = {
          sv: { rate: "Sätt ditt betyg", sent: "Din röst är registrerad", voted: "Har röstat" },
          en: { rate: "Rate this drawing", sent: "Vote recorded", voted: "Has voted" },
        }[locale];
        const voters = completed(current);
        const picks = room && choices(room);
        html += `<div class="showtime" data-cursor="${sequence}" data-error="${t.error}">
          <h3>${escapeHtml(p.prompt)}</h3>
          <div class="show-floor">
            <div class="cheers" aria-label="${l.reaction}">${(p.reactions ?? []).map(({type,count}) => {
              const label = r[type];
              const icon = `<span aria-hidden="true">${icons[type]}</span><small>${count}</small>`;
              return `<div data-reaction-type="${type}">${p.canReact ?
                `<form method="post">${csrf}<input type="hidden" name="revision" value="${current.phaseRevision}">
                 <input type="hidden" name="value" value="${p.drawingId}|${type}">
                 <button name="action" value="game-reaction" title="${label}" aria-label="${label}" aria-pressed="${!!p.ownReactions?.includes(type)}">${icon}</button></form>`
                : `<span title="${label}">${icon}</span>`}</div>`;
            }).join("")}</div>
            <div class="show-art"><img src="/play/api/images/${p.imageRef}" alt="${escapeHtml(p.prompt)}"></div>
            <div id="players" class="audience" data-many="${active.length > 6}" aria-label="${t.active}">${active.map((person,i) =>
              `<div data-voter="${person.playerId}" title="${escapeHtml(person.nickname)}">
                <img alt="${escapeHtml(person.nickname)}" src="/avatars/${picks?.get(person.playerId) ?? avatars[i%avatars.length]}.png">
                <b aria-label="${copy.voted}"${voters.has(person.playerId) ? "" : " hidden"}>✓</b></div>`).join("")}</div>
          </div>`;
        if (p.phaseKey === "voting") {
          if (p.canVote) html += `<div data-vote-controls><h4>${copy.rate}</h4><div class="score-keys">${Array.from({length:10},(_,i) =>
            gameForm("vote", String(i+1), String(i+1), `${g.vote} ${i+1}`)).join("")}</div></div>`;
          html += `<p data-vote-sent role="status"${session?.playerId && voters.has(session.playerId) ? "" : " hidden"}>✓ ${copy.sent}</p>`;
        } else {
          html += `<p class="winner">${player(p.authorId)}${p.score.count ? points(p.score.sum / p.score.count) : ""}</p>`;
        }
        html += "</div>";
      }
      if ((p.phaseKey === "roundResults" || p.phaseKey === "finalResults") && room) {
        html += resultsBoard(p, active, choices(room), locale, player);
      }
      if (p.phaseKey === "roundResults" && p.ready) {
        html += `<p>${localPlayLabels[locale].ready}: <span data-ready-count>${p.ready.count} / ${p.ready.total}</span></p>`;
        if (p.ready.canReady) html += p.ready.ownReady
          ? `<p>${interfaceLabels[locale].readyConfirmed}</p>` : gameForm("ready", localPlayLabels[locale].ready);
      }
      if (p.phaseKey === "awards" && room) html += gala(p,locale,active,choices(room),credits.get(current.sessionId) ?? new Map(),player);
      if (p.phaseKey === "finalVote" && p.presentation) {
        if (blind) html += `<p>${b.vote}</p>`;
        html += p.presentation.choices.map((choice, index) => `<article><h3>${b.chain} ${index + 1}</h3>
          ${image(choice.imageRef)}${p.presentation?.selectedChainId === choice.chainId
            ? `<p role="status">${l.vote} ✓</p>`
            : gameForm("relay-vote", l.vote, choice.chainId)}</article>`).join("");
      }
      if (p.phaseKey === "gallery" && p.presentation) {
        const gallery = p.presentation;
        html += `<a class="art-zip" href="/play/api/gallery.zip" download>${l.download}</a>`;
        {
          const q = gallery.query ?? defaultGalleryQuery;
          const f = galleryLabels[locale];
          const select = (name: string, label: string, options: readonly (readonly [string, string])[], selected: string) =>
            `<label>${label}<select name="${name}">${options.map(([value, text]) =>
              `<option value="${escapeHtml(value)}"${value === selected ? " selected" : ""}>${escapeHtml(text)}</option>`).join("")}</select></label>`;
          html += `<form class="art-query" method="post">${csrf}<input type="hidden" name="revision" value="${current.phaseRevision}">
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
        html += exhibit(gallery,room?.settings.reactionTypes ?? [],locale,session?.playerId ?? "",active,room ? choices(room) : new Map(),exhibitions.get(current.sessionId),icons,r,escapeHtml,l);
        if (gallery.pageCount>1) html += `<p>${l.page} ${gallery.page + 1} / ${gallery.pageCount}</p>`;
        if (gallery.page > 0) html += gameForm("page", l.previous, String(gallery.page - 1));
        if (gallery.page + 1 < gallery.pageCount) html += gameForm("page", l.next, String(gallery.page + 1));
      }
      if (p.phaseKey === "relayReveal" && p.presentation && blind) {
        const chains = [...new Set(p.presentation.steps.map((step) => step.chainId))];
        const slides = chains.flatMap((chainId, index) => {
          const steps = p.presentation?.steps.filter((step) => step.chainId === chainId)
            .sort((a, b) => a.step - b.step) ?? [];
          const first = steps[0];
          if (!first) return [];
          const heading = `${b.chain} ${index + 1} / ${chains.length}`;
          const intro = `<article data-relay-slide><h3>${heading}</h3><p>${b.original}: ${escapeHtml(first.instruction ?? l.missing)}</p>
            <p>${player(first.describerId)}</p></article>`;
          const contributions = steps.map((step) => `<article data-relay-slide><h3>${heading} · ${b.round} ${step.step + 1}</h3>
            <p>${b.contributor}: ${player(step.drawerId)}</p>${image(step.after ?? step.before)}</article>`);
          const last = [...steps].reverse().find((step) => step.after);
          const reactions = last?.drawingId ? (room?.settings.reactionTypes ?? []).map((type) => {
            const count = last.reactions?.find((r) => r.type === type)?.count ?? 0;
            const label = `${l.reaction}: ${r[type]} (${count})${last.ownReactions?.includes(type) ? " ✓" : ""}`;
            return last.canReact ? gameForm("reaction", label, `${last.drawingId}|${type}`) : `<span>${escapeHtml(label)}</span>`;
          }).join("") : "";
          return [intro, ...contributions, `<article data-relay-slide><h3>${heading} · ${b.final}</h3>
            ${image(last?.after ?? null)}${reactions}</article>`];
        });
        html += `<section class="blind-presentation" data-relay-presentation data-pause="${b.pause}" data-play="${b.play}"
          data-index="${p.playback?.index ?? 0}" data-playing="${p.playback?.playing ?? false}"
          data-revision="${current.phaseRevision}" data-host="${current.ownPermissions.includes("admin")}">
          <div class="relay-slides">${slides.join("")}</div><div class="relay-controls" hidden>
          ${current.ownPermissions.includes("admin") ? `
          <button type="button" data-slide-action="previous">${b.previous}</button>
          <button type="button" data-slide-action="toggle">${b.pause}</button>
          <button type="button" data-slide-action="next">${b.next}</button>
          <button type="button" data-slide-action="replay">${b.replay}</button>` : ""}
          <span data-slide-count role="status" aria-live="polite"></span></div></section>`;
      }
      if (p.phaseKey === "relayReveal" && p.presentation && !blind) {
        html += p.presentation.steps.map((step) => `<article><h3>${step.step + 1} · ${player(step.drawerId)}</h3>
          <p>${l.instruction}: ${escapeHtml(step.instruction ?? l.missing)}</p>
          <p>${l.before}</p>${image(step.before)}<p>${l.after}</p>${image(step.after)}
          ${step.drawingId ? (room?.settings.reactionTypes ?? []).map((type) => {
            const count = step.reactions?.find((r) => r.type === type)?.count ?? 0;
            const label = `${l.reaction}: ${r[type]} (${count})${step.ownReactions?.includes(type) ? " ✓" : ""}`;
            return step.canReact ? gameForm("reaction", label, `${step.drawingId}|${type}`) : `<span>${escapeHtml(label)}</span>`;
          }).join("") : ""}</article>`).join("");
      }
      if (current.ownPermissions.includes("admin")) {
        html += current.clock.paused ? gameForm("resume", g.resume) : gameForm("pause", g.pause);
        if (p.phaseKey !== "gallery" && (current.clock.paused || (!current.clock.deadlineMs && p.phaseKey !== "roundResults"))) html += gameForm("advance", g.advance);
        if (p.phaseKey === "roundResults" && room?.settings.roundsPolicy === "open") html += gameForm("finish", g.finish);
      }
      return html;
    }
    const me = room?.players.find((p) => p.playerId === session?.playerId);
    const ui = interfaceLabels[locale];
    const active = room?.players.filter((p) => p.role === "active") ?? [];
    const canConfirm = active.length >= 2 && active.every((p) => p.connected && p.ready);
    const playerList = (role: "active" | "spectator") => {
      const players = room?.players.filter((p) => p.role === role) ?? [];
      if (!players.length) return "";
      return `<section id="${role === "active" ? "players" : "spectators"}" class="play-card player-list"><h2>${role === "active" ? t.active : t.spectators}</h2><ul>${players.map((p) =>
        `<li><div><strong>${escapeHtml(p.nickname)}</strong>${p.isHost ? `<span class="player-tag">${t.host}</span>` : ""}${p.afk ? '<span class="player-tag">AFK</span>' : ""}${p.playerId === me?.playerId ? `<span class="player-tag">${t.you}</span>` : ""}</div>
        <div class="player-status"><span data-connected="${p.connected}">${p.connected ? t.connected : t.disconnected}</span><span>${p.startConfirmed ? t.confirmed : p.ready ? t.ready : t.waiting}</span></div></li>`).join("")}</ul></section>`;
    };
    const arena = room && !view && !room.activeSessionSummary;
    const l = settingsLabels[locale];
    const settings = room?.settings;
    const rounds = settings?.roundsPolicy;
    function gamePlayers(current: GameView, snapshot: RoomSnapshot) {
      const phase = current.phase;
      const done = completed(current);
      const picks = choices(snapshot);
      const tracking = phase.phaseKey === "draw" || phase.phaseKey === "describe" || phase.phaseKey === "promptSelect";
      const progress = phase.phaseKey === "draw" || phase.phaseKey === "promptSelect" ? phase.blindRelay : undefined;
      return `<section class="phase-players" id="players" aria-label="${t.active}">${active.map((p,i) => {
        const ready = tracking && (done.has(p.playerId) || (p.playerId === me?.playerId && progress?.ownSubmitted));
        return `<div data-done="${!!ready}"><img alt="" src="/avatars/${picks.get(p.playerId) ?? avatars[i % avatars.length]}.png">
          <span>${p.isHost ? "♛ " : ""}${escapeHtml(p.nickname)}${p.playerId === me?.playerId ? " (" + t.you + ")" : ""}</span>
          ${ready ? `<b aria-label="${stage.done}">✓</b>` : ""}${!p.connected ? t.disconnected : p.afk ? "AFK" : ""}</div>`;
      }).join("")}</section>`;
    }
    const saved = req.headers.cookie?.match(/(?:^|;\s*)nnAvatar=([a-z]+)(?:;|$)/)?.[1];
    const selected = saved && avatars.includes(saved) ? saved : avatars[0];
    const content = room ? `
      <section class="room-banner">
        <div class="room-code"><span>${t.code}</span><h2${view ? "" : ' id="game-phase" tabindex="-1"'}>${escapeHtml(room.code)}</h2></div>
        <div class="invite-panel"><h2>${ui.inviteTitle}</h2><div class="invite-controls">
          <label><span>${t.invite}</span><input id="invite-link" readonly value="/play/${locale}?code=${room.code}"></label>
          <button type="button" id="copy-invite" data-copied="${t.copied}" data-select="${t.selectLink}">${t.copy}</button>
        </div><span id="invite-status" role="status"></span></div>
      </section>
      ${arena && settings ? `<div class="arena-top"><strong>Neon<b>Nest</b></strong><span>${active.filter(p => p.ready && p.connected).length} / ${active.length} · ${t.ready}</span>${form("leave", t.leave)}</div>
      ${neonCards(choices(room), csrf, locale, active, me?.playerId, t, escapeHtml)}
      <div class="arena-dock action-card">
        <div><small>${l.game}</small>${settings.gameKey === "drawing-relay" ? l.relay : l.draw}</div>
        <div><small>${l.duration}</small>${settings.durationMs / 60000} min</div>
        <div><small>${l.rounds}</small>${rounds === "rotation" ? l.rotation : rounds === "open" ? l.open : rounds}</div>
        <div><small>${l.language}</small>${settings.promptLocale === "sv" ? "Svenska" : "English"}</div>
        ${hostDrawer(lobbyControls(room, session?.playerId, locale, session?.csrf ?? ""), locale)}
        ${me?.role === "active" ? `${form("ready", me.ready ? t.unready : t.ready, !me.connected)}${form("start", me.startConfirmed ? t.confirmed : t.start, !canConfirm || !!me.startConfirmed || !me.connected)}` : ""}
      </div><div class="arena-info"><span id="start-hint">${t.startHint}</span><a href="/play/${locale}">${t.refresh}</a></div>${playerList("spectator")}` : view ? `<div class="arena-top"><strong>Neon<b>Nest</b></strong>${form("leave", t.leave)}</div>
      <section id="game-stage" class="game-stage" data-step="${view.phase.phaseKey}">${gameContent(view)}</section>
      ${["voting","reveal","roundResults","finalResults","awards","gallery"].includes(view.phase.phaseKey) ? "" : gamePlayers(view, room)}<div class="arena-info"><a href="/play/${locale}">${t.refresh}</a></div>${playerList("spectator")}` : `<div class="room-layout"><div class="room-content">
        ${playerList("active")}${playerList("spectator")}
        <p>${t.waitingForHost}</p>
      </div><aside class="room-sidebar"><section class="play-card action-card"><h2>${ui.actions}</h2>
        <div class="secondary-actions">${form("leave", t.leave)}<a href="/play/${locale}">${t.refresh}</a></div>
      </section><nav class="section-nav play-card" aria-label="${ui.sections}"><h2>${ui.sections}</h2>
        ${active.length ? `<a href="#players">${t.active}</a>` : ""}
        ${room.players.some((p) => p.role === "spectator") ? `<a href="#spectators">${t.spectators}</a>` : ""}
      </nav></aside></div>`}`
      : `<form method="post" action="/play/${locale}" id="guest-entry">${csrf}
        <section class="cast"><h2>${ui.choose}</h2>
          <div class="platform">
            <button type="button" data-cycle="-1" aria-label="${ui.prev}">‹</button>
            <img class="hero-avatar" alt="${selected}" src="/avatars/${selected}.png">
            <button type="button" data-cycle="1" aria-label="${ui.next}">›</button>
          </div>
          <div class="faces" role="radiogroup" aria-label="${ui.choose}">
          ${avatars.map(name=>`<label><input type="radio" name="avatar" value="${name}"${name===selected?" checked":""}><img alt="${name}" src="/avatars/${name}.png"></label>`).join("")}
          </div>
        </section>
        <section class="gate">
          <div><label for="nickname">${t.name}</label><button type="button" id="forget-name">${t.forget}</button></div>
          <input id="nickname" name="name" maxlength="32" required autocomplete="nickname">
          <button name="action" value="create">${t.create}</button>
          <span>${ui.or}</span>
          <label for="room-code">${t.code}</label>
          <input id="room-code" name="code" maxlength="6" autocomplete="off" value="${inviteCode.success ? inviteCode.data : ""}" autocapitalize="characters" placeholder="------">
          <button name="action" value="join">${t.join}</button>
        </section></form>`;
    if (session) res.setHeader("Set-Cookie", [cookies.header(session), cookies.clearLegacyHeader()]);
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><html lang="${locale}"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t.title}</title>
      ${session?.roomId ? `<meta name="player-csrf" content="${session.csrf}">` : ""}
      <script type="module" src="/local-invites.js"></script>
      <script type="module" src="/local-heartbeat.js"></script>
      <style>${playStyles}${room?"":arrivalStyles}</style></head>
      <body class="${arena ? "arena" : view ? "arena playing" : room ? "" : "arrival"}" data-heartbeat="${room ? "view" : ""}" data-signature="${room ? viewSignature(completed(view), room, view, choices(room)) : ""}"
        data-view-key="${view ? `${view.sessionId}:${view.phaseRevision}:${view.phase.phaseKey}` : "lobby"}"
        data-sound-account="${session?.accountId ?? ""}" data-sound-key="${view ? `${view.sessionId}:${view.phaseRevision}` : ""}"
        data-sound-phase="${view?.phase.phaseKey ?? ""}">${room?"":tunnel}<div class="play-shell"><header class="play-header">
      <div class="play-heading"><span class="eyebrow">NeonNest</span><h1>${t.title}</h1></div>
      <nav aria-label="${ui.navigation}">${room?"":`<label><input type="checkbox" id="pause-entry"> ${ui.pause}</label>`}<a href="/play/${locale === "sv" ? "en" : "sv"}${!room && inviteCode.success ? `?code=${inviteCode.data}` : ""}">${t.switch}</a><a href="/">${t.back}</a>${process.env.JACKBOX_ACCOUNT_ORIGIN ? `<a href="/accounts/${locale}">${accountMessages[locale].title}</a>` : ""}</nav></header><main>
      ${room ? `<p id="connection-status" role="status" aria-live="polite" data-lost="${escapeHtml(heartbeatMessages[locale].connectionLost)}"
        data-restored="${escapeHtml(heartbeatMessages[locale].connectionRestored)}" data-phase="${escapeHtml(heartbeatMessages[locale].phaseChanged)}"
        data-confirm="${escapeHtml(heartbeatMessages[locale].reloadUnsaved)}"></p><button id="phase-reload" type="button" hidden>${heartbeatMessages[locale].reloadPhase}</button>` : ""}
      <section class="sound-settings" aria-label="${ui.sound}">${session?.accountId ? "" : `<label><input id="sound-enabled" type="checkbox">${profileMessages[locale].soundEnabled}</label>`}
        <label>${profileMessages[locale].soundVolume}<input id="sound-volume" type="range" min="0" max="100" value="30"></label></section>
      ${error || ended ? `<p role="alert">${error || accountMessages[locale].gameSessionEnded}</p>` : ""}${content}
      ${session?.accountId ? `<section class="play-card account-actions"><a href="/accounts/${locale}">${accountMessages[locale].title}</a>
        ${form("guest", accountMessages[locale].playAsGuest)}</section>` : ""}</main></div></body></html>`);
    return true;
  };
}

export function configuredLocalPlay(cookies?: LocalSessionCookie) {
  return localPlayHandler(new LocalGameGateway(process.env.JACKBOX_API_URL ?? "http://127.0.0.1:3001"), cookies);
}
