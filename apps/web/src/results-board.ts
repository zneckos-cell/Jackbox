import type { GameView, Locale, RoomSnapshot } from "@jackbox/types";
import { avatars } from "./neon-cards.ts";

type Results = Extract<GameView["phase"], {phaseKey:"roundResults" | "finalResults"}>;
const labels = {
  sv: { enlarge:"Förstora teckningen", close:"Stäng", missing:"Ingen teckning", points:"poäng", place:"Placering", more:"Fler resultat" },
  en: { enlarge:"Enlarge drawing", close:"Close", missing:"No drawing", points:"points", place:"Place", more:"More results" },
};

export function resultsBoard(phase: Results, players: RoomSnapshot["players"], picks: ReadonlyMap<string,string>,
  locale: Locale, nameOf: (id:string)=>string) {
  const entries = phase.presentation?.entries ?? [];
  if (!entries.length) return "";
  const t = labels[locale];
  const format = new Intl.NumberFormat(locale);
  const ceiling = phase.phaseKey === "roundResults" ? 10 : Math.max(1,...entries.map(e=>e.points ?? 0));
  const podium: string[] = [];
  const rows: string[] = [];
  for (const entry of entries) {
    const { rank, points, playerId } = entry;
    const owner = nameOf(playerId);
    const index = Math.max(0, players.findIndex(p=>p.playerId === playerId));
    const avatar = picks.get(playerId) ?? avatars[index % avatars.length];
    const top = rank !== null && rank <= 3 && podium.length < 3;
    const delay = top ? (3 - rank) * 650 : 0;
    const art = "imageRef" in entry ? entry.imageRef ?
      `<button type="button" class="prize-art" aria-haspopup="dialog" aria-label="${t.enlarge} · ${owner}">
        <img src="/play/api/images/${entry.imageRef}" alt="${owner}"></button>` :
      `<span class="no-art">${t.missing}</span>` : "";
    const score = points === null ? "—" : `<span data-points="${points}">${format.format(points)}</span> ${t.points}`;
    const item = `<div class="placing" data-rank="${rank ?? 0}" style="--delay:${delay}ms;--fill:${100*(points ?? 0)/ceiling}%">
      <span class="medal" aria-label="${t.place} ${rank ?? "—"}">${rank ?? "—"}</span>
      <img class="champ" src="/avatars/${avatar}.png" alt="">
      <strong dir="auto">${owner}</strong>
      <span class="meter" aria-hidden="true"></span>
      <span class="tally">${score}</span>${art}</div>`;
    (top ? podium : rows).push(item);
  }
  return `<div class="results-board">
    ${podium.length ? `<div class="podium">${podium.join("")}</div>` : ""}
    ${rows.length ? `<section class="standings" aria-label="${t.more}">${rows.join("")}</section>` : ""}
    <dialog class="prize-view" aria-labelledby="prize-title">
      <form method="dialog"><strong id="prize-title"></strong><button autofocus>${t.close} ×</button></form>
      <img alt="">
    </dialog></div>`;
}
