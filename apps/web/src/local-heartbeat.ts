const data = document.body.dataset;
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
        if (response.status === 403 || data.heartbeat === "drawing")
          location.href = `/play/${document.documentElement.lang === "en" ? "en" : "sv"}?session=ended`;
        stopped = true;
        return;
      }
      const result = await response.json() as { signature: string; phaseRevision: number | null; sessionId: string | null;
        serverTimeMs?: number; clock?: { paused: boolean; deadlineMs: number | null; pausedRemainingMs?: number } | null };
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
        if (!(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement))
          location.reload();
      }
    } catch { /* Retry on the next heartbeat. */ }
    if (!stopped) window.setTimeout(() => { void poll(); }, 3000);
  };
  window.setTimeout(() => { void poll(); }, 3000);
}
export {};
