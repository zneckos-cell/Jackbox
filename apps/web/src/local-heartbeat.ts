import { syncFeedback, type Feedback } from "./exhibit-view.js";
import { mountGameSound } from "./game-sound-controls.js";
const gameSound = mountGameSound();
window.addEventListener("pagehide", (event) => { if (!event.persisted) gameSound.close(); });
window.addEventListener("pageshow", (event) => { if (event.persisted) gameSound.resume(); });
const data = document.body.dataset;
const relayPresentation = document.querySelector<HTMLElement>("[data-relay-presentation]");
let updateRelayPlayback: ((state: { index: number; playing: boolean }) => void) | undefined;
if (relayPresentation) {
  const slides = [...relayPresentation.querySelectorAll<HTMLElement>("[data-relay-slide]")];
  const controls = relayPresentation.querySelector<HTMLElement>(".relay-controls");
  const count = relayPresentation.querySelector<HTMLElement>("[data-slide-count]");
  const toggle = relayPresentation.querySelector<HTMLButtonElement>('[data-slide-action="toggle"]');
  const previous = relayPresentation.querySelector<HTMLButtonElement>('[data-slide-action="previous"]');
  const next = relayPresentation.querySelector<HTMLButtonElement>('[data-slide-action="next"]');
  const host = relayPresentation.dataset.host === "true";
  let index = Number(relayPresentation.dataset.index ?? 0);
  let playing = relayPresentation.dataset.playing === "true";
  let pending = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function sendPlayback(nextIndex: number, nextPlaying: boolean) {
    if (!host || pending || !activityCsrf) return;
    pending = true;
    if (timer) clearTimeout(timer);
    try {
      const response = await fetch("/play/api/relay-playback", {
        method: "POST", headers: { "content-type": "application/json", "x-jackbox-csrf": activityCsrf },
        body: JSON.stringify({ revision: Number(relayPresentation?.dataset.revision), index: nextIndex,
          playing: nextPlaying, previousIndex: index, previousPlaying: playing }),
      });
      if (response.ok) {
        const state = await response.json() as { index: number; playing: boolean } | null;
        if (state) { index = state.index; playing = state.playing; }
      }
    } catch { /* The next heartbeat will restore the server state. */ }
    finally { pending = false; render(); }
  }
  const render = () => {
    if (timer) clearTimeout(timer);
    index = Math.max(0, Math.min(slides.length - 1, index));
    slides.forEach((slide, i) => { slide.hidden = i !== index; });
    if (count) count.textContent = `${index + 1} / ${slides.length}`;
    if (previous) previous.disabled = index === 0;
    if (next) next.disabled = index >= slides.length - 1;
    if (toggle) toggle.textContent = (playing ? relayPresentation.dataset.pause : relayPresentation.dataset.play) ?? "";
    if (host && playing && !pending) timer = setTimeout(() => {
      const nextIndex = Math.min(slides.length - 1, index + 1);
      void sendPlayback(nextIndex, nextIndex < slides.length - 1);
    }, 4000);
  };
  updateRelayPlayback = (state) => {
    if (!pending && (index !== state.index || playing !== state.playing)) {
      index = state.index; playing = state.playing; render();
    }
  };
  if (controls && slides.length) {
    controls.hidden = false;
    relayPresentation.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-slide-action]") : null;
      if (!button) return;
      if (button.dataset.slideAction === "previous") void sendPlayback(Math.max(0, index - 1), false);
      if (button.dataset.slideAction === "next") void sendPlayback(Math.min(slides.length - 1, index + 1), false);
      if (button.dataset.slideAction === "replay") void sendPlayback(0, !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      if (button.dataset.slideAction === "toggle") {
        void sendPlayback(index >= slides.length - 1 ? 0 : index, !playing);
      }
    });
    render();
  }
}
const activityCsrf = data.csrf ?? document.querySelector<HTMLMetaElement>('meta[name="player-csrf"]')?.content;
let lastActivityReport = Number.NEGATIVE_INFINITY;
if (data.heartbeat && activityCsrf) {
  let pending: ReturnType<typeof setTimeout> | undefined;
  const sendActivity = () => {
    if (pending !== undefined) clearTimeout(pending);
    pending = undefined;
    lastActivityReport = performance.now();
    void fetch("/play/api/activity", { method: "POST", headers: { "x-jackbox-csrf": activityCsrf }, keepalive: true })
      .then((response) => { if (!response.ok) lastActivityReport = Number.NEGATIVE_INFINITY; })
      .catch(() => { lastActivityReport = Number.NEGATIVE_INFINITY; });
  };
  const reportActivity = (event: Event) => {
    if (!event.isTrusted) return;
    const remaining = 10_000 - (performance.now() - lastActivityReport);
    if (remaining <= 0) sendActivity();
    else if (pending === undefined) pending = setTimeout(sendActivity, remaining);
  };
  for (const event of ["pointerdown", "pointermove", "keydown", "wheel"]) window.addEventListener(event, reportActivity, { passive: true });
  window.addEventListener("pagehide", () => { if (pending !== undefined) sendActivity(); });
}
const status = document.querySelector<HTMLElement>("#connection-status");
const reloadButton = document.querySelector<HTMLButtonElement>("#phase-reload");
const focusKey = "jackbox.heartbeatFocus";
let dirty = false;
let disconnected = false;
let phasePending = false;
function announce(message: string | undefined) {
  if (status && message && status.textContent !== message) status.textContent = message;
}
function rememberFocus() {
  try {
    sessionStorage.removeItem(focusKey);
    if (!document.hasFocus() || document.visibilityState !== "visible") return;
    const active = document.activeElement;
    const id = active?.id && /^[a-zA-Z][a-zA-Z0-9_-]{0,80}$/.test(active.id) ? active.id : null;
    const action = active instanceof HTMLButtonElement && active.name === "action" && /^[a-z-]{1,40}$/.test(active.value)
      ? active.value : null;
    sessionStorage.setItem(focusKey, JSON.stringify({ view: data.viewKey, id, action }));
  } catch { /* Storage may be disabled. */ }
}
function restoreFocus() {
  try {
    const saved = sessionStorage.getItem(focusKey);
    sessionStorage.removeItem(focusKey);
    if (!saved || !document.hasFocus() || document.visibilityState !== "visible") return;
    const target = JSON.parse(saved) as { view?: string; id?: string | null; action?: string | null };
    if (target.view !== data.viewKey) {
      document.querySelector<HTMLElement>("#game-phase")?.focus();
      return;
    }
    if (target.id && /^[a-zA-Z][a-zA-Z0-9_-]{0,80}$/.test(target.id)) {
      const element = document.getElementById(target.id);
      if (element && !element.hasAttribute("disabled")) { element.focus(); return; }
    }
    if (target.action) {
      const matches = [...document.querySelectorAll<HTMLButtonElement>('button[name="action"]')]
        .filter((button) => button.value === target.action && !button.disabled);
      if (matches.length === 1) matches[0]?.focus();
    }
  } catch { /* Storage may be disabled or stale. */ }
}
function reload() { rememberFocus(); location.reload(); }
function editingField(target: EventTarget | null) {
  return target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement ||
    (target instanceof HTMLInputElement && !target.readOnly && !target.disabled &&
      !["checkbox", "radio", "range", "button", "submit", "hidden", "color"].includes(target.type));
}
type ArenaBallot = {
  canVote: boolean;
  reactions?: { type: string; count: number }[];
  ownReactions?: string[];
  voters: string[];
  bursts: { id: number; icon: string }[];
};
const arena = document.querySelector<HTMLElement>(".showtime");
let cursor = Number(arena?.dataset.cursor ?? 0);
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
function fly(icon: string, delay: number) {
  const sprite = document.createElement("span");
  sprite.className = "flying-reaction";
  sprite.setAttribute("aria-hidden", "true");
  sprite.textContent = icon;
  sprite.style.left = (15 + Math.random() * 65) + "vw";
  document.body.append(sprite);
  const frames = reducedMotion.matches ? [{opacity:1},{opacity:0}] : [
    {transform:"translateY(12vh) scale(.5)",opacity:0},
    {transform:"translate(5vw,-23vh) rotate(12deg)",opacity:1,offset:.35},
    {transform:"translate(-4vw,-60vh) rotate(-12deg)",opacity:1,offset:.75},
    {transform:"translateY(-84vh) scale(.75)",opacity:0},
  ];
  sprite.animate(frames,{duration:reducedMotion.matches ? 900 : 2350, delay, fill:"both"}).onfinish = () => sprite.remove();
}
function updateArena(ballot: ArenaBallot) {
  if (!arena) return;
  const votes = arena.querySelector<HTMLElement>("[data-vote-controls]");
  if (votes && !ballot.canVote) votes.hidden = true;
  for (const badge of arena.querySelectorAll<HTMLElement>("[data-voter]")) {
    const check = badge.querySelector("b");
    if (check) check.hidden = !ballot.voters.includes(badge.dataset.voter ?? "");
  }
  let delay = 0;
  for (const event of ballot.bursts) {
    if (event.id <= cursor) continue;
    cursor = event.id;
    fly(event.icon,delay);
    delay = Math.min(delay + 65,650);
  }
  for (const reaction of ballot.reactions ?? []) {
    const box = arena.querySelector('[data-reaction-type="' + reaction.type + '"]');
    const count = box?.querySelector("small");
    if (count) count.textContent = String(reaction.count);
    box?.querySelector("button")?.setAttribute("aria-pressed", String(!!ballot.ownReactions?.includes(reaction.type)));
  }
}
arena?.addEventListener("submit", async event => {
  const form = event.target;
  const button = (event as SubmitEvent).submitter;
  if (!(form instanceof HTMLFormElement) || !(button instanceof HTMLButtonElement)) return;
  event.preventDefault();
  const voting = button.value === "game-vote";
  const controls = voting ? arena.querySelectorAll<HTMLButtonElement>(".score-keys button") : [button];
  for (const key of controls) key.disabled = true;
  try {
    const body = new URLSearchParams();
    for (const [key,value] of new FormData(form)) body.append(key,String(value));
    body.set("action",button.value);
    const response = await fetch(location.pathname, {method:"POST",headers:{"X-Arena":"1"},body});
    if (response.status !== 204) throw Error("rejected");
    if (voting) {
      const keys = arena.querySelector<HTMLElement>("[data-vote-controls]");
      if (keys) keys.hidden = true;
      arena.querySelector("[data-vote-sent]")?.removeAttribute("hidden");
      return;
    }
  } catch {
    announce(arena.dataset.error);
  }
  for (const key of controls) key.disabled = false;
});
if (arena?.querySelector(".winner") && !reducedMotion.matches) confetti(false);
function confetti(gold: boolean, count = 60) {
  for (let i=0;i<count;i++) {
    const piece = document.createElement("i");
    piece.className = "arena-confetti";
    piece.style.left = Math.random()*100+"vw";
    piece.style.background = (gold ? ["#ffd639","#fff9bf","#ffab1b","#fff"] : ["#ff51c0","#19eaff","#ffcd38","#93ff81"])[i%4] ?? "white";
    document.body.append(piece);
    piece.animate([{transform:"translateY(-4vh)"},{transform:"translateY(110vh) rotate(750deg)"}],
      {duration:1800+Math.random()*1800,delay:Math.random()*850,fill:"both"}).onfinish = () => piece.remove();
  }
}

