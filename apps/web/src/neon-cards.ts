import type { RoomSnapshot } from "@jackbox/types";

export const avatars = ["robert", "maria", "jocke", "linda", "dan", "andreas"];
const colors = ["00eaff","ff48bd","ffac32","32ffbd","ae7aff","ff6262","69adff","deff60","ff80ee","14ddf7","fc9751","57ff9b"];
type Labels = Record<"active" | "host" | "you" | "connected" | "disconnected" | "confirmed" | "ready" | "waiting", string>;

export function neonCards(
  choices: ReadonlyMap<string,string>,
  csrf: string,
  locale: "sv" | "en",
  players: RoomSnapshot["players"],
  viewer: string | undefined,
  t: Labels,
  escapeHtml: (text: string) => string,
) {
  const labels = {
    sv: { choose: "Välj figur", close: "Stäng" },
    en: { choose: "Choose character", close: "Close" },
  }[locale];
  const avatar = (id: string, i: number) => choices.get(id) ?? avatars[i % avatars.length];
  const own = players.findIndex(p => p.playerId === viewer);
  const count = players.length;
  const columns = count > 7 ? Math.ceil(count / 2) : Math.max(1,count);
  return `<section class="neon-cards" id="players" style="--columns:${columns}" data-many="${count>7}">
    <h2>${t.active}</h2><ul>${players.map((p,i)=>{
      const ready = p.connected && p.ready;
      const status = p.startConfirmed ? t.confirmed : p.ready ? t.ready : t.waiting;
      const connection = p.connected ? t.connected : t.disconnected;
      return `<li class="neon-card" data-ready="${ready}" data-player-id="${escapeHtml(p.playerId)}"
          style="--edge:#${colors[i%colors.length]};--delay:${i*65}ms">
          <div class="neon-badges">
            ${p.isHost ? `<span class="neon-host"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 5l5 5 5-8 5 8 5-5-2 13H4zM5 21h14"/></svg>${t.host}</span>` : ""}
            ${p.playerId === viewer ? `<span class="neon-you">${t.you} ✎</span>` : ""}
          </div>
          <img alt="" src="/avatars/${avatar(p.playerId,i)}.png">
          <strong dir="auto">${escapeHtml(p.nickname)}</strong>
          <span data-connected="${p.connected}">${connection}${p.afk ? " · AFK" : ""}</span>
          <span class="neon-state"><span aria-hidden="true">${ready ? "✓" : "◷"}</span> ${status}</span>
          ${p.playerId === viewer ? `<button class="avatar-trigger" type="button" popovertarget="avatar-picker"><span>✎ ${labels.choose}</span></button>` : ""}
        </li>`;
    }).join("")}</ul>
  ${viewer && own >= 0 ? `<div id="avatar-picker" popover="auto" aria-labelledby="avatar-title" role="dialog">
    <header><h3 id="avatar-title">${labels.choose}</h3><button type="button" popovertarget="avatar-picker" popovertargetaction="hide" aria-label="${labels.close}">×</button></header>
    <form method="post">${csrf}<input type="hidden" name="action" value="avatar">
      ${avatars.map(name => `<button name="avatar" value="${name}" aria-pressed="${name === avatar(viewer,own)}"><img alt="" src="/avatars/${name}.png">${name}</button>`).join("")}
    </form></div>` : ""}
  </section>`;
}
