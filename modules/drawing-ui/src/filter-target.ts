export type FilterTarget = "layer" | "composite";

export type FilterTargetState = {
  supported: boolean;
  activeId: string;
  layers: readonly { id: string; visible: boolean; locked: boolean }[];
};

export function filterTargetAvailability(state: FilterTargetState) {
  const active = state.layers.find((layer) => layer.id === state.activeId);
  const layer = Boolean(active?.visible && !active.locked);
  const composite = state.supported && state.layers.some((entry) => entry.visible) &&
    !state.layers.some((entry) => entry.visible && entry.locked);
  return { layer, composite };
}

// The host supplies the labeled select and its layer and composite options.
export function bindFilterTarget(options: {
  select: HTMLSelectElement;
  layerOption: HTMLOptionElement;
  compositeOption: HTMLOptionElement;
  getState(): FilterTargetState;
  onChange(target: FilterTarget): void;
}) {
  const { select, layerOption, compositeOption } = options;
  let target: FilterTarget = "layer";
  function refresh() {
    const available = filterTargetAvailability(options.getState());
    layerOption.disabled = !available.layer;
    compositeOption.disabled = !available.composite;
    select.disabled = !available.layer && !available.composite;
    const previous = target;
    if (target === "composite" && !available.composite) target = "layer";
    select.value = target;
    if (previous !== target) options.onChange(target);
  }
  function change() {
    const available = filterTargetAvailability(options.getState());
    const next = select.value === "composite" && available.composite ? "composite" : "layer";
    const previous = target;
    target = next;
    refresh();
    if (previous !== target && next === target) options.onChange(target);
  }
  select.addEventListener("change", change);
  refresh();
  return {
    getTarget: () => target,
    refresh,
    destroy() { select.removeEventListener("change", change); },
  };
}
