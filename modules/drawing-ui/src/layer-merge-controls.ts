export type MergeLayer = {
  id: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: string;
};

export type MergeState = {
  supported: boolean;
  layers: readonly MergeLayer[];
  filters: readonly { target: string }[];
  activeId: string;
};

export function getMergePair(state: MergeState): { source: string; destination: string } | null {
  if (!state.supported) return null;
  const index = state.layers.findIndex((layer) => layer.id === state.activeId);
  const source = state.layers[index];
  const destination = state.layers[index - 1];
  if (!source || !destination) return null;
  for (const layer of [source, destination]) {
    if (!layer.visible || layer.locked || layer.opacity !== 1 || layer.blendMode !== "normal" ||
        state.filters.some((filter) => filter.target === layer.id)) return null;
  }
  return { source: source.id, destination: destination.id };
}

// The host supplies translated labels and owns the document operation.
export function bindLayerMergeControls(options: {
  button: HTMLButtonElement;
  dialog: HTMLDialogElement;
  confirm: HTMLButtonElement;
  cancel: HTMLButtonElement;
  getState(): MergeState;
  onMerge(pair: { source: string; destination: string }): void;
}) {
  const { button, dialog, confirm, cancel, getState, onMerge } = options;
  let pending: ReturnType<typeof getMergePair> = null;
  function refresh() { button.disabled = !getMergePair(getState()); }
  function close() {
    pending = null;
    if (dialog.open) dialog.close();
    if (!button.disabled) button.focus();
  }
  function open() {
    pending = getMergePair(getState());
    if (!pending) { refresh(); return; }
    dialog.showModal();
    cancel.focus();
  }
  function accept() {
    const current = getMergePair(getState());
    const pair = pending;
    close();
    if (pair && current?.source === pair.source && current.destination === pair.destination) onMerge(pair);
    refresh();
  }
  function cancelEvent(event: Event) { event.preventDefault(); close(); }
  button.addEventListener("click", open);
  confirm.addEventListener("click", accept);
  cancel.addEventListener("click", cancelEvent);
  dialog.addEventListener("cancel", cancelEvent);
  refresh();
  return {
    refresh,
    destroy() {
      button.removeEventListener("click", open);
      confirm.removeEventListener("click", accept);
      cancel.removeEventListener("click", cancelEvent);
      dialog.removeEventListener("cancel", cancelEvent);
      close();
    },
  };
}