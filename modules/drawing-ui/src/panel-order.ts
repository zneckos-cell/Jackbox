export type PanelOrderControl = { id: string; up: HTMLButtonElement; down: HTMLButtonElement };

// The host renders and persists the reported order.
export function bindPanelOrder(options: {
  panels: readonly PanelOrderControl[];
  reset: HTMLButtonElement;
  initial?: unknown;
  onChange(order: string[]): void;
}) {
  const { panels, reset } = options;
  const defaults = panels.map(({ id }) => id);
  const known = new Set(defaults);
  if (known.size !== defaults.length) throw new Error("duplicatePanel");
  const saved = Array.isArray(options.initial) ? options.initial : [];
  let order = [...new Set<string>(saved.filter((id): id is string => typeof id === "string" && known.has(id)))];
  order.push(...defaults.filter((id) => !order.includes(id)));
  function render() {
    for (const { id, up, down } of panels) {
      const index = order.indexOf(id);
      up.disabled = index <= 0;
      down.disabled = index >= order.length - 1;
    }
  }
  function move(id: string, delta: number) {
    const index = order.indexOf(id);
    const target = index + delta;
    const panel = panels.find((entry) => entry.id === id);
    if (!panel || index < 0 || target < 0 || target >= order.length) return;
    const next = [...order];
    next.splice(index, 1);
    next.splice(target, 0, id);
    order = next;
    render();
    options.onChange([...order]);
    const preferred = delta < 0 ? panel.up : panel.down;
    const alternate = delta < 0 ? panel.down : panel.up;
    (preferred.disabled ? alternate : preferred).focus();
  }
  const cleanups = panels.flatMap(({ id, up, down }) => {
    const upClick = () => move(id, -1);
    const downClick = () => move(id, 1);
    up.addEventListener("click", upClick);
    down.addEventListener("click", downClick);
    return [
      () => up.removeEventListener("click", upClick),
      () => down.removeEventListener("click", downClick),
    ];
  });
  function restore() {
    order = [...defaults];
    render();
    options.onChange([...order]);
  }
  reset.addEventListener("click", restore);
  render();
  return {
    getOrder: () => [...order],
    reset: restore,
    destroy() {
      for (const cleanup of cleanups) cleanup();
      reset.removeEventListener("click", restore);
    },
  };
}
