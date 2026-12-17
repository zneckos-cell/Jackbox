import type { GameView, Locale, RoomSnapshot } from "@jackbox/types";
import { avatars } from "./neon-cards.ts";

type Awards = Extract<GameView["phase"],{phaseKey:"awards"}>;
type Credits = Map<string,string[]>;

// Only public, already revealed credits. Award subject IDs for drawings are not player IDs.
export function rememberCredits(view: GameView, credits: Credits) {
  const phase = view.phase;
  if (phase.phaseKey === "reveal") credits.set(phase.drawingId,[phase.authorId]);
  if (phase.phaseKey === "roundResults") {
    for (const entry of phase.presentation?.entries ?? []) {
      if (entry.drawingId) credits.set(entry.drawingId,[entry.playerId]);
    }
  }
  if (phase.phaseKey === "relayReveal") {
    const steps = phase.presentation?.steps ?? [];
    for (const step of steps) {
      if (!step.drawingId) continue;
      const artists = steps.filter(s=>s.chainId === step.chainId && s.after).map(s=>s.drawerId);
      credits.set(step.drawingId,[...new Set(artists)]);
    }
  }
}

const prizes = {
  "player-laugh":["Skrattmästaren","Comedy champion","😂","#36eaff"],
  "player-heart":["Publikfavoriten","Crowd favourite","💖","#ff49a9"],
  "player-creative":["Idésprutan","Idea machine","💡","#ffbc41"],
  "player-art":["Konstnären","The artist","🎨","#c883ff"],
  "player-disaster":["Kaosmästaren","Master of chaos","🌪️","#ff7347"],
  "player-allround":["Allkonstnären","All-rounder","🌈","#62ffd1"],
  "image-masterpiece":["Mästerverket","Masterpiece","👑","#ffd04a"],
  "image-laugh":["Roligaste bilden","Funniest drawing","🤣","#29ebff"],
  "image-heart":["Mest älskade bilden","Most loved drawing","❤️","#ff4989"],
  "image-creative":["Smartaste idén","Cleverest idea","🚀","#ffb33f"],
  "image-art":["Konstverket","Work of art","🖌️","#b584ff"],
  "image-like":["Tummen upp","Thumbs up","👍","#57ffc3"],
  "image-dislike":["Tummen ner","Thumbs down","👎","#ac9eff"],
  "image-surprise":["Överraskningen","Biggest surprise","😮","#ff964d"],
  "image-disaster":["Årets kaos","Pure chaos","💥","#ff625d"],
  "relay-favorite":["Stafettfavoriten","Relay favourite","🏁","#75fbff"],
} as const;
const labels = {
  sv:{skip:"Visa alla priser",empty:"Inga priser delades ut den här gången.", score:"i snitt", votes:"röster", kinds:"olika reaktioner", image:"Teckning", reactions:"reaktioner", prize:"Utmärkelse", drawing:"bildpris", player:"spelarpris"},
  en:{skip:"Show all awards",empty:"No awards this time.", score:"average", votes:"votes", kinds:"reaction types",image:"Drawing", reactions:"reactions", prize:"Award", drawing:"drawing award", player:"player award"},
};

