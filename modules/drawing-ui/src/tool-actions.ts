export type EditorActionPoint = { x: number; y: number; pressure: number };

export type BindEditorToolActionsOptions = {
  canvas: HTMLCanvasElement;
  getAction(): "text" | "picker" | null;
  clientToDocument(x: number, y: number): { x: number; y: number } | null;
  onPick(point: EditorActionPoint): void;
  onText(point: EditorActionPoint): boolean;
};

// Capture special tools before the canvas drawing adapter handles the pointer.
export function bindEditorToolActions(options: BindEditorToolActionsOptions) {
  const { canvas, getAction, clientToDocument, onPick, onText } = options;
  const pointerDown = (event: PointerEvent) => {
    const action = getAction();
    if (!action) return;
    event.stopImmediatePropagation();
    if (!event.isPrimary || event.button !== 0) return;
    const point = clientToDocument(event.clientX, event.clientY);
    if (!point) return;
    const at = { ...point, pressure: 1 };
    if (action === "picker") onPick(at);
    else if (!onText(at)) event.preventDefault();
  };
  canvas.addEventListener("pointerdown", pointerDown, { capture: true });
  return {
    destroy() {
      canvas.removeEventListener("pointerdown", pointerDown, { capture: true });
    },
  };
}
