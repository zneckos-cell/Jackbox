export type EditorToolSettings = {
  sizePx: number;
  tolerance: number;
  filled: boolean;
  textSizePx: number;
};

export type BindEditorToolSettingsOptions = {
  size: HTMLInputElement;
  sizeOutput: HTMLOutputElement;
  tolerance: HTMLInputElement;
  toleranceOutput: HTMLOutputElement;
  filled: HTMLInputElement;
  textSize: HTMLInputElement;
  textSizeOutput: HTMLOutputElement;
  onChange(settings: EditorToolSettings): void;
};

export function bindEditorToolSettings(options: BindEditorToolSettingsOptions) {
  const { size, sizeOutput, tolerance, toleranceOutput, filled, textSize, textSizeOutput, onChange } = options;
  function getSettings(): EditorToolSettings {
    return {
      sizePx: size.valueAsNumber,
      tolerance: tolerance.valueAsNumber / 100,
      filled: filled.checked,
      textSizePx: textSize.valueAsNumber,
    };
  }
  function render() {
    sizeOutput.value = size.value;
    toleranceOutput.value = `${tolerance.value}%`;
    textSizeOutput.value = textSize.value;
  }
  const changed: EventListener = () => {
    render();
    onChange(getSettings());
  };
  const inputs = [size, tolerance, filled, textSize];
  for (const input of inputs) input.addEventListener("input", changed);
  render();
  return {
    getSettings,
    destroy() {
      for (const input of inputs) input.removeEventListener("input", changed);
    },
  };
}
