export type EditorViewport = { zoom: number; x: number; y: number };

export type EditorViewportPort = {
  getViewport(): EditorViewport;
  setViewport(viewport: EditorViewport): void;
};

export type BindEditorViewportOptions = {
  viewport: EditorViewportPort;
  zoom: HTMLInputElement;
  output: HTMLOutputElement;
  zoomIn: HTMLButtonElement;
  zoomOut: HTMLButtonElement;
  panUp: HTMLButtonElement;
  panDown: HTMLButtonElement;
  panLeft: HTMLButtonElement;
  panRight: HTMLButtonElement;
  reset: HTMLButtonElement;
};

export type EditorViewportController = { refresh(): void; destroy(): void };

export function bindEditorViewport(options: BindEditorViewportOptions): EditorViewportController {
  const { viewport, zoom, output, zoomIn, zoomOut, panUp, panDown, panLeft, panRight, reset } = options;
  const listeners: [EventTarget, string, EventListener][] = [];
  function listen(target: EventTarget, name: string, handler: EventListener) {
    target.addEventListener(name, handler);
    listeners.push([target, name, handler]);
  }
  function refresh() {
    const current = viewport.getViewport();
    zoom.value = String(Math.round(current.zoom * 100));
    output.value = `${zoom.value}%`;
    zoomOut.disabled = current.zoom <= 1;
    zoomIn.disabled = current.zoom >= 4;
    const limit = 1 - 1 / current.zoom;
    panLeft.disabled = current.zoom <= 1 || current.x <= 0;
    panUp.disabled = current.zoom <= 1 || current.y <= 0;
    panRight.disabled = current.zoom <= 1 || current.x >= limit;
    panDown.disabled = current.zoom <= 1 || current.y >= limit;
    reset.disabled = current.zoom === 1 && current.x === 0 && current.y === 0;
  }
  function setZoom(value: number) {
    if (!Number.isFinite(value)) return refresh();
    const current = viewport.getViewport();
    const next = Math.min(4, Math.max(1, value));
    viewport.setViewport({
      zoom: next,
      x: current.x + 0.5 / current.zoom - 0.5 / next,
      y: current.y + 0.5 / current.zoom - 0.5 / next,
    });
    refresh();
  }
  function pan(dx: number, dy: number) {
    const current = viewport.getViewport();
    viewport.setViewport({ ...current, x: current.x + dx / current.zoom, y: current.y + dy / current.zoom });
    refresh();
  }
  listen(zoom, "input", () => setZoom(zoom.valueAsNumber / 100));
  listen(zoomIn, "click", () => setZoom(viewport.getViewport().zoom + 0.25));
  listen(zoomOut, "click", () => setZoom(viewport.getViewport().zoom - 0.25));
  listen(panUp, "click", () => pan(0, -0.1));
  listen(panDown, "click", () => pan(0, 0.1));
  listen(panLeft, "click", () => pan(-0.1, 0));
  listen(panRight, "click", () => pan(0.1, 0));
  listen(reset, "click", () => {
    viewport.setViewport({ zoom: 1, x: 0, y: 0 });
    refresh();
  });
  try {
    refresh();
  } catch (error) {
    for (const [target, name, handler] of listeners) target.removeEventListener(name, handler);
    throw error;
  }
  return {
    refresh,
    destroy() {
      for (const [target, name, handler] of listeners) target.removeEventListener(name, handler);
    },
  };
}
