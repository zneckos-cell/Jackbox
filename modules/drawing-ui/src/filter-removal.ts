export type SavedFilterOption = { index: number; label: string };

export function bindFilterRemoval(options: {
  select: HTMLSelectElement;
  remove: HTMLButtonElement;
  onRemove(index: number): void;
  focusFallback?: HTMLElement;
}) {
  const { select, remove, onRemove } = options;
  let entries: SavedFilterOption[] = [];
  let enabled = true;
  function refresh(filters: readonly SavedFilterOption[], available = true) {
    const previous = select.value;
    entries = filters.filter((entry) => Number.isInteger(entry.index) && entry.index >= 0 && entry.index < 64);
    enabled = available;
    const nodes = entries.map(({ index, label }) => {
      const option = select.ownerDocument.createElement("option");
      option.value = String(index);
      option.textContent = label;
      return option;
    });
    select.replaceChildren(...nodes);
    if (entries.some((entry) => String(entry.index) === previous)) select.value = previous;
    else if (entries[0]) select.value = String(entries[0].index);
    update();
  }
  function update() {
    select.disabled = !enabled || !entries.length;
    remove.disabled = select.disabled || !entries.some((entry) => String(entry.index) === select.value);
  }
  function submit() {
    const entry = entries.find((item) => String(item.index) === select.value);
    if (!enabled || !entry) return;
    onRemove(entry.index);
    if (!select.disabled) select.focus();
    else options.focusFallback?.focus();
  }
  select.addEventListener("change", update);
  remove.addEventListener("click", submit);
  update();
  return {
    refresh,
    destroy() {
      select.removeEventListener("change", update);
      remove.removeEventListener("click", submit);
    },
  };
}
