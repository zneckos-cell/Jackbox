import { tunnel } from "./tunnel.ts";
import type { Locale } from "@jackbox/types";
import { accountMessages, guestMessages, studioMessages } from "../../../modules/localization/index.ts";
import { localPlayLabels } from "./local-play.ts";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("tunnel.css", import.meta.url), "utf8") + readFileSync(new URL("home.css", import.meta.url), "utf8");
const icons = {
  play: "M20 17H44C54 17 58 31 60 43Q61 57 50 51L41 43H23L14 51Q3 57 4 43C6 31 10 17 20 17Z M14 30H26 M20 24V36 M43 32h1 M50 26h1",
  join: "M41 23a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M18 53v-5a14 14 0 0 1 28 0v5Z M15 20a7 7 0 1 0 0 14 M14 37Q3 37 3 49H12 M49 20a7 7 0 1 1 0 14 M50 37Q61 37 61 49H52",
  studio: "M24 36Q52 0 58 6T32 44Z M24 36C7 31 15 50 4 56Q30 62 32 44",
  draw: "M6 57L10 42L47 5Q51 1 59 11L57 15L20 52Z M40 12L50 22 M10 42L20 52",
  globe: "M60 32a28 28 0 1 1-56 0 28 28 0 1 1 56 0 M4 32H60 M32 4C14 17 14 47 32 60C50 47 50 17 32 4Z",
};
function icon(id: keyof typeof icons) {
  return `<svg aria-hidden="true" viewBox="0 0 64 64"><path d="${icons[id]}"/></svg>`;
}

export function home(locale: Locale) {
  const t = guestMessages[locale];
  const other = locale === "sv" ? "en" : "sv";
  const motion = locale === "sv" ? "Pausa rörelse" : "Pause motion";
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>NeonNest</title><style>${css}</style></head>
  <body><header>
  <label><input type="checkbox" aria-label="${motion}" title="${motion}"><span></span></label>
  ${process.env.JACKBOX_ACCOUNT_ORIGIN ? `<a href="/accounts/${locale}">${accountMessages[locale].title}</a>` : ""}
  <a lang="${other}" href="${other === "en" ? "/?lang=en" : "/"}">${icon("globe")}${t.language}</a></header>
  ${tunnel}
  <main><img src="/neonnest.png" alt="NeonNest">
  <nav>
  <a class="orb" href="/play/${locale}">${icon("play")}<span>${localPlayLabels[locale].title}</span></a>
  <form method="post" action="/"><input type="hidden" name="lang" value="${locale}">
  <button class="orb">${icon("join")}<span>${t.join}</span></button></form>
  <a class="orb" href="/studio/${locale}">${icon("studio")}<span>${studioMessages[locale].title}</span></a>
  </nav>
  <a class="draw" href="/draw/${locale}">${icon("draw")}${t.draw}</a>
  </main></body></html>`;
}
