export type BrushCursorState = {
  documentWidth: number;
  documentHeight: number;
  sizePx: number;
  zoom: number;
  enabled: boolean;
};

/** CSS pixel dimensions of a document-space brush on the current viewport. */
export function brushCursorSize(state: BrushCursorState, rect: { width: number; height: number }) {
  const { documentWidth, documentHeight, sizePx, zoom } = state;
  if (!state.enabled || ![documentWidth, documentHeight, sizePx, zoom, rect.width, rect.height]
    .every((value) => Number.isFinite(value) && value > 0) || zoom < 1) return null;
  return { width: sizePx * rect.width * zoom / documentWidth, height: sizePx * rect.height * zoom / documentHeight };
}

export function bindBrushCursor(canvas: HTMLCanvasElement, getState: () => BrushCursorState) {
  const doc = canvas.ownerDocument;
  const cursor = doc.createElement("div");
  cursor.setAttribute("aria-hidden", "true");
  cursor.className = "brush-cursor";
  Object.assign(cursor.style, {
    position: "fixed", pointerEvents: "none", zIndex: "10", borderRadius: "50%",
    boxSizing: "border-box", border: "1px solid white", boxShadow: "0 0 0 1px #111",
    transform: "translate(-50%, -50%)", display: "none",
  });
  (canvas.parentElement ?? doc.body).append(cursor);
  const previousCursor = canvas.style.cursor;
  let point: { x: number; y: number } | undefined;
  function refresh() {
    const rect = canvas.getBoundingClientRect();
    const size = brushCursorSize(getState(), rect);
    if (!point || !size || point.x < rect.left || point.x > rect.right || point.y < rect.top || point.y > rect.bottom) {
      cursor.style.display = "none";
      canvas.style.cursor = previousCursor;
      return;
    }
    canvas.style.cursor = "none";
    Object.assign(cursor.style, { display: "block", left: `${point.x}px`, top: `${point.y}px`, width: `${size.width}px`, height: `${size.height}px` });
  }
  function move(event: PointerEvent) {
    if (event.pointerType === "touch") { hide(); return; }
    point = { x: event.clientX, y: event.clientY };
    refresh();
  }
  function hide() { point = undefined; cursor.style.display = "none"; canvas.style.cursor = previousCursor; }
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerenter", move);
  canvas.addEventListener("pointerleave", hide);
  canvas.addEventListener("pointercancel", hide);
  const host = doc.defaultView;
  host?.addEventListener("blur", hide);
  host?.addEventListener("resize", refresh);
  host?.addEventListener("scroll", refresh, true);
  return { refresh, destroy() {
    canvas.removeEventListener("pointermove", move);
    canvas.removeEventListener("pointerenter", move);
    canvas.removeEventListener("pointerleave", hide);
    canvas.removeEventListener("pointercancel", hide);
    host?.removeEventListener("blur", hide);
    host?.removeEventListener("resize", refresh);
    host?.removeEventListener("scroll", refresh, true);
    canvas.style.cursor = previousCursor;
    cursor.remove();
  } };
}
