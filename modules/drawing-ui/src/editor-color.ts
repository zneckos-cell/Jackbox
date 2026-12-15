export type BindEditorColorOptions = {
  color: HTMLInputElement;
  hex: HTMLInputElement;
  alpha: HTMLInputElement;
  alphaOutput: HTMLOutputElement;
  palette: HTMLSelectElement;
  onChange(color: string): void;
};

export function bindEditorColor({ color, hex, alpha, alphaOutput, palette, onChange }: BindEditorColorOptions) {
  const pattern = /^#[\da-f]{6}(?:[\da-f]{2})?$/i;
  let selected = /^#[\da-f]{6}$/i.test(color.value) ? `${color.value.toLowerCase()}ff` : "#000000ff";
  function render() {
    color.value = selected.slice(0, 7);
    hex.value = selected;
    hex.removeAttribute("aria-invalid");
    alpha.value = String(Math.round(Number.parseInt(selected.slice(7), 16) * 100 / 255));
    alphaOutput.value = `${alpha.value}%`;
    palette.value = Array.from(palette.options).find((option) => option.value.toLowerCase() === selected)?.value ?? "";
  }
  function setColor(value: string) {
    if (!pattern.test(value)) return false;
    const next = (value.length === 7 ? value + selected.slice(7) : value).toLowerCase();
    const changed = selected !== next;
    selected = next;
    render();
    if (changed) onChange(selected);
    return true;
  }
  const colorInput: EventListener = () => { setColor(color.value); };
  const hexInput: EventListener = () => {
    if (pattern.test(hex.value)) hex.removeAttribute("aria-invalid");
    else hex.setAttribute("aria-invalid", "true");
  };
  const hexChange: EventListener = () => {
    if (!setColor(hex.value)) hex.setAttribute("aria-invalid", "true");
  };
  const alphaInput: EventListener = () => {
    const value = alpha.valueAsNumber;
    if (!Number.isFinite(value)) return;
    const byte = Math.round(Math.min(100, Math.max(0, value)) * 255 / 100);
    setColor(selected.slice(0, 7) + byte.toString(16).padStart(2, "0"));
  };
  const paletteChange: EventListener = () => { if (!setColor(palette.value)) render(); };
  const listeners: [EventTarget, string, EventListener][] = [
    [color, "input", colorInput], [hex, "input", hexInput], [hex, "change", hexChange],
    [alpha, "input", alphaInput], [palette, "change", paletteChange],
  ];
  for (const [target, event, listener] of listeners) target.addEventListener(event, listener);
  render();
  return {
    getColor: () => selected,
    setColor,
    setDisabled(disabled: boolean) {
      for (const input of [color, hex, alpha, palette]) input.disabled = disabled;
    },
    destroy() {
      for (const [target, event, listener] of listeners) target.removeEventListener(event, listener);
    },
  };
}
