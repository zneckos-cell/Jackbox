import { MAX_DRAWING_LAYERS } from "@jackbox/types/drawing";

export type EditableLayer = { id: string; visible: boolean; locked: boolean };
export type EditableLayerState =
  | { kind: "ready" }
  | { kind: "select"; layerId: string }
  | { kind: "create" }
  | { kind: "blocked" };

export function getEditableLayerState(layers: readonly EditableLayer[], activeId: string): EditableLayerState {
  const active = layers.find((layer) => layer.id === activeId && layer.visible && !layer.locked);
  if (active) return { kind: "ready" };
  const candidate = [...layers].reverse().find((layer) => layer.visible && !layer.locked);
  if (candidate) return { kind: "select", layerId: candidate.id };
  return { kind: layers.length < MAX_DRAWING_LAYERS ? "create" : "blocked" };
}

// The host supplies localized labels and owns document mutations. Refreshing
// this binding never selects, creates, or changes a layer.
export function bindEditableLayer(options: {
  container: HTMLElement;
  status: HTMLElement;
  action: HTMLButtonElement;
  labels: { select: string; create: string; blocked: string; selectAction: string; createAction: string };
  getLayers(): readonly EditableLayer[];
  getActiveId(): string;
  onSelect(id: string): void;
  onCreate(): void;
}) {
  let labels = options.labels;
  let destroyed = false;
  const getState = () => getEditableLayerState(options.getLayers(), options.getActiveId());
  function refresh() {
    if (destroyed) return;
    const state = getState();
    options.container.hidden = state.kind === "ready";
    options.status.textContent = state.kind === "ready" ? "" : labels[state.kind];
    options.action.hidden = state.kind === "ready" || state.kind === "blocked";
    options.action.disabled = options.action.hidden;
    options.action.textContent = state.kind === "select" ? labels.selectAction : labels.createAction;
  }
  function click() {
    const state = getState();
    if (state.kind === "select") options.onSelect(state.layerId);
    else if (state.kind === "create") options.onCreate();
    refresh();
  }
  options.action.addEventListener("click", click);
  refresh();
  return {
    getState, refresh,
    setLabels(next: typeof labels) { labels = next; refresh(); },
    destroy() {
      destroyed = true;
      options.action.removeEventListener("click", click);
    },
  };
}
