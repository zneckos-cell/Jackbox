export type FilterPanelPreset = "invert" | "grayscale" | "sepia" | "contrast" | "vivid" | "pixelate" | "blur" | "neon";

export type FilterPanelView = {
  available: boolean;
  previewActive: boolean;
  statusText: string;
};

export type BindFilterPanelOptions = {
  preset: HTMLSelectElement;
  intensity: HTMLInputElement;
  intensityOutput: HTMLOutputElement;
  preview: HTMLButtonElement;
  original: HTMLButtonElement;
  apply: HTMLButtonElement;
  status: HTMLElement;
  onPresetChange(): void;
  onIntensityChange(): void;
  onPreview(): void;
  onOriginal(): void;
  onApply(): void;
};

export function bindFilterPanel(options: BindFilterPanelOptions) {
  const { preset, intensity, intensityOutput, preview, original, apply, status } = options;
  function renderIntensity() {
    intensityOutput.value = `${intensity.value}%`;
    intensityOutput.textContent = intensityOutput.value;
  }
  const onIntensity: EventListener = () => {
    renderIntensity();
    options.onIntensityChange();
  };
  const listeners: [EventTarget, string, EventListener][] = [
    [preset, "change", () => options.onPresetChange()],
    [intensity, "input", onIntensity],
    [preview, "click", () => options.onPreview()],
    [original, "click", () => options.onOriginal()],
    [apply, "click", () => options.onApply()],
  ];
  for (const [target, event, listener] of listeners) target.addEventListener(event, listener);
  renderIntensity();
  return {
    getPreset: (): FilterPanelPreset => preset.value === "grayscale" || preset.value === "sepia" || preset.value === "contrast" || preset.value === "vivid" || preset.value === "pixelate" || preset.value === "blur" || preset.value === "neon" ? preset.value : "invert",
    getIntensity: () => intensity.valueAsNumber / 100,
    render(view: FilterPanelView) {
      intensity.disabled = !view.available;
      preview.disabled = !view.available;
      original.disabled = !view.previewActive;
      apply.disabled = !view.previewActive;
      status.textContent = view.statusText;
      renderIntensity();
    },
    focusPreview() { preview.focus(); },
    destroy() {
      for (const [target, event, listener] of listeners) target.removeEventListener(event, listener);
    },
  };
}
