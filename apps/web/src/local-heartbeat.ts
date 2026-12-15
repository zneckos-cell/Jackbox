import { mountGameSound } from "./game-sound-controls.js";
const gameSound = mountGameSound();
window.addEventListener("pagehide", (event) => { if (!event.persisted) gameSound.close(); });
window.addEventListener("pageshow", (event) => { if (event.persisted) gameSound.resume(); });
const data = document.body.dataset;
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
if (data.heartbeat) {
  restoreFocus();
  document.addEventListener("input", (event) => {
    if (editingField(event.target) && event.target instanceof HTMLElement && event.target.closest("form")) dirty = true;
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
      const result = await response.json() as { signature: string; phaseRevision: number | null; sessionId: string | null; viewKey?: string;
        serverTimeMs?: number; clock?: { paused: boolean; deadlineMs: number | null; pausedRemainingMs?: number } | null };
      if (disconnected) {
        disconnected = false;
        if (!phasePending) announce(status?.dataset.restored);
      }
      if (countdown && typeof result.serverTimeMs === "number" && result.clock) {
        clock = { serverTime: result.serverTimeMs, deadline: result.clock.deadlineMs,
          remaining: result.clock.paused ? result.clock.pausedRemainingMs ?? 0 : null, received: performance.now() };
        renderClock();
      }
      if (data.heartbeat === "drawing") {
        if (String(result.phaseRevision) !== data.phaseRevision || result.sessionId !== data.sessionId)
          location.href = `/play/${document.documentElement.lang === "en" ? "en" : "sv"}`;
      } else if (result.signature !== data.signature) {
        const active = document.activeElement;
        const editing = editingField(active);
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
    if (!stopped) window.setTimeout(() => { void poll(); }, 3000);
  };
  window.setTimeout(() => { void poll(); }, 3000);
}
