import type { EditorViewportPort } from "./editor-viewport.ts";

// The wrapper captures pointer events before the canvas drawing listeners.
// The host makes the canvas focusable and supplies a viewport change callback.
export function bindCanvasPan({
  wrapper, canvas, viewport, onChange,
}: {
  wrapper: HTMLElement;
  canvas: HTMLCanvasElement;
  viewport: EditorViewportPort;
  onChange?(): void;
}) {
  let space = false;
  let drag: { id: number; x: number; y: number; origin: ReturnType<EditorViewportPort["getViewport"]> } | undefined;
  const listeners: [EventTarget, string, EventListener, boolean][] = [];
  function listen(target: EventTarget, name: string, handler: EventListener, capture = false) {
    target.addEventListener(name, handler, capture);
    listeners.push([target, name, handler, capture]);
  }
  function finish() {
    const id = drag?.id;
    drag = undefined;
    if (id !== undefined && wrapper.hasPointerCapture(id)) wrapper.releasePointerCapture(id);
  }
  function reset() {
    space = false;
    finish();
  }
  listen(canvas, "keydown", (raw) => {
    const event = raw as KeyboardEvent;
    if (event.code === "Escape" && drag) {
      event.preventDefault();
      reset();
      return;
    }
    if (event.code !== "Space" || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.defaultPrevented) return;
    space = true;
    event.preventDefault();
  });
  listen(canvas, "keyup", (raw) => {
    const event = raw as KeyboardEvent;
    if (event.code === "Space") space = false;
  });
  listen(canvas, "blur", reset);
  const host = canvas.ownerDocument.defaultView;
  if (host) listen(host, "blur", reset);
  listen(wrapper, "pointerdown", (raw) => {
    const event = raw as PointerEvent;
    if (!space || drag || !event.isPrimary || event.button !== 0 || event.target !== canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    try { wrapper.setPointerCapture(event.pointerId); } catch { return; }
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, origin: viewport.getViewport() };
  }, true);
  listen(wrapper, "pointermove", (raw) => {
    const event = raw as PointerEvent;
    if (!drag || event.pointerId !== drag.id) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const { origin, x, y } = drag;
    const limit = 1 - 1 / origin.zoom;
    const clamp = (n: number) => Math.min(limit, Math.max(0, n));
    viewport.setViewport({
      zoom: origin.zoom,
      x: clamp(origin.x - (event.clientX - x) / rect.width / origin.zoom),
      y: clamp(origin.y - (event.clientY - y) / rect.height / origin.zoom),
    });
    onChange?.();
  }, true);
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
    listen(wrapper, name, (raw) => {
      const event = raw as PointerEvent;
      if (!drag || event.pointerId !== drag.id) return;
      event.stopImmediatePropagation();
      finish();
    }, true);
  }
  return {
    destroy() {
      reset();
      for (const [target, name, handler, capture] of listeners) target.removeEventListener(name, handler, capture);
    },
  };
}
