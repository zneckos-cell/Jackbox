import type { DrawingEngine } from "@jackbox/types/drawing";

type Pen = Pick<DrawingEngine, "getDocumentMeta" | "render"> & {
  input(
    event: Parameters<DrawingEngine["input"]>[0] & { shiftKey?: boolean },
  ): ReturnType<DrawingEngine["input"]>;
};

// The host owns CSS sizing. The separate display buffer tracks DPR without resizing the document.
export function bindPenCanvas(canvas: HTMLCanvasElement, engine: Pen) {
  const view = canvas.getContext("2d");
  const source = canvas.ownerDocument.createElement("canvas");
  const { width, height } = engine.getDocumentMeta();
  source.width = width;
  source.height = height;
  const documentContext = source.getContext("2d");
  const host = canvas.ownerDocument.defaultView;
  if (!view || !documentContext || !host) throw new Error("canvasUnavailable");

  const oldTouch = canvas.style.touchAction;
  canvas.style.touchAction = "none";
  type Viewport = Parameters<DrawingEngine["setViewport"]>[0];
  let viewport: Viewport = { zoom: 1, x: 0, y: 0 };
  let active: number | undefined;
  let frame: number | undefined;
  let last = { x: 0, y: 0, pressure: 0 };
  const paint = () => {
    frame = undefined;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const scale = Math.min(host.devicePixelRatio, 4096 / Math.max(rect.width, rect.height));
    const w = Math.max(1, Math.round(rect.width * scale)),
      h = Math.max(1, Math.round(rect.height * scale));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    engine.render(documentContext);
    view.save();
    view.globalCompositeOperation = "copy";
    const { x, y, zoom } = viewport;
    view.drawImage(source, x * width, y * height, width / zoom, height / zoom, 0, 0, w, h);
    view.restore();
  };
  const refresh = () => {
    frame ??= host.requestAnimationFrame(paint);
  };
  const finish = () => {
    const id = active;
    active = undefined;
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  };
  const cancel = () => {
    if (active === undefined) return;
    engine.input({ kind: "cancel", pointerId: active, point: last });
    finish();
    refresh();
  };
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  function mapPoint(clientX: number, clientY: number, captured: boolean) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
    const u = (clientX - rect.left) / rect.width;
    const v = (clientY - rect.top) / rect.height;
    if (!captured && (u < 0 || u > 1 || v < 0 || v > 1)) return null;
    return { x: viewport.x + clamp(u) / viewport.zoom, y: viewport.y + clamp(v) / viewport.zoom };
  }
  function handle(event: PointerEvent) {
    const id = event.pointerId;
    const down = event.type === "pointerdown";
    if (down ? active !== undefined || !event.isPrimary || event.button !== 0 : id !== active) return;
    if (event.type === "pointercancel" || event.type === "lostpointercapture") {
      cancel();
      return;
    }
    const point = mapPoint(event.clientX, event.clientY, !down);
    if (!point) {
      cancel();
      return;
    }
    const kind = down ? "down" : event.type === "pointerup" ? "up" : "move";
    last = {
      ...point,
      pressure: event.pressure,
    };
    if (!engine.input({ kind, pointerId: id, point: last, shiftKey: event.shiftKey }).ok) {
      cancel();
      return;
    }
    if (down) {
      active = id;
      try {
        canvas.setPointerCapture(id);
      } catch {
        cancel();
        return;
      }
    }
    if (kind === "up") finish();
    refresh();
  }
  const controller = new AbortController();
  const options = { signal: controller.signal };
  for (const name of [
    "pointerdown",
    "pointermove",
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ] as const)
    canvas.addEventListener(name, handle, options);
  const observer = new ResizeObserver(refresh);
  observer.observe(canvas, { box: "device-pixel-content-box" });
  function watchDpr() {
    if (!host || controller.signal.aborted) return;
    const query = host.matchMedia(`(resolution: ${host.devicePixelRatio}dppx)`);
    query.addEventListener(
      "change",
      () => {
        refresh();
        watchDpr();
      },
      { ...options, once: true },
    );
  }
  watchDpr();
  host.addEventListener("resize", refresh, options);
  host.addEventListener("blur", cancel, options);
  host.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || active === undefined) return;
    event.preventDefault();
    cancel();
  }, options);
  paint();
  return {
    refresh,
    cancelInput: cancel,
    /** Normalized top-left document coordinates. A zoom of 1 fits the entire drawing. */
    getViewport: () => ({ ...viewport }),
    setViewport(next: Viewport) {
      if (![next.zoom, next.x, next.y].every(Number.isFinite)) throw new RangeError("invalidViewport");
      const zoom = Math.min(16, Math.max(1, next.zoom));
      const limit = 1 - 1 / zoom;
      const x = Math.min(limit, clamp(next.x));
      const y = Math.min(limit, clamp(next.y));
      if (viewport.zoom === zoom && viewport.x === x && viewport.y === y) return;
      cancel();
      viewport = { zoom, x, y };
      refresh();
    },
    clientToDocument: (clientX: number, clientY: number) => mapPoint(clientX, clientY, false),
    dispose() {
      controller.abort();
      observer.disconnect();
      cancel();
      if (frame !== undefined) host.cancelAnimationFrame(frame);
      canvas.style.touchAction = oldTouch;
    },
  };
}
