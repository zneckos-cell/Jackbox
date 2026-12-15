export type HistoryAvailability = { canUndo: boolean; canRedo: boolean };

export type BindEditorHistoryOptions = {
  undoButton: HTMLButtonElement;
  redoButton: HTMLButtonElement;
  undo(): void;
  redo(): void;
  canUndo?: boolean;
  canRedo?: boolean;
};

export type EditorHistoryController = {
  setAvailability(availability: HistoryAvailability): void;
  destroy(): void;
};

export function bindEditorHistory({
  undoButton,
  redoButton,
  undo,
  redo,
  canUndo = false,
  canRedo = false,
}: BindEditorHistoryOptions): EditorHistoryController {
  let availability = { canUndo, canRedo };

  function render() {
    undoButton.disabled = !availability.canUndo;
    redoButton.disabled = !availability.canRedo;
  }

  const onUndo: EventListener = () => {
    if (availability.canUndo) undo();
  };
  const onRedo: EventListener = () => {
    if (availability.canRedo) redo();
  };

  undoButton.addEventListener("click", onUndo);
  redoButton.addEventListener("click", onRedo);
  render();

  return {
    setAvailability(next) {
      availability = { ...next };
      render();
    },
    destroy() {
      undoButton.removeEventListener("click", onUndo);
      redoButton.removeEventListener("click", onRedo);
    },
  };
}
