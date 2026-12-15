export const panelSizes = ["compact", "normal", "wide"] as const;
export type PanelSize = (typeof panelSizes)[number];

export function parsePanelSize(value: unknown): PanelSize {
  return panelSizes.find((size) => size === value) ?? "normal";
}

// The host supplies localized options, layout styles and persistence.
export function bindPanelSize(options: {
  select: HTMLSelectElement;
  reset: HTMLButtonElement;
  initial?: unknown;
  onChange?: (size: PanelSize) => void;
}) {
  const { select, reset } = options;
  let size = parsePanelSize(options.initial);
  const render = () => { select.value = size; };
  const setSize = (value: unknown) => {
    const next = parsePanelSize(value);
    const changed = next !== size;
    size = next;
    render();
    if (changed) options.onChange?.(size);
  };
  const change = () => setSize(select.value);
  const restore = () => setSize("normal");
  select.addEventListener("change", change);
  reset.addEventListener("click", restore);
  render();
  return {
    getSize: () => size,
    setSize,
    reset: restore,
    destroy() {
      select.removeEventListener("change", change);
      reset.removeEventListener("click", restore);
    },
  };
}
