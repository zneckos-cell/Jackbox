export type BindEditorColorOptions = {
  color: HTMLInputElement;
  hex: HTMLInputElement;
  alpha: HTMLInputElement;
  alphaOutput: HTMLOutputElement;
  palette: HTMLSelectElement;
  rgb?: { red: HTMLInputElement; green: HTMLInputElement; blue: HTMLInputElement };
  onChange(color: string): void;
};

export function bindEditorColor({ color, hex, alpha, alphaOutput, palette, rgb, onChange }: BindEditorColorOptions) {
  const pattern = /^#[\da-f]{6}(?:[\da-f]{2})?$/i;
  let selected = /^#[\da-f]{6}$/i.test(color.value) ? `${color.value.toLowerCase()}ff` : "#000000ff";
  const channels = rgb ? [rgb.red, rgb.green, rgb.blue] : [];
  const channelValue = (input: HTMLInputElement) => /^\d{1,3}$/.test(input.value) && Number(input.value) <= 255;
  function render() {
    color.value = selected.slice(0, 7);
    hex.value = selected;
    hex.removeAttribute("aria-invalid");
    channels.forEach((input, index) => {
      input.value = String(Number.parseInt(selected.slice(1 + index * 2, 3 + index * 2), 16));
      input.removeAttribute("aria-invalid");
    });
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
  const rgbInput: EventListener = () => {
    for (const input of channels) {
      if (channelValue(input)) input.removeAttribute("aria-invalid");
      else input.setAttribute("aria-invalid", "true");
    }
  };
  const rgbChange: EventListener = () => {
    rgbInput(new Event("input"));
    if (!channels.every(channelValue)) return;
    const bytes = channels.map((input) => Number(input.value).toString(16).padStart(2, "0")).join("");
    setColor(`#${bytes}${selected.slice(7)}`);
  };
  const listeners: [EventTarget, string, EventListener][] = [
    [color, "input", colorInput], [hex, "input", hexInput], [hex, "change", hexChange],
    [alpha, "input", alphaInput], [palette, "change", paletteChange],
    ...channels.flatMap((input): [EventTarget, string, EventListener][] => [[input, "input", rgbInput], [input, "change", rgbChange]]),
  ];
  for (const [target, event, listener] of listeners) target.addEventListener(event, listener);
  render();
  return {
    getColor: () => selected,
    setColor,
    setDisabled(disabled: boolean) {
      for (const input of [color, hex, alpha, palette, ...channels]) input.disabled = disabled;
    },
    destroy() {
      for (const [target, event, listener] of listeners) target.removeEventListener(event, listener);
    },
  };
}