function trophy(icon:string) {
  const shape: Record<string,string> = {
    "💖":"M60 86 21 47C-1 20 34 -9 60 17C86 -9 121 20 99 47Z",
    "❤️":"M60 84 19 39Q13 1 43 7L60 17 77 7Q107 1 101 39Z",
    "💡":"M45 79V70A35 35 0 1 1 75 70V79Z",
    "🎨":"M23 58C0 11 76 -16 99 27Q112 61 85 60Q65 55 74 75Q42 94 23 58Z",
    "👑":"M23 76 12 13 40 29 60 3 80 29 108 13 97 76Z",
    "🚀":"M60 1 98 37 93 71 60 88 27 71 22 37Z",
    "🏁":"M21 7H99V49Q97 73 60 87Q23 73 21 49Z",
    "💥":"M60 0 72 14 92 6 90 23 110 26 98 44 109 64 87 65 84 83 63 77 44 90 36 73 15 73 22 53 7 39 28 31 26 12 46 16Z",
  };
  const crest = shape[icon];
  const badge = crest ? `<path d="${crest}" fill="var(--glow)"/><path d="${crest}" transform="translate(6 4) scale(.9)" fill="#200d35"/>`
    : '<circle cx="60" cy="45" r="39" fill="var(--glow)"/><circle cx="60" cy="45" r="35" fill="#200d35"/>';
  return `<svg class="gala-cup" viewBox="0 0 120 130" aria-hidden="true">
    <g fill="#ffb629" stroke="#fff195" stroke-width="2">
      <path d="M53 73h14l4 24 16 7H33l16-7Z"/>
      <path d="M28 103h64l5 17H23Z" fill="#723015"/>
      <path d="M18 120h84v6H18zM38 107h44v9H38z"/>
      <path d="M32 29Q0 14 12 50Q18 71 50 76M88 29Q120 14 108 50Q102 71 70 76" fill="none" stroke="#ffcb46" stroke-width="6"/>
      ${badge}
    </g><text x="60" y="62" font-size="46" text-anchor="middle">${icon}</text>
    <path fill="#fff" d="M21 5l3 9 9 3-9 3-3 9-3-9-9-3 9-3zM101 61l2 7 7 2-7 2-2 7-2-7-7-2 7-2z"/>
  </svg>`;
}

export function gala(phase:Awards,locale:Locale, players:RoomSnapshot["players"], picks:ReadonlyMap<string,string>,
  credits:Credits, nameOf:(id:string)=>string) {
  const t = labels[locale];
  const awards = phase.presentation ?? [];
  if (!awards.length) return `<p class="gala-empty">${t.empty}</p>`;
  const format = new Intl.NumberFormat(locale,{maximumFractionDigits:2});
  const cards = awards.map(award=>{
    const key = award.awardType;
    const prize = Object.hasOwn(prizes,key) ? prizes[key as keyof typeof prizes] : undefined;
    const title = prize?.[locale==="sv"?0:1] ?? t.prize;
    const ids = award.scope === "player" ? award.subjectIds :
      award.scope === "image" ? award.subjectIds.flatMap(id=>credits.get(id) ?? []) : [];
    const winners = [...new Set<string>(ids)];
    const people = winners.map(id=>{
      const index = players.findIndex(p=>p.playerId===id);
      const sprite = picks.get(id) ?? avatars[Math.max(index,0)%avatars.length];
      return `<span><img src="/avatars/${sprite}.png" alt=""><b dir="auto">${nameOf(id)}</b></span>`;
    }).join("");
    const unit = key === "image-masterpiece" ? t.score : key === "relay-favorite" ? t.votes :
      key === "player-allround" ? t.kinds : t.reactions;
    return `<div class="gala-card" style="--glow:${prize?.[3] ?? "#75fbff"}">
      <small>${award.scope === "image" ? t.drawing : award.scope === "player" ? t.player : t.prize}</small>
      <h3>${title}</h3>
      <div class="gala-display">${trophy(prize?.[2] ?? "⭐")}
      <div class="gala-cast" data-group="${winners.length>2}">${people || (award.scope === "image" ? t.image : "")}</div></div>
      <strong>${format.format(award.value)} ${unit}</strong></div>`;
  }).join("");
  return `<section class="gala"><button type="button" class="gala-skip" hidden>${t.skip}</button>
    <div class="gala-stage" hidden aria-live="polite"></div><div class="gala-grid">${cards}</div></section>`;
}

export function prizeTitle(key:string,locale:Locale) {
  return Object.hasOwn(prizes,key) ? prizes[key as keyof typeof prizes][locale==="sv"?0:1] : labels[locale].prize;
}
