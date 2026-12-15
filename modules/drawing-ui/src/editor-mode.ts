export type EditorMode = "simple" | "advanced";

export type EditorModeLabels = {
  switchToSimple: string;
  switchToAdvanced: string;
  simpleActive: string;
  advancedActive: string;
};

export type BindEditorModeOptions = {
  button: HTMLButtonElement;
  status: HTMLElement;
  advancedPanels: readonly HTMLElement[];
  labels: EditorModeLabels;
  initialMode?: EditorMode;
};

export type EditorModeController = {
  getMode(): EditorMode;
  setMode(mode: EditorMode): void;
  setLabels(labels: EditorModeLabels): void;
  destroy(): void;
};

export function bindEditorMode({
  button,
  status,
  advancedPanels,
  labels: initialLabels,
  initialMode = "simple",
}: BindEditorModeOptions): EditorModeController {
  let mode = initialMode;
  let labels = initialLabels;

  function render() {
    const simple = mode === "simple";
    for (const panel of advancedPanels) panel.hidden = simple;
    button.textContent = simple ? labels.switchToAdvanced : labels.switchToSimple;
    status.textContent = simple ? labels.simpleActive : labels.advancedActive;
  }

  function setMode(nextMode: EditorMode) {
    if (mode === nextMode) return;
    mode = nextMode;
    render();
  }

  const onClick: EventListener = () => setMode(mode === "simple" ? "advanced" : "simple");
  button.addEventListener("click", onClick);

  const controller: EditorModeController = {
    getMode: () => mode,
    setMode,
    setLabels(nextLabels) {
      labels = nextLabels;
      render();
    },
    destroy() {
      button.removeEventListener("click", onClick);
    },
  };

  render();
  return controller;
}
