import { createPenDocument, bindPenCanvas } from "../src/index.ts";
import { DrawingDocument, DrawingOperation, LayerId, OperationId, type DrawingOperation as DrawingOperationType } from "@jackbox/types/drawing";

const documentMeta = DrawingDocument.parse({
  drawingId: crypto.randomUUID(),
  formatVersion: 1,
  engineVersion: "0.1.0",
  revision: 0,
  width: 1920,
  height: 1080,
  background: "#00000000",
  committedFilters: [],
  orderedLayers: [
    { id: crypto.randomUUID(), name: "1", locked: false, visible: true, opacity: 1, blendMode: "normal" },
  ],
});
const pen = createPenDocument(documentMeta);
const canvas = document.querySelector("canvas");
if (!canvas) throw Error("missingCanvas");
const events: DrawingOperationType[] = [];
pen.onCommittedOperation((op) => events.push(op));
const inputs: number[] = [],
  renders: number[] = [],
  frames: number[] = [];
let running = false;
let previous = 0;
function tick(now: number) {
  if (running && previous) frames.push(now - previous);
  previous = now;
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
const layers: HTMLCanvasElement[] = [];
// Time synchronous work through the final display blit, including layer compositing.
const display = canvas.getContext("2d");
if (!display) throw Error("context");
let renderStart = 0;
const draw = display.drawImage;
display.drawImage = (...args: unknown[]) => {
  Reflect.apply(draw, display, args);
  renders.push(performance.now() - renderStart);
};
const adapter = bindPenCanvas(canvas, {
  getDocumentMeta: pen.getDocumentMeta,
  input(event) {
    const start = performance.now();
    const result = pen.input(event);
    inputs.push(performance.now() - start);
    return result;
  },
  render(ctx) {
    renderStart = performance.now();
    pen.render(ctx);
    for (const layer of layers) ctx.drawImage(layer, 0, 0);
  },
});
let pointer = -1;
canvas.addEventListener("pointerdown", (e) => {
  pointer = e.pointerId;
});
const stats = (times: number[]) => {
  const sorted = times.slice().sort((a, b) => a - b);
  return {
    n: sorted.length,
    p50: sorted[Math.ceil(sorted.length * 0.5) - 1],
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
  };
};
export const probe = {
  info() {
    const ctx = canvas?.getContext("2d");
    if (!ctx) throw Error("missingContext");
    return {
      events,
      meta: pen.getDocumentMeta(),
      dims: [ctx.canvas.width, ctx.canvas.height],
      capture: ctx.canvas.hasPointerCapture(pointer),
      alpha: ctx.getImageData(ctx.canvas.width / 2, ctx.canvas.height / 2, 1, 1).data[3],
    };
  },
  cancel() {
    canvas?.dispatchEvent(new PointerEvent("pointercancel", { pointerId: pointer }));
  },
  lose() {
    canvas?.releasePointerCapture(pointer);
  },
  alphaAt(x: number, y: number) {
    return display?.getImageData(x, y, 1, 1).data[3];
  },
  getViewport: adapter.getViewport,
  setViewport: adapter.setViewport,
  clientToDocument: adapter.clientToDocument,
  refresh: adapter.refresh,
  dispose: adapter.dispose,
  prepare(count: number) {
    for (const l of layers) l.width = 0;
    layers.length = 0;
    for (let i = 1; i < count; i++) {
      const layer = document.createElement("canvas");
      layer.width = 1920;
      layer.height = 1080;
      const ctx = layer.getContext("2d");
      if (!ctx) throw Error("context");
      ctx.strokeStyle = "rgba(13,50,128,0.3)";
      ctx.lineWidth = 7;
      ctx.beginPath();
      for (let n = 0; n < 200; n++) ctx.lineTo(n * 10, 540 + 500 * Math.sin(n / 12 + i));
      ctx.stroke();
      layers.push(layer);
    }
  },
  benchmarkLayers(count: number, measureFilter = false) {
    const ids = Array.from({ length: count }, () => LayerId.parse(crypto.randomUUID()));
    const meta = DrawingDocument.parse({
      drawingId: crypto.randomUUID(),
      formatVersion: 1,
      engineVersion: "0.1.0",
      revision: 0,
      width: 1920,
      height: 1080,
      background: "#ffffffff",
      committedFilters: [],
      orderedLayers: [
        { id: ids[0], name: "Layer 1", locked: false, visible: true, opacity: 1, blendMode: "normal" },
      ],
    });
    const engine = createPenDocument(meta);
    for (let index = 1; index < count; index++) {
      const id = ids[index];
      if (!id) throw Error("layerId");
      const operation = DrawingOperation.parse({
        formatVersion: 1,
        drawingId: meta.drawingId,
        opId: OperationId.parse(crypto.randomUUID()),
        baseRevision: engine.getDocumentMeta().revision,
        kind: "layerCreate",
        payload: { id, name: `Layer ${index + 1}` },
      });
      if (!engine.applyOperation(operation).ok) throw Error("layerCreate");
    }
    const pixels = globalThis.document.createElement("canvas");
    pixels.width = 1920;
    pixels.height = 1080;
    const context = pixels.getContext("2d");
    if (!context) throw Error("context");
    for (const [index, layerId] of ids.entries()) {
      if (!layerId) throw Error("layerId");
      if (!engine.setTool({ tool: "pen", layerId, sizePx: 1, color: `#${(index + 1).toString(16).padStart(2, "0")}3355ff` }).ok)
        throw Error("setTool");
      const point = { x: index / Math.max(1, count - 1), y: 0.5, pressure: 1 };
      if (!engine.input({ kind: "down", pointerId: 1, point }).ok || !engine.input({ kind: "up", pointerId: 1, point }).ok)
        throw Error("draw");
    }
    const times: number[] = [];
    const activeStrokeTimes: number[] = [];
    const activeSamples = 120;
    const warmupSamples = 20;
    for (let index = 0; index < 30; index++) {
      const start = performance.now();
      engine.render(context);
      if (index >= 10) times.push(performance.now() - start);
    }
    const lastLayer = ids.at(-1);
    if (!lastLayer) throw Error("layerId");
    if (!engine.setTool({ tool: "pen", layerId: lastLayer, sizePx: 3, color: "#9933ccff" }).ok) throw Error("setTool");
    for (let index = 0; index < activeSamples; index++) {
      const point = {
        x: ((index % 80) + 10) / 100,
        y: 0.15 + ((index * 7) % 70) / 100,
        pressure: 1,
      };
      const start = performance.now();
      if (!engine.input({ kind: "down", pointerId: 2, point }).ok || !engine.input({ kind: "up", pointerId: 2, point }).ok)
        throw Error("draw");
      engine.render(context);
      if (index >= warmupSamples) activeStrokeTimes.push(performance.now() - start);
    }
    const previewTimes: number[] = [];
    let firstPreviewMs: number | undefined;
    if (measureFilter) {
      // Cover the target layer and exercise the full image, including lookup and composition.
      const at = { x: 0, y: 0, pressure: 1 };
      const fill = DrawingOperation.parse({
        formatVersion: 1, drawingId: meta.drawingId, opId: crypto.randomUUID(),
        baseRevision: engine.getDocumentMeta().revision, kind: "fill",
        payload: { layerId: lastLayer, at, tolerance: 0, color: "#123456ff" },
      });
      if (!engine.applyOperation(fill).ok) throw Error("fill");
      const rgb = () => context.getImageData(0, 0, 1, 1).data.join(",");
      for (let i = 0; i < 25; i++) {
        const start = performance.now();
        if (!engine.previewFilter({target:lastLayer,preset:"invert",intensity:i/24}).ok) throw Error("filter");
        engine.render(context);
        const elapsed = performance.now() - start;
        if (i === 0) firstPreviewMs = elapsed;
        if (i >= 5) previewTimes.push(elapsed);
      }
      if (rgb() !== "237,203,169,255") throw Error("previewPixel");
      engine.cancelFilterPreview();
      engine.render(context);
      if (rgb() !== "18,52,86,255") throw Error("cancelPixel");
      if (!engine.previewFilter({target:lastLayer,preset:"invert",intensity:1}).ok || !engine.commitFilter().ok) throw Error("commit");
      engine.render(context);
      if (rgb() !== "237,203,169,255") throw Error("committedPixel");
    }
    return { firstPreviewMs, preview: stats(previewTimes), idle: stats(times), activeStrokeAndRender: stats(activeStrokeTimes), sampleCount: activeStrokeTimes.length, warmupSamples };
  },
  start() {
    inputs.length = renders.length = frames.length = 0;
    previous = 0;
    running = true;
  },
  stop() {
    running = false;
    return { input: stats(inputs), render: stats(renders), frame: stats(frames) };
  },
};
Object.assign(window, { probe });
