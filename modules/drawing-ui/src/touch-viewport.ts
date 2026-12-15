import type { EditorViewportPort } from "./editor-viewport.ts";

type Point = { x: number; y: number };
type Rect = Pick<DOMRect, "left" | "top" | "width" | "height">;

export function pinchViewport(
  origin: ReturnType<EditorViewportPort["getViewport"]>,
  start: readonly [Point, Point],
  current: readonly [Point, Point],
  rect: Rect,
) {
  const distance = ([a, b]: readonly [Point, Point]) => Math.hypot(a.x - b.x, a.y - b.y);
  const center = ([a, b]: readonly [Point, Point]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const initialDistance = distance(start);
  if (!rect.width || !rect.height || !initialDistance || !Number.isFinite(initialDistance)) return origin;
  const zoom = Math.min(4, Math.max(1, origin.zoom * distance(current) / initialDistance));
  const a = center(start);
  const b = center(current);
  const limit = 1 - 1 / zoom;
  const clamp = (value: number) => Math.min(limit, Math.max(0, value));
  return {
    zoom,
    x: clamp(origin.x + (a.x - rect.left) / rect.width / origin.zoom - (b.x - rect.left) / rect.width / zoom),
    y: clamp(origin.y + (a.y - rect.top) / rect.height / origin.zoom - (b.y - rect.top) / rect.height / zoom),
  };
}

// Bind on the canvas parent before drawing listeners. The host must cancel any
// in-progress stroke synchronously when the second touch starts.
export function bindTouchViewport({ wrapper, canvas, viewport, cancelStroke, onChange }: {
  wrapper: HTMLElement;
  canvas: HTMLCanvasElement;
  viewport: EditorViewportPort;
  cancelStroke(): void;
  onChange?(): void;
}) {
  const touches = new Map<number, Point>();
  let gesture: { ids: [number, number]; start: [Point, Point]; origin: ReturnType<EditorViewportPort["getViewport"]> } | undefined;
  let draining = false;
  const point = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY });
  const consume = (event: PointerEvent) => { if (event.cancelable) event.preventDefault(); event.stopImmediatePropagation(); };
  function release(id: number) {
    if (wrapper.hasPointerCapture(id)) wrapper.releasePointerCapture(id);
  }
  function down(raw: Event) {
    const event = raw as PointerEvent;
    if (event.pointerType !== "touch" || (event.target !== canvas && !gesture && !draining)) return;
    touches.set(event.pointerId, point(event));
    if (draining || gesture) { consume(event); return; }
    if (touches.size !== 2) return;
    const entries = [...touches.entries()];
    const first = entries[0];
    const second = entries[1];
    if (!first || !second) return;
    consume(event);
    draining = true;
    cancelStroke();
    gesture = { ids: [first[0], second[0]], start: [first[1], second[1]], origin: viewport.getViewport() };
    try {
      wrapper.setPointerCapture(first[0]);
      wrapper.setPointerCapture(second[0]);
    } catch {
      gesture = undefined;
    }
  }
  function move(raw: Event) {
    const event = raw as PointerEvent;
    if (!touches.has(event.pointerId)) return;
    touches.set(event.pointerId, point(event));
    if (!draining) return;
    consume(event);
    if (!gesture) return;
    const a = touches.get(gesture.ids[0]);
    const b = touches.get(gesture.ids[1]);
    if (!a || !b) return;
    viewport.setViewport(pinchViewport(gesture.origin, gesture.start, [a, b], canvas.getBoundingClientRect()));
    onChange?.();
  }
  function end(raw: Event) {
    const event = raw as PointerEvent;
    if (event.type === "lostpointercapture" && event.target !== wrapper) return;
    if (!touches.has(event.pointerId)) return;
    if (draining) consume(event);
    touches.delete(event.pointerId);
    if (gesture?.ids.includes(event.pointerId)) gesture = undefined;
    release(event.pointerId);
    if (!touches.size) draining = false;
  }
  const listeners: [string, EventListener][] = [["pointerdown", down], ["pointermove", move], ["pointerup", end], ["pointercancel", end], ["lostpointercapture", end]];
  for (const [name, handler] of listeners) wrapper.addEventListener(name, handler, { capture: true, passive: false });
  return { destroy() {
    for (const [name, handler] of listeners) wrapper.removeEventListener(name, handler, true);
    for (const id of touches.keys()) release(id);
    touches.clear();
    gesture = undefined;
    draining = false;
  } };
}
