export type SoundCue = "start" | "warning" | "end" | "reveal" | "awards";

const notes: Record<SoundCue, readonly number[]> = {
  start: [440, 660],
  warning: [523],
  end: [440, 330],
  reveal: [523, 659],
  awards: [523, 659, 784],
};

// The browser controls whether a previously activated page may resume audio.
export function createGameSound() {
  let context: AudioContext | null = null;
  let enabled = false;
  let volume = 0.3;
  async function activate() {
    if (!enabled) return false;
    try {
      if (!context) context = new AudioContext();
      if (context.state === "suspended") await context.resume();
      return context.state === "running";
    } catch { return false; }
  }
  async function unlock(event: Event) {
    if (!event.isTrusted) return false;
    return activate();
  }
  function play(cue: SoundCue) {
    if (!enabled || !context || context.state !== "running" || volume <= 0) return false;
    const audio = context;
    try {
      const start = audio.currentTime;
      notes[cue].forEach((frequency, index) => {
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        const at = start + index * 0.12;
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(volume * 0.12, at + 0.015);
        gain.gain.linearRampToValueAtTime(0, at + 0.1);
        oscillator.connect(gain);
        gain.connect(audio.destination);
        oscillator.start(at);
        oscillator.stop(at + 0.11);
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
      });
      return true;
    } catch { return false; }
  }
  return {
    unlock, activate, play,
    configure(sound: boolean, level: number) {
      enabled = sound;
      volume = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0.3;
    },
    close() { if (context) void context.close().catch(() => {}); context = null; },
  };
}

export function phaseCue(phase: string): SoundCue | null {
  if (["promptSelect", "describe", "draw"].includes(phase)) return "start";
  if (["reveal", "relayReveal"].includes(phase)) return "reveal";
  if (phase === "awards") return "awards";
  if (phase === "finalResults") return "end";
  return null;
}
