import type { GameView, Locale, RoomSnapshot } from "@jackbox/types";
import { avatars } from "./neon-cards.ts";
import { prizeTitle } from "./gala.ts";

type Gallery = NonNullable<Extract<GameView["phase"],{phaseKey:"gallery"}>["presentation"]>;
type Awards = NonNullable<Extract<GameView["phase"],{phaseKey:"awards"}>["presentation"]>;
type Extras = { awards: Awards; reactions: Map<string,Set<string>> };

// Post-game feedback belongs to the local exhibition, never to the finished ballot.
export class Exhibitions {
  private sessions = new Map<string,Extras>();
  get(id:string) {
    let extra = this.sessions.get(id);
    if (!extra) {
      extra = {awards:[],reactions:new Map()};
      this.sessions.set(id,extra);
      if(this.sessions.size>128) this.sessions.delete(this.sessions.keys().next().value ?? "");
    }
    return extra;
  }
  feedback(id:string, viewer:string) {
    return Array.from(this.get(id).reactions,([key,people])=>({key,count:people.size,mine:people.has(viewer)}));
  }
  react(view:GameView,room:RoomSnapshot,viewer:string,key:string) {
    if(view.phase.phaseKey!=="gallery") return false;
    const entry = view.phase.presentation?.entries.find(e=>room.settings.reactionTypes.some(type=>key===`${e.drawingId}|${type}`));
    if(!entry || entry.authorId===viewer || !room.players.some(p=>p.playerId===viewer)) return false;
    const reactions = this.get(view.sessionId).reactions;
    const people = reactions.get(key) ?? new Set<string>();
    if(!people.delete(viewer)) people.add(viewer);
    reactions.set(key,people);
    return true;
  }
}

export const exhibitText = {
  sv:{again:"Spela igen",open:"Förstora",close:"Stäng",full:"Helskärm",exit:"Avsluta helskärm",play:"Bildspel",stop:"Pausa bildspel",empty:"Inga teckningar i urvalet.",extra:"Reaktioner i galleriet",match:"Under spelet",error:"Reaktionen kunde inte sparas."},
  en:{again:"Play again",open:"Enlarge",close:"Close",full:"Full screen",exit:"Exit full screen",play:"Slideshow",stop:"Pause slideshow",empty:"No drawings in this selection.",extra:"Gallery reactions",match:"During the game",error:"Could not save reaction."},
};

export function exhibit(gallery: Gallery,reactionTypes:readonly string[],locale:Locale,viewer:string,players:RoomSnapshot["players"],picks:ReadonlyMap<string,string>,
  extras:Extras,icons:Record<string,string>,names:Record<string,string>,encodeText:(s:string)=>string,
  labels:{previous:string;next:string;png:string}) {
  const t = exhibitText[locale];
  if (!gallery.entries.length) return `<p>${t.empty}</p>`;
  const format = new Intl.NumberFormat(locale,{maximumFractionDigits:2});
  const cards = gallery.entries.map((entry,i)=>{
    const author = players.find(p=>p.playerId===entry.authorId);
    const name = encodeText(gallery.creators?.find(p=>p.playerId===entry.authorId)?.name ?? author?.nickname ?? entry.authorId);
    const avatar = picks.get(entry.authorId) ?? avatars[Math.max(0,players.findIndex(p=>p===author))%avatars.length];
    const prizes = extras.awards.filter(a=>a.scope==="image" && a.subjectIds.includes(entry.drawingId)).map(a=>prizeTitle(a.awardType,locale));
    const prompt = encodeText(entry.prompt);
    const url = `/play/api/images/${entry.imageRef}`;
    const rating = entry.score?.count ? format.format(entry.score.sum/entry.score.count) : "—";
    const feedback = reactionTypes.map(type=>{
      const key = `${entry.drawingId}|${type}`;
      const people = extras.reactions.get(key);
      return `<button type="button" data-feedback="${key}" aria-label="${names[type]}" title="${names[type]}" aria-pressed="${!!people?.has(viewer)}"${viewer===entry.authorId?" disabled":""}>${icons[type]} <span>${people?.size ?? 0}</span></button>`;
    }).join("");
    const stats = entry.reactions.filter(r=>r.count).map(({type,count})=>`<span title="${names[type]}">${icons[type]} ${count}</span>`).join("");
    return `<article class="art-tile">
      <button class="art-open" type="button" aria-label="${t.open} · ${prompt} · ${name}"><img loading="${i<6?"eager":"lazy"}" src="${url}" alt="${prompt}"><span>⤢</span></button>
      ${prizes.length ? `<span class="art-award" title="${prizes.join(" · ")}">🏆 ${prizes[0]}${prizes.length>1?` +${prizes.length-1}`:""}</span>`:""}
      <div class="art-meta"><img alt="" src="/avatars/${avatar}.png"><b dir="auto">${name}</b><strong>★ ${rating}</strong>${stats}
        <a download="${entry.imageRef}.png" href="${url}" aria-label="${labels.png}" title="${labels.png}">⇩</a></div>
      <template><h3>${prompt}</h3>
        ${prizes.length?`<p>🏆 ${prizes.join(" · ")}</p>`:""}
        ${feedback?`<div class="art-feedback">${t.extra} ${feedback}</div>`:""}</template>
      </article>`;
  }).join("");
  return `<div class="exhibit" data-error="${t.error}">
    <div class="art-grid">${cards}</div>
    <div class="art-nav"><button data-back aria-label="${labels.previous}">‹</button><span data-position></span><button data-forward aria-label="${labels.next}">›</button><button data-show>▶ ${t.play}</button></div>
    <dialog aria-labelledby="art-title">
      <div class="art-controls"><button data-play data-start="${t.play}" data-stop="${t.stop}"></button>
      <button data-full data-start="${t.full}" data-stop="${t.exit}">${t.full}</button><button data-close>${t.close} ×</button></div>
      <div class="art-focus"></div><div class="art-track"><button data-prev aria-label="${labels.previous}">‹</button>
      <div class="art-stage"></div><button data-next aria-label="${labels.next}">›</button></div>
      <div class="art-caption"></div><div class="art-details"></div><output></output><p role="status"></p>
    </dialog></div>`;
}
