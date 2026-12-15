import { createGameSound, phaseCue } from "./game-sound.js";

export function mountGameSound() {
  const sound = createGameSound();
  const enabled = document.querySelector<HTMLInputElement>("#sound-enabled");
  const volume = document.querySelector<HTMLInputElement>("#sound-volume");
  const data = document.body.dataset;
  const key = "jackbox-sound";
  function read(name: string) { try { return localStorage.getItem(name); } catch { return null; } }
  function save(name: string, value: string) { try { localStorage.setItem(name, value); } catch {} }
  let on = false;
  let level = Number(read(`${key}-volume`) ?? "30");
  if (!Number.isFinite(level)) level = 30;
  level = Math.min(100, Math.max(0, level));
  if (volume) volume.value = String(level);
  const configure = () => sound.configure(on, level / 100);
  const phaseKey = data.soundKey;
  function oncePerPhase(cue: "warning" | "end") {
    if (!phaseKey) return false;
    const cueKey = `jackbox-sound-${cue}`;
    try { if (sessionStorage.getItem(cueKey) === phaseKey) return true; } catch {}
    if (sound.play(cue)) {
      try {
        sessionStorage.setItem(cueKey, phaseKey);
        if (cue === "end") sessionStorage.setItem("jackbox-sound-last-end", JSON.stringify([phaseKey.split(":")[0], Date.now()]));
      } catch {}
      return true;
    }
    return false;
  }
  function playPhase() {
    if (!phaseKey) return;
    let previous: string | null = null;
    try { previous = sessionStorage.getItem("jackbox-sound-phase"); } catch {}
    if (previous === phaseKey) return;
    const cue = phaseCue(data.soundPhase ?? "");
    if (cue === "end") {
      try {
        const last = JSON.parse(sessionStorage.getItem("jackbox-sound-last-end") ?? "null") as [string, number] | null;
        if (last && last[0] === phaseKey.split(":")[0] && Date.now() - last[1] < 5000) {
          sessionStorage.setItem("jackbox-sound-phase", phaseKey);
          return;
        }
      } catch {}
    }
    if (cue && sound.play(cue)) {
      try { sessionStorage.setItem("jackbox-sound-phase", phaseKey); } catch {}
    }
  }
  function resume() {
    if (navigator.userActivation?.hasBeenActive) void sound.activate().then((ready) => { if (ready) playPhase(); });
  }
  if (data.soundAccount) {
    void fetch("/account/profile", { credentials: "same-origin", cache: "no-store",
      headers: { "x-jackbox-account-id": data.soundAccount } }).then(async (response) => {
      if (!response.ok) return;
      const body = await response.json() as { profile?: { sound?: boolean } };
      on = body.profile?.sound === true;
      configure();
      resume();
    }).catch(() => {});
  } else {
    on = read(`${key}-guest`) === "on";
    if (enabled) enabled.checked = on;
  }
  configure();
  resume();
  const unlock = (event: Event) => { void sound.unlock(event).then((ready) => { if (ready) playPhase(); }); };
  document.addEventListener("pointerdown", unlock);
  document.addEventListener("keydown", unlock);
  enabled?.addEventListener("change", (event) => {
    on = enabled.checked;
    save(`${key}-guest`, on ? "on" : "off");
    configure();
    unlock(event);
  });
  volume?.addEventListener("input", () => {
    level = Number(volume.value);
    save(`${key}-volume`, String(level));
    configure();
  });
  let warned = false;
  let ended = false;
  return {
    tick(seconds: number, paused: boolean) {
      if (paused || !phaseKey || !["draw", "describe", "promptSelect", "voting"].includes(data.soundPhase ?? "")) return;
      if (!warned && seconds > 0 && seconds <= 10) warned = oncePerPhase("warning");
      if (!ended && seconds === 0) ended = oncePerPhase("end");
    },
    resume,
    close() {
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
      sound.close();
    },
  };
}
