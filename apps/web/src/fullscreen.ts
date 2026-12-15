export type FullscreenState = { active: boolean; available: boolean; pending: boolean };

export function bindFullscreen(options: {
  element: HTMLElement;
  button: HTMLButtonElement;
  onState(state: FullscreenState): void;
  onError(): void;
}) {
  const { element, button, onState, onError } = options;
  const doc = element.ownerDocument;
  let pending = false;
  let destroyed = false;
  const state = (): FullscreenState => ({
    active: doc.fullscreenElement === element,
    available: Boolean(doc.fullscreenEnabled && typeof element.requestFullscreen === "function" && typeof doc.exitFullscreen === "function"),
    pending,
  });
  const publish = () => { if (!destroyed) onState(state()); };
  async function toggle() {
    const current = state();
    if (destroyed || pending) return;
    if (!current.available || (doc.fullscreenElement && !current.active)) {
      onError();
      return;
    }
    pending = true;
    publish();
    try {
      if (current.active) await doc.exitFullscreen();
      else await element.requestFullscreen();
    } catch {
      if (!destroyed) onError();
    } finally {
      pending = false;
      publish();
    }
  }
  const click = () => { void toggle(); };
  button.addEventListener("click", click);
  doc.addEventListener("fullscreenchange", publish);
  publish();
  return {
    destroy() {
      destroyed = true;
      button.removeEventListener("click", click);
      doc.removeEventListener("fullscreenchange", publish);
    },
  };
}
