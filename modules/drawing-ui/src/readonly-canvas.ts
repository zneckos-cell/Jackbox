export type ReadonlyCanvasSource = {
  getDocumentMeta(): { width: number; height: number };
  render(context: CanvasRenderingContext2D): void;
};

export type ReadonlyCanvasController = {
  refresh(): void;
  setSource(source: ReadonlyCanvasSource): void;
  destroy(): void;
};

export function bindReadonlyCanvas(canvas: HTMLCanvasElement, initial: ReadonlyCanvasSource): ReadonlyCanvasController {
  const context = canvas.getContext("2d");
  const view = canvas.ownerDocument.defaultView;
  if (!context || !view) throw new Error("canvasUnavailable");
  const drawingContext = context;
  const host = view;
  let source = initial;
  let frame: number | undefined;
  let destroyed = false;

  function refresh() {
    if (destroyed || frame !== undefined) return;
    frame = host.requestAnimationFrame(() => {
      frame = undefined;
      if (destroyed) return;
      const { width, height } = source.getDocumentMeta();
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      source.render(drawingContext);
    });
  }

  refresh();
  return {
    refresh,
    setSource(next) {
      source = next;
      refresh();
    },
    destroy() {
      destroyed = true;
      if (frame !== undefined) host.cancelAnimationFrame(frame);
      frame = undefined;
    },
  };
}
