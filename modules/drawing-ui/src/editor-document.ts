export type EditorDocumentOperation = { kind: string };
export type EditorDocumentPort<T extends EditorDocumentOperation> = {
  onCommittedOperation(listener: (operation: T) => void): () => void;
};

export type EditorDocumentHistory = { applied: number; reverted: number; canUndo: boolean; canRedo: boolean };

const undoable = new Set([
  "clear", "text", "shape", "fill", "filterApply", "filterRemove", "layerCreate",
  "layerVisibility", "layerLock", "layerOpacity", "layerReorder", "layerRename",
  "layerDuplicate", "layerRemove", "layerBlend", "layerTransform", "layerMerge",
  "selectionTransform", "pasteInternalPatch",
]);

function isPartialStroke(operation: EditorDocumentOperation) {
  if (operation.kind !== "stroke") return false;
  const payload = "payload" in operation ? operation.payload : undefined;
  return !(typeof payload === "object" && payload !== null && "last" in payload && payload.last === true);
}

export type BindEditorDocumentOptions<T extends EditorDocumentOperation> = {
  port: EditorDocumentPort<T>;
  journal?: readonly T[];
  onOperation?(operation: T): void;
  onHistoryChange?(history: EditorDocumentHistory, operation: T): void;
};

// Track completed undo units while forwarding every operation to the host.
export function bindEditorDocument<T extends EditorDocumentOperation>({
  port, journal = [], onOperation, onHistoryChange,
}: BindEditorDocumentOptions<T>) {
  let applied = 0;
  let reverted = 0;
  let destroyed = false;
  function track(operation: T) {
    if (undoable.has(operation.kind) || (operation.kind === "stroke" && !isPartialStroke(operation))) {
      applied++;
      reverted = 0;
    } else if (operation.kind === "undo") {
      applied--;
      reverted++;
    } else if (operation.kind === "redo") {
      applied++;
      reverted--;
    }
  }
  function getHistory(): EditorDocumentHistory {
    return { applied, reverted, canUndo: applied > 0, canRedo: reverted > 0 };
  }
  for (const operation of journal) track(operation);
  const unsubscribe = port.onCommittedOperation((operation) => {
    if (destroyed) return;
    onOperation?.(operation);
    if (destroyed || isPartialStroke(operation)) return;
    track(operation);
    onHistoryChange?.(getHistory(), operation);
  });
  return {
    getHistory,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      unsubscribe();
    },
  };
}
