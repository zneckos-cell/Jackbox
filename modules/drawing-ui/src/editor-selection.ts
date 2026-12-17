export type SelectionPoint = { x: number; y: number; pressure: number };
export type EditorSelection = {
  from: SelectionPoint;
  to: SelectionPoint;
  translation: { x: number; y: number };
  degrees: number;
};

type Viewport = { zoom: number; x: number; y: number };

// Selection is local UI state. The host commits it through the drawing engine.
export function bindEditorSelection(options: {
  canvas: HTMLCanvasElement;
  enabled(): boolean;
  clientToDocument(x: number, y: number): { x: number; y: number } | null;
  getViewport(): Viewport;
  onChange(selection: EditorSelection | null): void;
  onMoveEnd?(selection: EditorSelection): void;
}) {
  const { canvas, enabled, clientToDocument, getViewport, onChange } = options;
  const document = canvas.ownerDocument;
  const host = document.defaultView;
  if (!host) throw new Error("selectionUnavailable");
  const overlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const outline = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
  overlay.setAttribute("aria-hidden", "true");
  Object.assign(overlay.style, { position: "fixed", pointerEvents: "none", overflow: "hidden", zIndex: "5" });
  outline.setAttribute("fill", "none");
  outline.setAttribute("stroke", "#111");
  outline.setAttribute("stroke-width", "1.5");
  outline.setAttribute("stroke-dasharray", "4 3");
  overlay.append(outline);
  (canvas.parentElement ?? document.body).append(overlay);
  let selection: EditorSelection | null = null;
  let drag: { id: number; start: { x: number; y: number }; original: EditorSelection | null; moving: boolean } | null = null;
  const clamp = (n: number) => Math.max(-1, Math.min(1, n));
  function corners(value: EditorSelection) {
    const { from, to, translation, degrees } = value;
    const cx = (from.x + to.x) / 2;
    const cy = (from.y + to.y) / 2;
    const angle = degrees * Math.PI / 180;
    // Rotation is in document pixels, so account for the canvas aspect ratio.
    const width = canvas.width || 1;
    const height = canvas.height || 1;
    return [[from.x, from.y], [to.x, from.y], [to.x, to.y], [from.x, to.y]].map(([x = 0, y = 0]) => {
      const dx = (x - cx) * width;
      const dy = (y - cy) * height;
      return {
        x: cx + (dx * Math.cos(angle) - dy * Math.sin(angle)) / width + translation.x,
        y: cy + (dx * Math.sin(angle) + dy * Math.cos(angle)) / height + translation.y,
      };
    });
  }
  function refresh() {
    if (!selection || !enabled()) { overlay.style.display = "none"; return; }
    const rect = canvas.getBoundingClientRect();
    const view = getViewport();
    if (!rect.width || !rect.height) { overlay.style.display = "none"; return; }
    Object.assign(overlay.style, {
      display: "block", left: `${rect.left}px`, top: `${rect.top}px`,
      width: `${rect.width}px`, height: `${rect.height}px`,
    });
    overlay.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);
    outline.setAttribute("points", corners(selection).map((p) =>
      `${(p.x - view.x) * view.zoom * rect.width},${(p.y - view.y) * view.zoom * rect.height}`
    ).join(" "));
  }
  function publish() {
    refresh();
    onChange(selection ? structuredClone(selection) : null);
  }
  function finish() {
    const id = drag?.id;
    drag = null;
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  function down(event: PointerEvent) {
    if (!enabled() || drag || !event.isPrimary || event.button !== 0) return;
    const p = clientToDocument(event.clientX, event.clientY);
    if (!p) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    canvas.focus({ preventScroll: true });
    let moving = false;
    if (selection) {
      const points = corners(selection);
      // Test the point against the four edges of the rotated rectangle.
      const signs = points.map((a, i) => {
        const b = points[(i + 1) % points.length];
        return b ? (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) : 0;
      });
      moving = signs.every((n) => n >= 0) || signs.every((n) => n <= 0);
    }
    try { canvas.setPointerCapture(event.pointerId); } catch { return; }
    drag = { id: event.pointerId, start: p, original: selection ? structuredClone(selection) : null, moving };
    if (!moving) {
      selection = { from: { ...p, pressure: 1 }, to: { ...p, pressure: 1 }, translation: { x: 0, y: 0 }, degrees: 0 };
      publish();
    }
  }
  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id || !selection) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const p = clientToDocument(event.clientX, event.clientY);
    if (!p) return;
    if (drag.moving && drag.original) {
      const original = drag.original;
      const limit = (value: number, a: number, b: number) => original.degrees === 0
        ? Math.max(-Math.min(a, b), Math.min(1 - Math.max(a, b), value)) : clamp(value);
      selection = { ...original, translation: {
        x: limit(original.translation.x + p.x - drag.start.x, original.from.x, original.to.x),
        y: limit(original.translation.y + p.y - drag.start.y, original.from.y, original.to.y),
      } };
    } else selection = { ...selection, to: { ...p, pressure: 1 } };
    publish();
  }
  function end(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    event.stopImmediatePropagation();
    if (event.type === "pointercancel" || event.type === "lostpointercapture") {
      selection = drag.original;
      finish();
      publish();
      return;
    }
    move(event);
    const moved = drag.moving && selection &&
      (selection.translation.x !== drag.original?.translation.x || selection.translation.y !== drag.original?.translation.y);
    finish();
    if (moved && selection) options.onMoveEnd?.(structuredClone(selection));
    if (selection && (selection.from.x === selection.to.x || selection.from.y === selection.to.y)) {
      selection = null;
      publish();
    }
  }
  canvas.addEventListener("pointerdown", down, true);
  canvas.addEventListener("pointermove", move, true);
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const) canvas.addEventListener(name, end, true);
  host.addEventListener("resize", refresh);
  host.addEventListener("scroll", refresh, true);
  host.addEventListener("fullscreenchange", refresh);
  return {
    getSelection: () => selection ? structuredClone(selection) : null,
    setSelection(value: EditorSelection | null) { finish(); selection = value ? structuredClone(value) : null; publish(); },
    setTransform(value: Pick<EditorSelection, "translation" | "degrees">) {
      if (!selection) return;
      selection = { ...selection, translation: { x: clamp(value.translation.x), y: clamp(value.translation.y) },
        degrees: Math.max(-360, Math.min(360, value.degrees)) };
      publish();
    },
    refresh,
    destroy() {
      finish();
      canvas.removeEventListener("pointerdown", down, true);
      canvas.removeEventListener("pointermove", move, true);
      for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const) canvas.removeEventListener(name, end, true);
      host.removeEventListener("resize", refresh);
      host.removeEventListener("scroll", refresh, true);
      host.removeEventListener("fullscreenchange", refresh);
      overlay.remove();
    },
  };
}