if (data.heartbeat) {
  restoreFocus();
  document.addEventListener("input", (event) => {
    if (editingField(event.target) && !(event.target instanceof HTMLElement && event.target.closest("#host-drawer")) && event.target instanceof HTMLElement && event.target.closest("form")) dirty = true;
  });
  reloadButton?.addEventListener("click", () => {
    if (!dirty || window.confirm(status?.dataset.confirm ?? "")) reload();
  });
}
const countdown = document.querySelector<HTMLElement>("#game-clock");
let clock: { serverTime: number; deadline: number | null; remaining: number | null; received: number } | undefined;
if (countdown?.dataset.serverTime) {
  clock = {
    serverTime: Number(countdown.dataset.serverTime),
    deadline: countdown.dataset.deadline ? Number(countdown.dataset.deadline) : null,
    remaining: countdown.dataset.remaining ? Number(countdown.dataset.remaining) : null,
    received: performance.now(),
  };
}
function renderClock() {
  if (!countdown || !clock) return;
  const ms = clock.remaining ?? (clock.deadline === null ? null : clock.deadline - clock.serverTime - (performance.now() - clock.received));
  if (ms === null) { countdown.textContent = ""; return; }
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  gameSound.tick(seconds, clock.remaining !== null);
  const label = clock.remaining === null ? countdown.dataset.label : countdown.dataset.paused;
  countdown.dataset.urgency = clock.remaining !== null ? "paused" : seconds <= 5 ? "high" : seconds <= 10 ? "mid" : "low";
  countdown.textContent = `${label ?? ""} ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
if (countdown) { renderClock(); window.setInterval(renderClock, 250); }
if (data.heartbeat) {
  let stopped = false;
  const poll = async () => {
    try {
      const response = await fetch("/play/api/heartbeat", { cache: "no-store" });
      if (!response.ok) {
        if (response.status === 403)
          location.href = `/play/${document.documentElement.lang === "en" ? "en" : "sv"}?session=ended`;
        if (response.status === 403) { stopped = true; return; }
        throw Error("heartbeatUnavailable");
      }
      const result = await response.json() as { feedback?: Feedback[]; signature: string; phaseRevision: number | null; sessionId: string | null; viewKey?: string;
        canDraw?: boolean; serverTimeMs?: number; clock?: { paused: boolean; deadlineMs: number | null; pausedRemainingMs?: number } | null;
        ballot?: ArenaBallot | null;
        blindRelay?: { submittedCount: number; playerCount: number } | null;
        relayPlayback?: { index: number; playing: boolean } | null;
        roundReady?: { count: number; total: number } | null };
      if (disconnected) {
        disconnected = false;
        if (!phasePending) announce(status?.dataset.restored);
      }
      if (result.feedback && result.viewKey === data.viewKey) syncFeedback(result.feedback);
      if (result.viewKey === data.viewKey && result.relayPlayback) updateRelayPlayback?.(result.relayPlayback);
      if (countdown && typeof result.serverTimeMs === "number" && result.clock) {
        clock = { serverTime: result.serverTimeMs, deadline: result.clock.deadlineMs,
          remaining: result.clock.paused ? result.clock.pausedRemainingMs ?? 0 : null, received: performance.now() };
        renderClock();
      }
      if (data.heartbeat === "drawing") {
        const relayCount = document.querySelector<HTMLElement>("[data-relay-count]");
        if (relayCount && result.blindRelay)
          relayCount.textContent = `${result.blindRelay.submittedCount} / ${result.blindRelay.playerCount}`;
        if (!result.canDraw || String(result.phaseRevision) !== data.phaseRevision || result.sessionId !== data.sessionId)
          location.href = `/play/${document.documentElement.lang === "en" ? "en" : "sv"}`;
      } else if (result.canDraw) {
        location.replace(`/play/draw/${document.documentElement.lang === "en" ? "en" : "sv"}`);
        return;
      } else if (result.viewKey === data.viewKey && (result.ballot || result.roundReady)) {
        if (result.ballot) {
          updateArena(result.ballot);
        }
        const ready = document.querySelector<HTMLElement>("[data-ready-count]");
        if (ready && result.roundReady) ready.textContent = `${result.roundReady.count} / ${result.roundReady.total}`;
      } else if (result.signature !== data.signature) {
        const active = document.activeElement;
        const editing = editingField(active) || document.querySelector(".exhibit dialog[open]") || document.querySelector("#host-drawer:popover-open, #avatar-picker:popover-open");
        if (dirty || editing) {
          if (result.viewKey && result.viewKey !== data.viewKey) {
            phasePending = true;
            announce(status?.dataset.phase);
            if (reloadButton) reloadButton.hidden = false;
          }
        } else reload();
      }
    } catch {
      if (!disconnected) { disconnected = true; if (!phasePending) announce(status?.dataset.lost); }
    }
    if (!stopped) window.setTimeout(() => { void poll(); }, arena ? 700 : countdown || relayPresentation ? 1000 : 3000);
  };
  window.setTimeout(() => { void poll(); }, arena ? 700 : countdown || relayPresentation ? 1000 : 3000);
}
const board = document.querySelector<HTMLElement>(".results-board");
if (board) {
  const dialog = board.querySelector<HTMLDialogElement>(".prize-view");
  const large = dialog?.querySelector("img");
  const title = dialog?.querySelector("strong");
  for (const thumb of board.querySelectorAll<HTMLImageElement>(".prize-art img")) {
    thumb.closest("button")?.addEventListener("click", () => {
      if (!dialog || !large || !title) return;
      large.src = thumb.src;
      large.alt = title.textContent = thumb.alt;
      dialog.showModal();
    });
  }
  dialog?.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
  let animate = !reducedMotion.matches;
  try {
    const key = "neonnest.ceremony";
    if (sessionStorage.getItem(key) === data.viewKey) animate = false;
    sessionStorage.setItem(key, data.viewKey ?? "");
  } catch { /* Presentation also works without storage. */ }
  if (animate) {
    board.classList.add("ceremony");
    const format = new Intl.NumberFormat(document.documentElement.lang);
    for (const score of board.querySelectorAll<HTMLElement>("[data-points]")) {
      const points = Number(score.dataset.points);
      const delay = parseFloat(getComputedStyle(score).getPropertyValue("--delay"));
      score.textContent = "0";
      setTimeout(() => {
        const start = performance.now();
        function update(now: number) {
          const fraction = Math.min(1, Math.max(0,(now-start)/930));
          score.textContent = format.format(fraction === 1 ? points : Math.floor(points*fraction*10)/10);
          if (fraction < 1) requestAnimationFrame(update);
        }
        requestAnimationFrame(update);
      },delay);
    }
    if (board.querySelector('[data-rank="1"]')) setTimeout(()=>confetti(true),1750);
  }
}
function startGala(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>(".gala-stage");
  const skip = root.querySelector<HTMLButtonElement>(".gala-skip");
  const cards = [...root.querySelectorAll<HTMLElement>(".gala-grid .gala-card")];
  if (!stage || !skip || !cards.length || reducedMotion.matches || clock?.remaining != null) return;
  const left = clock?.deadline == null ? 15000 : clock.deadline-clock.serverTime-(performance.now()-clock.received);
  if (left < 5000) return;
  const duration = Math.min(2300,(left-3800)/cards.length);
  const timers: number[] = [];
  function finish() {
    for (const timer of timers) clearTimeout(timer);
    root.classList.remove("presenting");
    if (stage && skip) {
      stage.hidden = skip.hidden = true;
      stage.replaceChildren();
    }
  }
  skip.hidden = stage.hidden = false;
  skip.addEventListener("click",finish);
  root.style.setProperty("--beat",duration+"ms");
  root.classList.add("presenting");
  cards.forEach((card,index)=>{
    timers.push(window.setTimeout(()=>{
      const hero = card.cloneNode(true) as HTMLElement;
      stage.replaceChildren(hero);
      timers.push(window.setTimeout(()=>confetti(true,12),duration*.38));
      timers.push(window.setTimeout(()=>{
        card.classList.add("awarded");
        const from = hero.getBoundingClientRect();
        const to = card.getBoundingClientRect();
        hero.animate([{transform:"none"},{transform:`translate(${to.x-from.x+(to.width-from.width)/2}px,${to.y-from.y+(to.height-from.height)/2}px) scale(.16)`,opacity:.2}],
          {duration: duration*.22,fill:"forwards"});
      },duration*.76));
    },500+index*duration));
  });
  timers.push(window.setTimeout(finish,500+duration*cards.length));
}
const galaRoot = document.querySelector<HTMLElement>(".gala");
if (galaRoot) startGala(galaRoot);
