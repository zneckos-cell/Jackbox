import { randomBytes } from "node:crypto";
import { home } from "./home.ts";
import { previewModule, drawingPage } from "./drawing-page.ts";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import type { Dictionary, Locale, PlayerSummary } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import { accountMessages, studioMessages, guestMessages, type GuestKey } from "../../../modules/localization/index.ts";
import { joinPreview } from "./guest.ts";
import { configuredLocalPlay, localPlayLabels } from "./local-play.ts";
import { configuredAccounts } from "./account-pages.ts";
import { LocalSessionCookie } from "./local-session-cookie.ts";

const messages: Dictionary<GuestKey> = guestMessages;
const styles = ["preview.css", "neon-preview.css", "neon-studio.css"]
  .map((file) => readFileSync(new URL(file, import.meta.url), "utf8")).join("\n");
const escapeHtml = (raw: string) =>
  raw.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function render(fields: URLSearchParams) {
  const locale: Locale = fields.get("lang") === "en" ? "en" : "sv";
  const other = locale === "sv" ? "en" : "sv";
  const t = messages[locale];
  const code = fields.get("code") ?? "";
  const name = fields.get("name") ?? "";
  const result = fields.get("action") === "join" ? joinPreview(code, name) : null;
  const error = result?.error;
  const sample = roomFixture().code;
  const codeError = error === "invalidCode";
  function list(players: PlayerSummary[], role: PlayerSummary["role"]) {
    return `<h2>${role === "active" ? t.players : t.watchers}</h2><ul>${players
      .filter((p) => p.role === role)
      .map(
        (p) =>
          `<li><strong>${escapeHtml(p.nickname)} ${p.isHost ? `· ${t.host}` : p.playerId === result?.playerId ? `· ${t.you}` : ""}</strong><small>${p.connected ? t.connected : t.disconnected}</small></li>`,
      )
      .join("")}</ul>`;
  }
  const body = result?.room
    ? `
 <input type="hidden" name="lobby" value="1"><input type="hidden" name="name" value="${escapeHtml(name)}">
 <input type="hidden" name="code" value="${escapeHtml(code)}">
 <h1 tabindex="-1" autofocus>${t.lobby}</h1>
 <p>${t.code} <b>${sample}</b></p>
 ${list(result.room.players, "active")}${list(result.room.players, "spectator")}
 <button name="action" value="leave">${t.leave}</button>`
    : `
 <h1>${t.title}</h1>
 <p>${t.intro}</p>
 <label for="code">${t.code}</label>
 <input id="code" name="code" value="${escapeHtml(code)}" autocomplete="off" spellcheck="false" maxlength="6" aria-describedby="hint" ${codeError ? 'autofocus aria-invalid="true"' : ""}>
 <small id="hint">${codeError ? t.invalidCode : t.sample} <b>${sample}</b></small>
 <label for="name">${t.name}</label>
 <input id="name" name="name" value="${escapeHtml(name)}" maxlength="32" autocomplete="nickname" ${error && !codeError ? 'autofocus aria-invalid="true" aria-describedby="error"' : ""}>
 ${error && !codeError ? `<small id="error">${t[error]}</small>` : ""}
 <button name="action" value="join">${t.join}</button>`;
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${result?.room ? t.lobby : t.title} · ${t.preview}</title><style>${styles}</style></head>
 <body><main>
 <a class="drawing-link" href="${locale === "en" ? "/?lang=en" : "/"}">← NeonNest</a>
 <form method="post" action="/" autocomplete="off">
 ${result?.room ? "" : '<button type="submit" hidden name="action" value="join"></button>'}<header><span>${t.preview}</span><button class="locale" lang="${other}" name="switchTo" value="${other}">${t.language}</button></header>
 <input type="hidden" name="lang" value="${locale}">${body}
 <a class="drawing-link" href="/play/${locale}">${localPlayLabels[locale].title} →</a>
 <a class="drawing-link" href="/draw/${locale}">${t.draw} →</a>
 <a class="drawing-link" href="/studio/${locale}">${studioMessages[locale].title} →</a>
 ${process.env.JACKBOX_ACCOUNT_ORIGIN ? `<a class="drawing-link" href="/accounts/${locale}">${accountMessages[locale].title} →</a>` : ""}</form>

 </main></body></html>`;
}

export async function startPreview(port = 0) {
  const cookies = new LocalSessionCookie(process.env.JACKBOX_WEB_SECRET);
  const localPlay = configuredLocalPlay(cookies);
  const accounts = configuredAccounts(cookies);
  const server = createServer(async (req, res) => {
    if (accounts && await accounts(req, res)) return;
    if (await localPlay(req, res)) return;
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    );
    res.setHeader("Cache-Control", "no-store");
    if (req.method === "GET" && req.url) {
      const studioRoute = /^\/studio\/(sv|en)(?:\?[^#]*)?$/.exec(req.url);
      if (["/draw/sv", "/draw/en"].includes(req.url) || studioRoute) {
        const nonce = randomBytes(18).toString("base64");
        res.setHeader(
          "Content-Security-Policy",
          `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'nonce-${nonce}'; frame-ancestors 'none'`,
        );
        return res
          .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
          .end(drawingPage(studioRoute ? (studioRoute[1] === "en" ? "en" : "sv") : (req.url.endsWith("/en") ? "en" : "sv"), styles, nonce, Boolean(studioRoute)));
      }
      const asset = previewModule(req.url);
      if (asset) {
        const js = await readFile(asset).catch(() => null);
        if (!js) return res.writeHead(404).end();
        return res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" }).end(js);
      }
      if (req.url === "/neonnest.png") {
        return res.writeHead(200, { "Content-Type": "image/png" }).end(logo);
      }
      if (req.url === "/" || req.url === "/?lang=en") {
        res.setHeader("Content-Security-Policy",
          "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
        return res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
          .end(home(req.url === "/" ? "sv" : "en"));
      }
    }
    if (req.url !== "/" || !["GET", "POST"].includes(req.method ?? "")) return res.writeHead(404).end();
    try {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 4096) return res.writeHead(413).end();
      }
      const fields = new URLSearchParams(raw);
      if (fields.has("switchTo")) {
        fields.set("lang", fields.get("switchTo") ?? "sv");
        if (fields.get("lobby") === "1") fields.set("action", "join");
      }
      if (fields.get("action") === "leave") fields.delete("code");
      const page = render(fields);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page);
    } catch {
      res.writeHead(400).end();
    }
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("notListening");
  return { server, url: `http://127.0.0.1:${address.port}/` };
}
const logo = readFileSync(new URL("neonnest.png", import.meta.url));
if (import.meta.main) console.log((await startPreview(4173)).url);
