async function start() {
  const canvas = document.querySelector("canvas");
  const status = document.querySelector<HTMLElement>("#status");
  if (!canvas || !status) return;
  const drawingId = canvas.dataset.drawingId;
  const context = canvas.getContext("2d");
  if (!drawingId || !/^[0-9a-f-]{36}$/i.test(drawingId) || !context) return;
  const countdown = document.querySelector<HTMLElement>("#live-clock");
  let clock: { serverTimeMs: number; deadlineMs: number | null; paused: boolean; receivedAt: number } | undefined;
  function setClock(serverTimeMs: number, deadlineMs: number | null, paused: boolean) {
    if (!Number.isFinite(serverTimeMs) || (deadlineMs !== null && !Number.isFinite(deadlineMs))) return;
    clock = { serverTimeMs, deadlineMs, paused, receivedAt: performance.now() };
  }
  if (countdown?.dataset.serverTime && (countdown.dataset.deadline || countdown.dataset.remaining)) {
    const serverTime = Number(countdown.dataset.serverTime);
    if (countdown.dataset.deadline) setClock(serverTime, Number(countdown.dataset.deadline), false);
    else setClock(serverTime, serverTime + Number(countdown.dataset.remaining), true);
  }
  const renderClock = () => {
    if (!countdown || !clock || clock.deadlineMs === null) return;
    const elapsed = clock.paused ? 0 : performance.now() - clock.receivedAt;
    const seconds = Math.max(0, Math.ceil((clock.deadlineMs - clock.serverTimeMs - elapsed) / 1000));
    const label = clock.paused ? countdown.dataset.paused : countdown.dataset.label;
    countdown.textContent = `${label ?? ""} ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`.trim();
  };
  renderClock();
  const clockTimer = window.setInterval(renderClock, 250);
  let previous = "";
  let stopped = false;
  const clear = () => {
    window.clearInterval(clockTimer);
    context.clearRect(0, 0, canvas.width, canvas.height);
    status.textContent = status.dataset.error ?? "";
    stopped = true;
  };
  const poll = async () => {
    try {
      const response = await fetch(`/play/api/live/${drawingId}`, { cache: "no-store" });
      if ([401, 403, 404].includes(response.status)) { clear(); return; }
      if (!response.ok) throw new Error("unavailable");
      const data = await response.json() as { png: string; revision: number; serverTimeMs?: number;
        clock?: { deadlineMs: number | null; paused: boolean; pausedRemainingMs?: number } };
      if (typeof data.serverTimeMs === "number" && data.clock) {
        const deadline = data.clock.paused && typeof data.clock.pausedRemainingMs === "number"
          ? data.serverTimeMs + data.clock.pausedRemainingMs : data.clock.deadlineMs;
        setClock(data.serverTimeMs, deadline, data.clock.paused);
      }
      if (typeof data.png !== "string" || data.png.length > 16 * 1024 * 1024 ||
        !Number.isSafeInteger(data.revision)) throw new Error("invalid");
      if (data.png !== previous) {
        const bytes = Uint8Array.from(atob(data.png), (char) => char.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        if (bitmap.width > 1920 || bitmap.height > 1080) { bitmap.close(); throw new Error("invalid"); }
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        context.drawImage(bitmap, 0, 0);
        bitmap.close();
        previous = data.png;
      }
      status.textContent = "";
    } catch {
      // Discard the old image while disconnected and retry from a fresh snapshot.
      context.clearRect(0, 0, canvas.width, canvas.height);
      previous = "";
      status.textContent = status.dataset.error ?? "";
    }
    if (!stopped) window.setTimeout(() => { void poll(); }, 1000);
  };
  await poll();
}

void start().catch(() => {
  const status = document.querySelector<HTMLElement>("#status");
  if (status) status.textContent = status.dataset.error ?? "";
});
