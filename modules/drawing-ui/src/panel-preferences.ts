export type PanelPreference = { id: string; toggle: HTMLInputElement };
export type PanelVisibility = Record<string, boolean>;

// The host combines mode and preferences before applying visibility.
export function setPanelVisibility(panel: HTMLElement, visible: boolean, focusFallback: HTMLElement) {
  if (!visible && panel.contains(panel.ownerDocument.activeElement)) focusFallback.focus();
  panel.hidden = !visible;
}

export function bindPanelPreferences(options: {
  panels: readonly PanelPreference[];
  reset: HTMLButtonElement;
  initial?: unknown;
  onChange?: (visibility: PanelVisibility) => void;
}) {
  const { panels, reset } = options;
  const ids = new Set(panels.map((entry) => entry.id));
  if (ids.size !== panels.length) throw new Error("duplicatePanel");
  const defaults = Object.fromEntries(panels.map(({ id }) => [id, true]));
  let visibility: PanelVisibility = { ...defaults };
  if (options.initial && typeof options.initial === "object" && !Array.isArray(options.initial)) {
    const saved = options.initial as Record<string, unknown>;
    for (const id of ids) if (Object.hasOwn(saved, id) && typeof saved[id] === "boolean") visibility[id] = saved[id];
  }
  function render() {
    for (const { id, toggle } of panels) toggle.checked = visibility[id] ?? true;
  }
  function notify() {
    render();
    options.onChange?.({ ...visibility });
  }
  const listeners = panels.map(({ id, toggle }) => {
    const listener = () => {
      visibility = { ...visibility, [id]: toggle.checked };
      notify();
    };
    toggle.addEventListener("change", listener);
    return () => toggle.removeEventListener("change", listener);
  });
  const restore = () => {
    visibility = { ...defaults };
    notify();
  };
  reset.addEventListener("click", restore);
  render();
  return {
    getVisibility: (): PanelVisibility => ({ ...visibility }),
    reset: restore,
    destroy() {
      for (const remove of listeners) remove();
      reset.removeEventListener("click", restore);
    },
  };
}
