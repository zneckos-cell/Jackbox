import { createPenDocument, bindPenCanvas } from "../src/index.ts";
import { DrawingDocument, DrawingOperation, LayerId, OperationId, type DrawingOperation as DrawingOperationType } from "@jackbox/types/drawing";

import { UniformBlend, writeBlendTable } from "../src/filters/uniform-blend.ts";
import { Raster } from "../src/raster.ts";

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
    max: sorted.at(-1),
    p50: sorted[Math.ceil(sorted.length * 0.5) - 1],
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
  };
};
let desktop: { canvas: HTMLCanvasElement; adapter: ReturnType<typeof bindPenCanvas>;
  engine: ReturnType<typeof createPenDocument>; commits: number } | undefined;
// The probe runs synchronously. Restore both methods before returning to the page.
function measurePreview(engine: typeof pen, target: LayerId, ctx: CanvasRenderingContext2D, samples: number) {
  const render = Raster.prototype.render;
  const put = ctx.putImageData;
  const setup: number[] = [], composition: number[] = [], image: number[] = [], upload: number[] = [], total: number[] = [];
  let renderStart = 0, putStart = 0, putEnd = 0, first = 0;
  try {
    Raster.prototype.render = function (output) {
      renderStart = performance.now();
      render.call(this, output);
    };
    ctx.putImageData = (...args: unknown[]) => {
      putStart = performance.now();
      Reflect.apply(put, ctx, args);
      putEnd = performance.now();
    };
    const warmup = samples === 200 ? 20 : 5;
    for (let i = 0; i < samples + warmup; i++) {
      const start = performance.now();
      if (!engine.previewFilter({target,preset:"invert",intensity:i/(samples+warmup-1)}).ok) throw Error("filter");
      const prepared = performance.now();
      engine.render(ctx);
      const elapsed = performance.now() - start;
      if (i===0) first = elapsed;
      if (i<warmup) continue;
      setup.push(prepared-start);
      composition.push(renderStart-prepared);
      image.push(putStart-renderStart);
      upload.push(putEnd-putStart);
      total.push(elapsed);
    }
    return {first,setup:stats(setup),lutAndCompose:stats(composition),imageCacheAndCopy:stats(image),putImageData:stats(upload),total:stats(total)};
  } finally {
    Raster.prototype.render = render;
    delete (ctx as Partial<CanvasRenderingContext2D>).putImageData;
  }
}
export const probe = {
  prepareDesktop(count: 1 | 5 | 10) {
    desktop?.adapter.dispose();
    desktop?.canvas.remove();
    const ids = Array.from({ length: count }, () => LayerId.parse(crypto.randomUUID()));
    const meta = DrawingDocument.parse({
      drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: "0.1.0", revision: 0,
      width: 1920, height: 1080, background: "#ffffffff", committedFilters: [],
      orderedLayers: ids.map((id, i) => ({ id, name: String(i + 1), locked: false, visible: true,
        opacity: 1, blendMode: "normal" })),
    });
    const engine = createPenDocument(meta);
    for (let layer = 0; layer < count - 1; layer++) {
      const id = ids[layer];
      if (!id || !engine.setTool({ tool: "pen", layerId: id, color: "#396ac0ff", sizePx: 8 }).ok) throw Error("tool");
      for (let i = 0; i <= 32; i++) {
        const point = { x: 0.05 + i / 36, y: 0.5 + 0.38 * Math.sin(i / 5 + layer), pressure: 1 };
        if (!engine.input({ kind: i === 0 ? "down" : i === 32 ? "up" : "move", pointerId: 1, point }).ok)
          throw Error("seedStroke");
      }
    }
    const top = ids.at(-1);
    if (!top || !engine.setTool({ tool: "pen", layerId: top, color: "#e04a32ff", sizePx: 9 }).ok) throw Error("tool");
    const surface = document.createElement("canvas");
    surface.style.cssText = "width:960px;height:540px;margin:20px;position:absolute;top:0;left:0";
    document.body.append(surface);
    const adapter = bindPenCanvas(surface, {
      getDocumentMeta: engine.getDocumentMeta,
      input(event) {
        const start = performance.now();
        const result = engine.input(event);
        inputs.push(performance.now() - start);
        return result;
      },
      render(ctx) {
        const start = performance.now();
        engine.render(ctx);
        renders.push(performance.now() - start);
      },
    });
    const state = { canvas: surface, adapter, engine, commits: 0 };
    engine.onCommittedOperation(() => { state.commits++; });
    desktop = state;
  },
  async verifyDesktop(count: number) {
    if (!desktop) throw Error("missingDesktop");
    const { canvas, adapter, engine, commits } = desktop;
    const ctx = canvas.getContext("2d");
    if (!ctx || engine.getDocumentMeta().orderedLayers.length !== count || !commits) throw Error("missingStroke");
    const before = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    adapter.refresh();
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const after = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) throw Error("unstableFrame");
    // The final pointer position is (800, 280), inside the red stroke.
    const control = ctx.getImageData(1560, 520, 1, 1).data;
    if (control[0] !== 224 || control[1] !== 74 || control[2] !== 50 || control[3] !== 255)
      throw Error(`controlPixel:${Array.from(control).join(",")}`);
    return { width: canvas.width, height: canvas.height, layers: count, commits, control: Array.from(control) };
  },
  disposeDesktop() {
    desktop?.adapter.dispose();
    desktop?.canvas.remove();
    desktop = undefined;
  },
  async exportPngPixels() {
    const meta = DrawingDocument.parse({
      drawingId: crypto.randomUUID(),
      formatVersion: 1,
      engineVersion: "0.1.0",
      revision: 0,
      width: 4,
      height: 3,
      background: "#ffffffff",
      committedFilters: [],
      orderedLayers: [
        { id: crypto.randomUUID(), name: "Bottom", locked: false, visible: true, opacity: 1, blendMode: "normal" },
      ],
    });
    const engine = createPenDocument(meta);
    const bottom = meta.orderedLayers[0]?.id;
    const top = LayerId.parse(crypto.randomUUID());
    if (!bottom) throw Error("layer");
    function apply(kind: string, payload: object) {
      const operation = DrawingOperation.parse({
        formatVersion: meta.formatVersion,
        drawingId: meta.drawingId,
        opId: OperationId.parse(crypto.randomUUID()),
        baseRevision: engine.getDocumentMeta().revision,
        kind,
        payload,
      });
      if (!engine.applyOperation(operation).ok) throw Error(`operation:${kind}`);
    }
    apply("fill", { layerId: bottom, at: { x: 0, y: 0, pressure: 1 }, color: "#ff0000ff", tolerance: 0 });
    apply("layerCreate", { id: top, name: "Top" });
    apply("fill", { layerId: top, at: { x: 0, y: 0, pressure: 1 }, color: "#0000ffff", tolerance: 0 });
    apply("layerVisibility", { layerId: top, visible: false });
    apply("filterApply", { target: bottom, preset: "invert", intensity: 1 });
    const preview = engine.previewFilter({ target: bottom, preset: "invert", intensity: 0.5 });
    if (!preview.ok) throw Error(`preview:${preview.code}`);
    const previewBeforeExport = engine.sampleColor({ x: 0.5, y: 0.5 });
    const hiddenRevision = engine.getDocumentMeta().revision;
    const hidden = await engine.exportPNG();
    if (!hidden.ok) throw Error(`export:${hidden.code}`);
    const hiddenRevisionAfterExport = engine.getDocumentMeta().revision;
    const hiddenImage = await createImageBitmap(new Blob([Uint8Array.from(hidden.value).buffer], { type: "image/png" }));
    const hiddenSurface = new OffscreenCanvas(hiddenImage.width, hiddenImage.height);
    const hiddenContext = hiddenSurface.getContext("2d");
    if (!hiddenContext) throw Error("context");
    hiddenContext.drawImage(hiddenImage, 0, 0);
    const hiddenPixel = [...hiddenContext.getImageData(1, 1, 1, 1).data];
    hiddenImage.close();
    const previewAfterExport = engine.sampleColor({ x: 0.5, y: 0.5 });

    apply("layerVisibility", { layerId: top, visible: true });
    const visibleRevision = engine.getDocumentMeta().revision;
    const visible = await engine.exportPNG();
    if (!visible.ok) throw Error(`export:${visible.code}`);
    const visibleRevisionAfterExport = engine.getDocumentMeta().revision;
    const visibleImage = await createImageBitmap(new Blob([Uint8Array.from(visible.value).buffer], { type: "image/png" }));
    const visibleSurface = new OffscreenCanvas(visibleImage.width, visibleImage.height);
    const visibleContext = visibleSurface.getContext("2d");
    if (!visibleContext) throw Error("context");
    visibleContext.drawImage(visibleImage, 0, 0);
    const visiblePixel = [...visibleContext.getImageData(1, 1, 1, 1).data];
    const dimensions = [visibleImage.width, visibleImage.height];
    visibleImage.close();
    return {
      dimensions,
      hiddenPixel,
      previewBeforeExport,
      previewAfterExport,
      visiblePixel,
      signature: [...visible.value.slice(0, 8)],
      revisionUnchanged:
        hiddenRevisionAfterExport === hiddenRevision && visibleRevisionAfterExport === visibleRevision,
    };
  },
  profileArea(count: number, columns: number, rows: number, patchFirst = false, forceLegacyRows = false) {
    const surface = document.createElement("canvas");
    surface.width = 1920;
    surface.height = 1080;
    const { width, height } = surface;
    const ctx = surface.getContext("2d");
    if (!ctx) throw Error("context");
    type ColorMethod = (this: Raster) => { first: number; second: number } | undefined;
    const colorHost = Raster.prototype as unknown as { editColorOffsets: ColorMethod };
    const originalColorMethod = colorHost.editColorOffsets;
    if (forceLegacyRows) colorHost.editColorOffsets = () => undefined;
    const at = { x: 0, y: 0, pressure: 1 };
    const layerId = LayerId.parse(crypto.randomUUID());
    const table = new Uint8Array(256);
    const stack = Array.from({ length: count }, (_, i) => {
      const raster = new Raster(width, height, "#00000000");
      raster.fill({ at, layerId, color: i ? "#22334410" : "#12345680", tolerance: 0 });
      return { raster, opacity: 1, ...(i ? {} : { table }) };
    });
    const edited = stack[1]?.raster;
    if (!edited) throw Error("stack");
    const x = (columns - 1) / (width - 1);
    const y = (rows - 1) / (height - 1);
    edited.draw(
      { tool: "pen", sizePx: 1, color: "#fc1e4aff" },
      { ...at, x: x === 1 ? 0 : x, y: y === 1 ? 0 : y },
      { x, y, pressure: 1 },
      new Uint8Array(width * height),
    );
    edited.fill({ at, layerId, color: "#abc01390", tolerance: 0 });
    const output = new Raster(width, height, "#ffffffff");
    if (!output.cacheOpaqueBase([])) throw Error("prefix");
    const full = output.recompose;
    // One timing boundary per frame. Per-row timers would perturb short corrections.
    let spans = 0, rowStart = 0, putTime = 0, puts = 0;
    const put = ctx.putImageData;
    // This context belongs exclusively to this measurement.
    ctx.putImageData = (...args: unknown[]) => {
      const start = performance.now();
      Reflect.apply(put, ctx, args);
      putTime = performance.now() - start;
      puts++;
    };
    output.recompose = function (layers, bounds, base) {
      if (!base || !bounds || bounds.left < 0 || bounds.right >= width || bounds.right < bounds.left ||
        bounds.top !== bounds.bottom || bounds.top !== spans % rows)
        throw Error(`areaPath:${JSON.stringify({ base, bounds, spans, rows, width })}`);
      if (spans % rows === 0) rowStart = performance.now();
      spans++;
      full.call(this, layers, bounds, base);
    };
    const blend = new UniformBlend();
    const direct: number[] = [];
    const patch: number[] = [];
    const first = { full: 0, patch: 0 };
    const compose: number[] = [], setup: number[] = [], correction: number[] = [];
    const render: number[] = [], upload: number[] = [];
    let firstPatch: Record<string, number> | undefined;

    try {
    for (let i = 0; i < 25; i++) {
      for (let c = 0; c < 256; c++) table[c] = Math.round(c + (255 - 2 * c) * (i / 24));
      let reference: Uint8ClampedArray | undefined;
      // Reverse the order every pair. Exclude pixel readback from timed work.
      const startBounded = i % 2 === 0 ? patchFirst : !patchFirst;
      for (const bounded of [startBounded, !startBounded]) {
        const beforeSpans = spans;
        const start = performance.now();
        if (bounded) output.composeMiddle(stack, blend);
        else full.call(output, stack, undefined, true);
        const composed = performance.now();
        output.render(ctx);
        const end = performance.now();
        const elapsed = end - start;
        if (bounded) {
          const usedRows = spans === beforeSpans + rows;
          if (usedRows) {
            if (rowStart < start || rowStart > composed) throw Error("areaTimer");
            if (i === 0) firstPatch = {
              compose: composed - start, setup: rowStart - start, correction: composed - rowStart,
              render: end - composed, put: putTime,
            };
            if (i >= 5) {
              compose.push(composed - start);
              setup.push(rowStart - start);
              correction.push(composed - rowStart);
              render.push(end - composed);
              upload.push(putTime);
            }
          } else if (spans !== beforeSpans) {
            throw Error("areaPath");
          }
        }
        if (i === 0) first[bounded ? "patch" : "full"] = elapsed;
        if (i >= 5) (bounded ? patch : direct).push(elapsed);
        if (i === 0 || i === 12 || i === 24) {
          const pixels = ctx.getImageData(0, 0, width, height).data;
          if (reference && !pixels.every((value, j) => reference?.[j] === value)) throw Error("areaPixels");
          reference = pixels;
        }
      }
    }
    if ((spans !== rows * 25 && spans !== 0) || puts !== 50) throw Error("areaRows");
    return {
      first, full: stats(direct), patch: stats(patch), firstPatch,
      compose: stats(compose), setup: stats(setup), correction: stats(correction),
      render: stats(render), put: stats(upload),
    };
    } finally {
      colorHost.editColorOffsets = originalColorMethod;
    }
  },
  profileTwoColors(columns: number, addThirdColor = false) {
    const width = 1920, height = 1080;
    const surface = document.createElement("canvas");
    surface.width = width;
    surface.height = height;
    const ctx = surface.getContext("2d");
    if (!ctx) throw Error("context");
    const at = { x: 0, y: 0, pressure: 1 };
    const layerId = LayerId.parse(crypto.randomUUID());
    const table = new Uint8Array(256);
    const stack = Array.from({ length: 10 }, (_, i) => {
      const raster = new Raster(width, height, "#00000000");
      raster.fill({ at, layerId, color: i ? "#22334410" : "#12345680", tolerance: 0 });
      return { raster, opacity: 1, ...(i ? {} : { table }) };
    });
    const edited = stack[1]?.raster;
    if (!edited) throw Error("stack");
    const wall = columns - 1;
    const point = (x: number, y: number) => ({ x: x / (width - 1), y: y / (height - 1), pressure: 1 });
    edited.draw({ tool: "pen", sizePx: 1, color: "#fc1e4aff" }, point(wall, 0), point(wall, height - 1), new Uint8Array(width * height));
    edited.fill({ at, layerId, color: "#abc01390", tolerance: 0 });
    if (addThirdColor) {
      const last = point(wall - 1, height - 1);
      edited.draw({ tool: "pen", sizePx: 1, color: "#e24591ff" }, last, last, new Uint8Array(width * height));
    }

    const output = new Raster(width, height, "#ffffffff");
    if (!output.cacheOpaqueBase([])) throw Error("prefix");
    const full = output.recompose;
    let rowCalls = 0;
    output.recompose = function (layers, bounds, base) {
      rowCalls++;
      full.call(this, layers, bounds, base);
    };
    type ColorMethod = (this: Raster) => { first: number; second: number } | undefined;
    const colorHost = Raster.prototype as unknown as { editColorOffsets: ColorMethod };
    const originalColorMethod = colorHost.editColorOffsets;
    let successfulMaps = 0;
    colorHost.editColorOffsets = function () {
      const result = originalColorMethod.call(this);
      if (result) successfulMaps++;
      return result;
    };
    const countedColorMethod = colorHost.editColorOffsets;

    const fallback: number[] = [], candidate: number[] = [];
    const first = { fallback: 0, candidate: 0 };
    let candidateRows = 0, fallbackRows = 0;
    const blend = new UniformBlend();
    try {
      for (let i = 0; i < 25; i++) {
        for (let c = 0; c < 256; c++) table[c] = Math.round(c + (255 - 2 * c) * (i / 24));
        const candidateFirst = i % 2 === 0;
        let pair: Uint8ClampedArray | undefined;
        const sample = i === 0 || i === 12 || i === 24;
        for (const useCandidate of [candidateFirst, !candidateFirst]) {
          colorHost.editColorOffsets = useCandidate ? countedColorMethod : () => undefined;
          const beforeRows = rowCalls;
          const start = performance.now();
          output.composeMiddle(stack, blend);
          output.render(ctx);
          const elapsed = performance.now() - start;
          if (i === 0) first[useCandidate ? "candidate" : "fallback"] = elapsed;
          if (i >= 5) (useCandidate ? candidate : fallback).push(elapsed);
          const calls = rowCalls - beforeRows;
          if (useCandidate) candidateRows += calls;
          else fallbackRows += calls;
          if (sample) {
            const pixels = new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data);
            if (pair && !pixels.every((value, j) => pair?.[j] === value)) throw Error("twoColorPair");
            pair = pixels;
          }
        }
        if (sample && pair) {
          full.call(output, stack, undefined, true);
          output.render(ctx);
          const pixels = ctx.getImageData(0, 0, width, height).data;
          if (!pixels.every((value, j) => pair?.[j] === value)) throw Error("twoColorFull");
        }
      }
      const expectedMaps = !addThirdColor && columns * height >= 65_536 ? 25 : 0;
      const expectedCandidateRows = expectedMaps ? 0 : 25 * height;
      if (successfulMaps !== expectedMaps) throw Error("twoColorPath");
      if (candidateRows !== expectedCandidateRows || fallbackRows !== 25 * height)
        throw Error("twoColorRows");
      return {
        columns, addThirdColor, first, fallback: stats(fallback), candidate: stats(candidate),
        successfulMaps, fallbackRows, candidateRows,
      };
    } finally {
      colorHost.editColorOffsets = originalColorMethod;
    }
  },
  profileInputPreview(scene: "penCurve" | "brushCurve" | "enclosedFill", layerCount: 5 | 10 = 10) {
    const width = 1920, height = 1080;
    const surface = document.createElement("canvas");
    surface.width = width;
    surface.height = height;
    const ctx = surface.getContext("2d");
    if (!ctx) throw Error("context");
    const ids = Array.from({ length: layerCount }, () => LayerId.parse(crypto.randomUUID()));
    const targetIndex = Math.floor((layerCount - 1) / 2);
    const target = ids[targetIndex];
    if (!target) throw Error("target");
    const initial = DrawingDocument.parse({
      ...documentMeta,
      drawingId: crypto.randomUUID(),
      width,
      height,
      revision: 0,
      background: "#ffffffff",
      orderedLayers: ids.map((id, i) => ({
        id, name: String(i), visible: true, locked: false, opacity: 1, blendMode: "normal",
      })),
    });
    const engine = createPenDocument(initial);
    const applyFill = (layerId: LayerId, color: string) => {
      const operation = DrawingOperation.parse({
        formatVersion: 1, drawingId: initial.drawingId, opId: crypto.randomUUID(),
        baseRevision: engine.getDocumentMeta().revision, kind: "fill",
        payload: { layerId, at: { x: 0, y: 0, pressure: 1 }, color, tolerance: 0 },
      });
      if (!engine.applyOperation(operation).ok) throw Error("layerFill");
    };
    for (const [i, id] of ids.entries()) {
      if (!id) throw Error("layer");
      const color = i < targetIndex ? ["#17324dff", "#28435eff", "#394f6fff", "#4a5b80ff"][i % 4] : i === targetIndex ? "#172a43ff" : `#${(30 + (i % 20)).toString(16).padStart(2, "0")}557322`;
      if (!color) throw Error("layerColor");
      applyFill(id, color);
    }
    if (!engine.selectLayer(target).ok) throw Error("selectLayer");
    const point = (x: number, y: number) => ({ x: x / (width - 1), y: y / (height - 1), pressure: 1 });
    const inputPath = (points: ReturnType<typeof point>[], tool: "pen" | "brush", color: string, sizePx: number) => {
      if (!engine.setTool({ tool, layerId: target, color, sizePx }).ok) throw Error("setTool");
      const start = performance.now();
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        if (!p) throw Error("point");
        const kind: "down" | "move" | "up" = i === 0 ? "down" : i === points.length - 1 ? "up" : "move";
        if (!engine.input({ kind, pointerId: 7, point: p }).ok) throw Error("input");
      }
      return performance.now() - start;
    };
    let strokeOperation = 0, fillOperation: number | undefined;
    if (scene === "enclosedFill") {
      const left = 640, top = 360, right = 960, bottom = 610;
      const outline = [
        ...Array.from({ length: 25 }, (_, i) => point(left + ((right - left) * i) / 24, top)),
        ...Array.from({ length: 24 }, (_, i) => point(right, top + ((bottom - top) * (i + 1)) / 24)),
        ...Array.from({ length: 24 }, (_, i) => point(right - ((right - left) * (i + 1)) / 24, bottom)),
        ...Array.from({ length: 24 }, (_, i) => point(left, bottom - ((bottom - top) * (i + 1)) / 24)),
      ];
      strokeOperation = inputPath(outline, "pen", "#e34532ff", 3);
      // The fill scenario measures its own pixel operation after the outline is committed.
      engine.render(ctx);
      const readPixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
      const insideBefore = readPixel((left + right) / 2, (top + bottom) / 2);
      const outsideBefore = readPixel(400, 500);
      if (!engine.setTool({ tool: "fill", layerId: target, color: "#39a95fff", tolerance: 0 }).ok) throw Error("fillTool");
      const start = performance.now();
      for (const kind of ["down", "up"] as const)
        if (!engine.input({ kind, pointerId: 8, point: point((left + right) / 2, (top + bottom) / 2) }).ok) throw Error("fillInput");
      fillOperation = performance.now() - start;
      engine.render(ctx);
      const insideAfter = readPixel((left + right) / 2, (top + bottom) / 2);
      const outsideAfter = readPixel(400, 500);
      if (insideAfter.every((value, i) => value === insideBefore[i])) throw Error("fillDidNotChangeInterior");
      if (!outsideAfter.every((value, i) => value === outsideBefore[i])) throw Error("fillEscapedOutline");
    } else {
      const points = Array.from({ length: 65 }, (_, i) => {
        const t = i / 64;
        const x = 420 + 760 * t;
        const y = 300 + 300 * t + 95 * Math.sin(t * Math.PI * 2);
        return point(x, y);
      });
      strokeOperation = inputPath(points, scene === "penCurve" ? "pen" : "brush", "#ee5533d8", scene === "penCurve" ? 9 : 34);
    }

    type ColorMethod = (this: Raster) => { first: number; second: number } | undefined;
    const colorHost = Raster.prototype as unknown as { editColorOffsets: ColorMethod };
    const originalColorMethod = colorHost.editColorOffsets;
    const originalRecompose = Raster.prototype.recompose;
    let successfulMaps = 0, rowCorrections = 0, correctedPixels = 0;
    colorHost.editColorOffsets = function () {
      const result = originalColorMethod.call(this);
      if (result) successfulMaps++;
      return result;
    };
    const countedColorMethod = colorHost.editColorOffsets;
    Raster.prototype.recompose = function (layers, bounds, base) {
      if (bounds) {
        rowCorrections++;
        correctedPixels += bounds.right - bounds.left + 1;
      }
      return originalRecompose.call(this, layers, bounds, base);
    };
    const fallback: number[] = [], candidate: number[] = [];
    const fallbackSetup: number[] = [], candidateSetup: number[] = [];
    const fallbackTotal: number[] = [], candidateTotal: number[] = [];
    let candidateMaps = 0, candidateRows = 0, fallbackRows = 0;
    let candidatePixels = 0, fallbackPixels = 0;
    const first = { fallback: 0, candidate: 0 };
    try {
      // Three warmup pairs and twelve alternating measured pairs. Pixel readback is outside timing.
      for (let i = 0; i < 15; i++) {
        const sample = i === 0 || i === 7 || i === 14;
        let pairPixels: Uint8ClampedArray | undefined;
        for (const useCandidate of (i % 2 === 0 ? [true, false] : [false, true])) {
          colorHost.editColorOffsets = useCandidate ? countedColorMethod : () => undefined;
          const beforeMaps = successfulMaps, beforeRows = rowCorrections, beforePixels = correctedPixels;
          const totalStart = performance.now();
          if (!engine.previewFilter({ target, preset: "invert", intensity: 0.35 + (i % 3) * 0.1 }).ok) throw Error("previewFilter");
          const prepared = performance.now();
          engine.render(ctx);
          const end = performance.now();
          const elapsed = end - prepared;
          const setupElapsed = prepared - totalStart, totalElapsed = end - totalStart;
          if (i === 0) first[useCandidate ? "candidate" : "fallback"] = totalElapsed;
          if (i >= 3) {
            (useCandidate ? candidate : fallback).push(elapsed);
            (useCandidate ? candidateSetup : fallbackSetup).push(setupElapsed);
            (useCandidate ? candidateTotal : fallbackTotal).push(totalElapsed);
          }
          const maps = successfulMaps - beforeMaps, rows = rowCorrections - beforeRows;
          const pixels = correctedPixels - beforePixels;
          if (useCandidate) { candidateMaps += maps; candidateRows += rows; candidatePixels += pixels; }
          else { fallbackRows += rows; fallbackPixels += pixels; }
          if (sample) {
            const pixels = new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data);
            if (pairPixels && !pixels.every((value, j) => pairPixels?.[j] === value)) throw Error("inputPreviewParity");
            pairPixels = pixels;
          }
        }
      }
      if (fallbackRows === 0) throw Error("inputPreviewFallbackPath");
      if (candidateMaps > 0 ? candidateRows !== 0 : candidateRows === 0) throw Error("inputPreviewCandidatePath");
      return {
        scene, layerCount, strokeOperation, fillOperation,
        preview: {
          first,
          fallback: { setup: stats(fallbackSetup), render: stats(fallback), total: stats(fallbackTotal) },
          candidate: { setup: stats(candidateSetup), render: stats(candidate), total: stats(candidateTotal) },
        },
        candidateMaps, candidateRows, fallbackRows,
        intervalPixelsPerPreview: {
          candidate: candidatePixels / 15,
          fallback: fallbackPixels / 15,
        },
      };
    } finally {
      colorHost.editColorOffsets = originalColorMethod;
      Raster.prototype.recompose = originalRecompose;
      engine.cancelFilterPreview();
    }
  },
  profileContinuousInput(colorCount: 1 | 2 | 4 | 8, layerCount: 5 | 10 = 10, thirdColorAtEnd = false) {
    if (thirdColorAtEnd && colorCount !== 2) throw Error("lateThirdColorCount");
    const width = 1920, height = 1080, strokeCount = 20, warmup = 4;
    const surface = document.createElement("canvas");
    surface.width = width;
    surface.height = height;
    const ctx = surface.getContext("2d");
    if (!ctx) throw Error("context");
    const ids = Array.from({ length: layerCount }, () => LayerId.parse(crypto.randomUUID()));
    const targetIndex = Math.floor((layerCount - 1) / 2);
    const target = ids[targetIndex];
    if (!target) throw Error("target");
    const initial = DrawingDocument.parse({
      ...documentMeta,
      drawingId: crypto.randomUUID(),
      width,
      height,
      revision: 0,
      background: "#ffffffff",
      orderedLayers: ids.map((id, i) => ({
        id, name: String(i), visible: true, locked: false, opacity: 1, blendMode: "normal",
      })),
    });
    const engine = createPenDocument(initial);
    const applyFill = (layerId: LayerId, color: string) => {
      const operation = DrawingOperation.parse({
        formatVersion: 1, drawingId: initial.drawingId, opId: crypto.randomUUID(),
        baseRevision: engine.getDocumentMeta().revision, kind: "fill",
        payload: { layerId, at: { x: 0, y: 0, pressure: 1 }, color, tolerance: 0 },
      });
      if (!engine.applyOperation(operation).ok) throw Error("layerFill");
    };
    for (const [i, id] of ids.entries()) {
      if (!id) throw Error("layer");
      const color = i < targetIndex ? ["#17324dff", "#28435eff", "#394f6fff", "#4a5b80ff"][i % 4] : i === targetIndex ? "#172a43ff" : `#${(30 + (i % 20)).toString(16).padStart(2, "0")}557322`;
      if (!color) throw Error("layerColor");
      applyFill(id, color);
    }
    if (!engine.selectLayer(target).ok) throw Error("selectLayer");

    type ColorMethod = (this: Raster) => { first: number; second: number } | null | undefined;
    const colorHost = Raster.prototype as unknown as { editColorOffsets: ColorMethod };
    const originalColorMethod = colorHost.editColorOffsets;
    const originalRecompose = Raster.prototype.recompose;
    let candidateMaps = 0, candidateScans = 0, rejectedScans = 0;
    let candidateRows = 0, fallbackRows = 0, candidatePixels = 0, fallbackPixels = 0;
    colorHost.editColorOffsets = function () {
      const result = originalColorMethod.call(this);
      candidateScans++;
      if (result) candidateMaps++;
      else if (result === undefined) rejectedScans++;
      return result;
    };
    const countedColorMethod = colorHost.editColorOffsets;
    Raster.prototype.recompose = function (layers, bounds, base) {
      if (bounds) correctedPixels += bounds.right - bounds.left + 1;
      return originalRecompose.call(this, layers, bounds, base);
    };
    const strokeTimes: number[] = [], candidateRender: number[] = [], fallbackRender: number[] = [];
    const candidateTotal: number[] = [], fallbackTotal: number[] = [];
    let correctedPixels = 0;
    const palette = ["#ee5533ff", "#38a95fff", "#3656e8ff", "#e1bd35ff", "#a840cfff", "#28b9b9ff", "#dc8733ff", "#4854b8ff"];
    try {
      for (let pass = 0; pass < strokeCount; pass++) {
        const color = palette[thirdColorAtEnd ? (pass === strokeCount - 1 ? 1 : 0) : pass % colorCount];
        if (!color || !engine.setTool({ tool: "pen", layerId: target, color, sizePx: 9 }).ok) throw Error("setTool");
        const point = (x: number, y: number) => ({ x: x / (width - 1), y: y / (height - 1), pressure: 1 });
        const shiftX = (pass % 4) * 2, shiftY = Math.floor(pass / 4) * 2;
        const points = thirdColorAtEnd && pass === strokeCount - 1
          ? [point(1180 + shiftX, 600 + shiftY), point(1180 + shiftX, 600 + shiftY)]
          : Array.from({ length: 65 }, (_, i) => {
              const t = i / 64;
              return point(420 + 760 * t + shiftX, 300 + 300 * t + 95 * Math.sin(t * Math.PI * 2) + shiftY);
            });
        const inputStart = performance.now();
        for (let i = 0; i < points.length; i++) {
          const p = points[i];
          if (!p) throw Error("point");
          const kind: "down" | "move" | "up" = i === 0 ? "down" : i === points.length - 1 ? "up" : "move";
          if (!engine.input({ kind, pointerId: 7, point: p }).ok) throw Error("input");
        }
        strokeTimes.push(performance.now() - inputStart);

        const sample = pass === 0 || pass === 10 || pass === strokeCount - 1;
        let pairPixels: Uint8ClampedArray | undefined;
        for (const useCandidate of (pass % 2 === 0 ? [true, false] : [false, true])) {
          colorHost.editColorOffsets = useCandidate ? countedColorMethod : () => undefined;
          const beforeRows = correctedPixels;
          const totalStart = performance.now();
          if (!engine.previewFilter({ target, preset: "invert", intensity: 0.4 }).ok) throw Error("previewFilter");
          const prepared = performance.now();
          engine.render(ctx);
          const end = performance.now();
          const elapsed = end - prepared, total = end - totalStart, rows = correctedPixels - beforeRows;
          if (pass >= warmup) {
            (useCandidate ? candidateRender : fallbackRender).push(elapsed);
            (useCandidate ? candidateTotal : fallbackTotal).push(total);
            if (useCandidate) { candidateRows += rows; candidatePixels += correctedPixels - beforeRows; }
            else { fallbackRows += rows; fallbackPixels += correctedPixels - beforeRows; }
          }
          if (sample) {
            const pixels = new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data);
            if (pairPixels && !pixels.every((value, j) => pairPixels?.[j] === value)) throw Error("continuousInputParity");
            pairPixels = pixels;
          }
        }
      }
      const expectedMaps = colorCount === 1 ? strokeCount : thirdColorAtEnd ? strokeCount - 1 : 1;
      const expectedRejected = thirdColorAtEnd ? 1 : colorCount === 1 ? 0 : strokeCount - 1;
      if (candidateMaps !== expectedMaps || rejectedScans !== expectedRejected) throw Error("continuousInputColorPath");
      if (fallbackRows === 0 || (expectedMaps === strokeCount ? candidateRows !== 0 : candidateRows === 0)) throw Error("continuousInputRows");
      return {
        colorCount, layerCount, strokeCount, thirdColorAtEnd,
        input: stats(strokeTimes.slice(warmup)),
        candidate: { render: stats(candidateRender), total: stats(candidateTotal) },
        fallback: { render: stats(fallbackRender), total: stats(fallbackTotal) },
        candidateMaps, candidateScans, rejectedScans, candidateRows, fallbackRows,
        intervalPixelsPerPreview: { candidate: candidatePixels / (strokeCount - warmup), fallback: fallbackPixels / (strokeCount - warmup) },
      };
    } finally {
      colorHost.editColorOffsets = originalColorMethod;
      Raster.prototype.recompose = originalRecompose;
      engine.cancelFilterPreview();
    }
  },
  profileFill(scene: "direct" | "fill" | "area" | "overArea" | "overHalf" | "rows" | "overRows") {
    type ColorMethod = (this: Raster) => { first: number; second: number } | undefined;
    const colorHost = Raster.prototype as unknown as { editColorOffsets: ColorMethod };
    const originalColorMethod = colorHost.editColorOffsets;
    colorHost.editColorOffsets = () => undefined;
    const tall = scene === "rows" || scene === "overRows";
    const surface = document.createElement("canvas");
    surface.width = tall ? 960 : 1920;
    surface.height = tall ? 2160 : 1080;
    const { width, height } = surface;
    const ctx = surface.getContext("2d");
    if (!ctx) throw Error("context");
    const at = { x: 0, y: 0, pressure: 1 };
    const layerId = LayerId.parse(crypto.randomUUID());
    const fill = (raster: Raster, color: string) => raster.fill({ at, color, tolerance: 0, layerId });
    const target = new Raster(width, height, "#00000000");
    fill(target, "#12345680");
    const top = new Raster(width, height, "#00000000");
    fill(top, "#22334410");
    const line = (x: number, y: number, endX: number, endY: number) => {
      const point = (a: number, b: number) => ({ x: a / (width - 1), y: b / (height - 1), pressure: 1 });
      top.draw({ tool: "pen", color: "#fc1e4aff", sizePx: 1 }, point(x, y), point(endX, endY), new Uint8Array(width * height));
    };
    const costs: number[] = [];
    const noops: number[] = [];
    if (scene === "direct") {
      for (let i = 0; i < 25; i++) {
        const color = i % 2 ? "#99887740" : "#182838ac";
        const start = performance.now();
        fill(top, color);
        const middle = performance.now();
        top.fill({ at, color, tolerance: 0.1, layerId });
        const end = performance.now();
        if (!top.isSolidFill()) throw Error("directFill");
        if (i >= 5) {
          costs.push(middle - start);
          noops.push(end - middle);
        }
      }
    } else if (scene === "fill") {
      line(0, 20, width - 1, 20);
      for (let i = 0; i < 25; i++) {
        const start = performance.now();
        fill(top, i % 2 ? "#99887740" : "#182838ac");
        if (i >= 5) costs.push(performance.now() - start);
      }
    } else if (tall) line(0, 0, 0, scene === "rows" ? 2047 : 2048);
    else {
      line(0, 0, 0, height - 1);
      const x = scene === "area" ? 239 : scene === "overArea" ? 240 : 960;
      line(x, 0, x, height - 1);
    }
    const active = { raster: target, opacity: 1, table: new Uint8Array(256) };
    const stack = [active, { raster: top, opacity: 1 }];
    for (let i = 0; i < 8; i++) {
      const raster = new Raster(width, height, "#00000000");
      fill(raster, "#22334410");
      stack.push({ raster, opacity: 1 });
    }
    const output = new Raster(width, height, "#ffffffff");
    if (!output.cacheOpaqueBase([])) throw Error("prefix");
    const original = output.recompose;
    let full = 0, corrected = 0;
    output.recompose = function (layers, bounds, base) {
      if (!bounds) full++;
      else corrected += bounds.right - bounds.left + 1;
      original.call(this, layers, bounds, base);
    };
    const blend = new UniformBlend();
    const times: number[] = [];
    let first = 0;
    try {
    for (let i = 0; i < 25; i++) {
      for (let c = 0; c < 256; c++) active.table[c] = Math.round(c + (255 - 2 * c) * (i / 24));
      const start = performance.now();
      output.composeMiddle(stack, blend);
      output.render(ctx);
      const elapsed = performance.now() - start;
      if (i === 0) first = elapsed;
      if (i >= 5) times.push(elapsed);
    }
    const preview = ctx.getImageData(0, 0, width, height).data;
    original.call(output, stack);
    output.render(ctx);
    if (!ctx.getImageData(0, 0, width, height).data.every((c, i) => preview[i] === c)) throw Error("fillPixels");
    const expected = {
      direct: 0,
      fill: 21 * width,
      area: 240 * height,
      overArea: 241 * height,
      overHalf: 0,
      rows: 2048,
      overRows: 0,
    }[scene];
    if (full !== (expected || scene === "direct" ? 0 : 25) || corrected !== 25 * expected) throw Error("fillPath");
    return { first, full, corrected, fill: costs.length ? stats(costs) : undefined, noop: noops.length ? stats(noops) : undefined, total: stats(times) };
    } finally {
      colorHost.editColorOffsets = originalColorMethod;
    }
  },
  profileProduct(edited: boolean | "diagonal" | "apart" = false) {
    const surface = document.createElement("canvas");
    surface.width = 1920;
    surface.height = 1080;
    const ctx = surface.getContext("2d");
    if (!ctx) throw Error("context");
    const ids = Array.from({ length: 10 }, () => LayerId.parse(crypto.randomUUID()));
    const target = ids[5];
    if (!target) throw Error("target");
    const initial = DrawingDocument.parse({
      ...documentMeta,
      background: "#ffffffff",
      orderedLayers: ids.map((id, i) => ({
        id,
        name: String(i),
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: "normal",
      })),
    });
    const prepare = Raster.prototype.prepareUniformBlend;
    const verify = Raster.prototype.verifySolidPixels;
    const reports = [];
    const history: DrawingOperationType[] = [];
    const samples = edited ? 20 : 50;
    let reference = "";
    for (const legacy of edited ? [false] : [true, false]) {
      const engine = createPenDocument(initial);
      let scans = 0,
        preparations = 0;
      const apply = (kind: string, payload: unknown) => {
        const op = DrawingOperation.parse({
          formatVersion: 1,
          drawingId: initial.drawingId,
          opId: crypto.randomUUID(),
          baseRevision: engine.getDocumentMeta().revision,
          kind,
          payload,
        });
        if (!engine.applyOperation(op).ok) throw Error(kind);
      };
      if (legacy || edited) {
        engine.onCommittedOperation((op) => history.push(op));
        for (const [i, layerId] of ids.entries()) {
          const point = { x: i / 20, y: 0.5, pressure: 1 };
          if (i >= 10)
            apply("fill", { layerId, at: point, color: i === 10 ? "#12345680" : "#22334410", tolerance: 0 });
          else {
            if (!engine.setTool({ tool: "pen", layerId, sizePx: 1, color: "#923304ff" }).ok)
              throw Error("tool");
            for (const kind of ["down", "up"] as const)
              if (!engine.input({ kind, pointerId: 1, point }).ok) throw Error("input");
          }
        }
      } else {
        for (const op of history.slice(0, 20))
          if (!engine.replay({ operation: op, resultingRevision: op.baseRevision + 1 }).ok)
            throw Error("replay");
      }
      Raster.prototype.prepareUniformBlend = function (cache, opacity) {
        preparations++;
        return legacy ? cache.prepare(this.bytes, opacity) : prepare.call(this, cache, opacity);
      };
      Raster.prototype.verifySolidPixels = function () {
        scans++;
        return verify.call(this);
      };
      try {
        const show = (layerId: LayerId, visible: boolean) => apply("layerVisibility", { layerId, visible });
        for (const layerId of ids.slice(10)) show(layerId, false);
        for (const layerId of ids.slice(10)) {
          show(layerId, true);
          if (!engine.previewFilter({ target: layerId, preset: "invert", intensity: 0.7 }).ok)
            throw Error("top");
          engine.render(ctx);
          engine.cancelFilterPreview();
          show(layerId, false);
        }
        for (const layerId of ids.slice(10)) show(layerId, true);
        if (edited) {
          const layerId = ids[11];
          if (!layerId || !engine.setTool({ tool: "pen", layerId, color: "#fc1e4aff", sizePx: 5 }).ok)
            throw Error("tool");
          const stroke = (x: number, y: number, endX: number, endY: number) => {
            for (const kind of ["down", "up"] as const) {
              const point = kind === "down" ? { x, y, pressure: 1 } : { x: endX, y: endY, pressure: 1 };
              if (!engine.input({ kind, pointerId: 1, point }).ok) throw Error("stroke");
            }
          };
          if (edited === "diagonal") stroke(0, 0, 1, 1);
          else if (edited === "apart") {
            stroke(0.01, 0.01, 0.12, 0.01);
            stroke(0.88, 0.99, 0.99, 0.99);
          } else stroke(0.41, 0.5, 0.59, 0.5);
        }
        scans = 0;
        const compose = Raster.prototype.recompose;
        let corrections = 0,
          correctedPixels = 0,
          fullFrames = 0;
        if (edited)
          Raster.prototype.recompose = function (layers, bounds, base) {
            if (!base || layers.length !== 10) throw Error("editStack");
            if (bounds) {
              if (edited === true && (bounds.right - bounds.left > 360 || bounds.bottom - bounds.top > 8))
                throw Error("editBounds");
              corrections++;
              correctedPixels += (bounds.right - bounds.left + 1) * (bounds.bottom - bounds.top + 1);
            } else fullFrames++;
            compose.call(this, layers, bounds, base);
          };
        let report: ReturnType<typeof measurePreview>;
        try {
          report = measurePreview(engine, target, ctx, samples);
        } finally {
          Raster.prototype.recompose = compose;
        }
        const { first, total, lutAndCompose } = report;
        const row = ctx.getImageData(0, 540, 1920, 1).data.join(",");
        if (edited) {
          const expected = edited === "diagonal" ? 1080 : edited === "apart" ? 10 : 5;
          if (fullFrames || corrections !== (samples + 5) * expected) throw Error("editPath");
          const preview = ctx.getImageData(0, 0, 1920, 1080).data;
          if (!engine.commitFilter().ok) throw Error("commit");
          engine.render(ctx);
          const full = ctx.getImageData(0, 0, 1920, 1080).data;
          if (!full.every((value, i) => value === preview[i])) throw Error("fullPixels");
        } else if (legacy) reference = row;
        else if (row !== reference) throw Error("productPixels");
        if (preparations !== 10 || scans !== (legacy ? 10 * (samples + 5) : 0))
          throw Error(`productPath ${preparations}/${scans}`);
        reports.push({
          legacy,
          preparations,
          scans,
          corrections,
          fullFrames,
          correctedPixels,
          first,
          total,
          lutAndCompose,
        });
      } finally {
        Raster.prototype.prepareUniformBlend = prepare;
        Raster.prototype.verifySolidPixels = verify;
      }
    }
    return reports;
  },
  profileSolid() {
    const width = 1920,
      height = 1080;
    const surface = document.createElement("canvas");
    surface.width = width;
    surface.height = height;
    const ctx = surface.getContext("2d");
    if (!ctx) throw Error("context");
    const result = new Raster(width, height, "#ffffffff");
    const layer = () => ({ raster: new Raster(width, height, "#00000000"), opacity: 1 });
    const lower = Array.from({ length: 19 }, layer),
      under = lower.slice(0, 10),
      above = lower.slice(10);
    const target = layer();
    const template = above[0];
    if (!template) throw Error("layers");
    const layerId = LayerId.parse(crypto.randomUUID());
    const fill = (raster: Raster, color: string) =>
      raster.fill({ color, layerId, at: { x: 0, y: 0, pressure: 1 }, tolerance: 0 });
    const coverage = new Uint8Array(width * height);
    const mark = (raster: Raster, x: number) => {
      const p = { x, y: 0.5, pressure: 1 };
      raster.draw({ tool: "pen", color: "#751329ff", sizePx: 1 }, p, p, coverage);
    };
    fill(target.raster, "#12345680");
    fill(template.raster, "#22334480");
    for (const entry of above.slice(1)) entry.raster.copyFrom(template.raster);
    for (const [i, entry] of under.entries()) mark(entry.raster, i / 10);
    const reports = [];
    for (const scene of ["middle", "editedMiddle", "ordinary", "editedOrdinary"]) {
      const ordinary = scene === "ordinary" || scene === "editedOrdinary";
      if (scene === "editedMiddle") mark(template.raster, 1);
      if (scene === "ordinary") {
        template.raster.clear();
        fill(template.raster, "#223344ff");
        for (const entry of lower) entry.raster.copyFrom(template.raster);
      }
      if (scene === "editedOrdinary") {
        coverage.fill(0);
        for (const [i, entry] of lower.entries()) mark(entry.raster, i / 19);
      }
      const cache = new UniformBlend();
      const prepare = cache.forAlpha.bind(cache);
      let lut = 0,
        validation = 0;
      for (const { raster } of [target, ...lower])
        raster.isSolidFill = function () {
          const start = performance.now();
          const value = Raster.prototype.isSolidFill.call(this);
          validation += performance.now() - start;
          return value;
        };
      cache.forAlpha = (alpha, opacity) => {
        const start = performance.now();
        const table = prepare(alpha, opacity);
        lut += performance.now() - start;
        return table;
      };
      const build = Raster.prototype.solidMap;
      let hits = 0;
      result.solidMap = function (layers) {
        const start = performance.now();
        const value = build.call(this, layers);
        if (value) hits++;
        lut += performance.now() - start - validation;
        return value;
      };
      const frames = [];
      for (let i = 0; i < 25; i++) {
        lut = 0;
        validation = 0;
        const start = performance.now();
        if ((ordinary || !i) && !result.cacheOpaqueBase(ordinary ? lower : under, ordinary))
          throw Error("base");
        const cached = performance.now();
        if (ordinary) result.composeTop({ ...target, opacity: 0.5 }, cache);
        else {
          const intensity = i / 24;
          const table = Uint8Array.from({ length: 256 }, (_, c) => Math.round(c + intensity * (255 - 2 * c)));
          lut = performance.now() - cached;
          result.composeMiddle([{ ...target, table }, ...above], cache);
        }
        const composed = performance.now();
        result.render(ctx);
        const end = performance.now();
        frames.push({
          scan: cached - start + (ordinary ? 0 : validation),
          lut,
          compose: composed - cached - lut - (ordinary ? 0 : validation),
          publish: end - composed,
          total: end - start,
        });
      }
      if (hits !== (scene === "middle" ? 25 : 0)) throw Error("solidPath");
      const warm = frames.slice(5);
      const metrics = (["scan", "lut", "compose", "publish", "total"] as const).map((key) => [
        key,
        stats(warm.map((f) => f[key])),
      ]);
      reports.push({
        scene,
        first: frames[0],
        ...Object.fromEntries(metrics),
        pixel: ctx.getImageData(0, 540, 1, 1).data.join(","),
      });
    }
    return reports;
  },
  profileFullRender(compare = false, middle = false) {
    const width = 1920, height = 1080;
    const surface = document.createElement("canvas");
    surface.width = width;
    surface.height = height;
    const ctx = surface.getContext("2d");
    if (!ctx) throw Error("context");
    const result = new Raster(width, height, "#ffffffff");
    const lower = Array.from({ length: 19 }, () => ({ raster: new Raster(width, height, "#00000000"), opacity: 1 }));
    const top = [{ raster: new Raster(width, height, "#00000000"), opacity: 0.5 }];
    const fill = (raster: Raster, color: string) => raster.fill({
      layerId: LayerId.parse(crypto.randomUUID()), color, at: {x: 0,y: 0,pressure: 1}, tolerance: 0,
    });
    const target = top[0];
    const first = lower[0];
    if (!target || !first) throw Error("layers");
    fill(target.raster, "#12345680");
    const coverage = new Uint8Array(width * height);
    const reports = [];
    const cache = new UniformBlend();
    const invert = Uint8Array.from({ length: 256 }, (_, value) => 255 - value);
    if (middle) {
      for (const scene of [
        "five",
        "twenty",
        "spread",
        "dense",
        "cover",
        "translucent",
        "edited",
        "wideEdit",
        "ordinary",
      ]) {
        const split = scene === "five" ? 2 : 10;
        const under = lower.slice(0, split);
        const above = lower.slice(split, scene === "five" ? 4 : 19);
        coverage.fill(0);
        for (const [i, entry] of lower.entries()) {
          entry.raster.clear();
          const point = { x: i / 19, y: scene === "spread" ? (i % 2 ? 0 : 1) : 0.5, pressure: 1 };
          entry.raster.draw({ tool: "pen", sizePx: 1, color: "#223344ff" }, point, point, coverage);
        }
        const translucent = scene === "translucent" || scene === "edited" || scene === "wideEdit";
        if (scene === "dense" || translucent || scene === "ordinary") {
          const template = translucent ? above[0] : first;
          if (!template) throw Error("template");
          template.raster.clear();
          fill(template.raster, translucent ? "#22334480" : "#223344ff");
          for (const entry of scene === "ordinary" ? lower : above) entry.raster.copyFrom(template.raster);
          if (scene === "wideEdit") {
            template.raster.draw(
              { tool: "pen", color: "#751329ff", sizePx: 3 },
              { x: 0, y: 0, pressure: 1 },
              { x: 1, y: 1, pressure: 1 },
              coverage,
            );
          } else if (scene === "edited") {
            const point = { x: 1, y: 0.5, pressure: 1 };
            template.raster.draw({ tool: "pen", color: "#751329ff", sizePx: 1 }, point, point, coverage);
          }
        }
        const cover = scene === "cover" ? above.at(-2) : undefined;
        if (cover) {
          cover.raster.clear();
          fill(cover.raster, "#93ac18ff");
        }
        const active = { raster: target.raster, opacity: 1, table: invert };
        const stack = [
          active,
          ...above.map((layer) => (layer === cover ? { ...layer, table: invert } : layer)),
        ];
        const half = Uint8Array.from({ length: 256 }, () => 128);
        const a: number[] = [],
          b: number[] = [];
        const session = new UniformBlend();
        let bounded = 0,
          full = 0,
          ordinary = 0;
        const original = result.recompose;
        let measuring = false;
        let maps = 0;
        result.solidMap = function (layers) {
          const value = Raster.prototype.solidMap.call(this, layers);
          if (value) maps++;
          return value;
        };
        result.recompose = function (layers, bounds, base) {
          if (measuring) {
            if (cover && (layers.length !== 2 || layers[0]?.raster !== cover.raster))
              throw Error("coverPath");
            if (bounds) bounded++;
            else full++;
          }
          original.call(this, layers, bounds, base);
        };
        const run = (fast: boolean, cold: boolean) => {
          measuring = fast;
          const start = performance.now();
          if (scene === "ordinary") {
            if (!result.cacheOpaqueBase(lower, fast)) throw Error("ordinary");
            result.composeTop(target, session);
            if (fast) ordinary++;
          } else {
            if (cold && !result.cacheOpaqueBase(under)) throw Error("prefix");
            if (fast) result.composeMiddle(stack, session);
            else result.recompose(stack, undefined, true);
          }
          result.render(ctx);
          return performance.now() - start;
        };
        const firstA = run(false, true);
        const sample = () =>
          [0, 540, 1079].map((y) => ctx.getImageData(0, y, width, 1).data.join(",")).join("/");
        const pixel = sample();
        const firstB = run(true, true);
        if (pixel !== sample()) throw Error("middlePixels");
        for (let i = 1; i <= 24; i++) {
          active.table = i % 2 ? half : invert;
          const directFirst = i % 4 < 2;
          const one = run(!directFirst, false);
          const two = run(directFirst, false);
          if (i <= 4) continue;
          a.push(directFirst ? one : two);
          b.push(directFirst ? two : one);
        }
        result.recompose = original;
        const expectedBands =
          scene === "spread"
            ? 50
            : scene === "five" || scene === "twenty" || scene === "cover" || scene === "edited"
              ? 25
              : 0;
        if (
          bounded !== (scene === "wideEdit" ? 25 * height : expectedBands) ||
          full !== 0 ||
          maps !== (scene === "translucent" ? 25 : 0) ||
          ordinary !== (scene === "ordinary" ? 25 : 0)
        )
          throw Error("middlePath");
        reports.push({ scene, firstA, firstB, bounded, full, maps, ordinary, a: stats(a), b: stats(b) });
      }
      return reports;
    }
    const scenes = compare
      ? ["sparse", "filter", "opacity", "mixed", "late", "dense", "denseOpaque"]
      : ["empty", "one", "sparse", "dense"];
    for (const scene of scenes) {
      if (scene === "mixed" || scene === "late" || scene === "dense" || scene === "denseOpaque") {
        target.raster.clear();
        fill(target.raster, scene === "denseOpaque" ? "#123456ff" : "#12345680");
      }
      if (scene === "mixed" || scene === "late") {
        const point =
          scene === "mixed" ? { x: 1 / (width - 1), y: 0, pressure: 1 } : { x: 1, y: 1, pressure: 1 };
        target.raster.draw({ tool: "eraser", sizePx: 1, color: "#000000ff" }, point, point, coverage);
        if (target.raster.sampleColor(point) !== "#00000000") throw Error("missingHole");
      } else if (scene === "dense") {
        first.raster.clear();
        fill(first.raster, "#223344ff");
        for (const entry of lower.slice(1)) entry.raster.copyFrom(first.raster);
      } else {
        for (const [i, entry] of lower.entries()) {
          if (!(scene === "one" && i === 0) && !(scene === "sparse" && (compare || i > 0))) continue;
          const point = { x: i / 19, y: 0.5, pressure: 1 };
          entry.raster.draw({ tool: "pen", sizePx: 1, color: "#223344ff" }, point, point, coverage);
        }
      }
      if (compare) {
        const a: number[] = [],
          b: number[] = [],
          prep: number[] = [];
        const session = new UniformBlend();
        let hits = 0,
          lookups = 0;
        const lookup = result.previewOverOpaque;
        let arithmetic = 0;
        result.previewOverOpaque = (source, table, blend, opacity) => {
          if (blend) lookups++;
          else arithmetic++;
          lookup.call(result, source, table, blend, opacity);
        };
        const prepare = session.forAlpha.bind(session);
        session.forAlpha = (alpha, opacity) => {
          const start = performance.now();
          const value = prepare(alpha, opacity);
          prep.push(performance.now() - start);
          if (value) hits++;
          return value;
        };
        function run(fast: boolean, n: number) {
          if (!target || !ctx) throw Error("setup");
          const layer = {
            raster: target.raster,
            opacity: scene === "denseOpaque" ? 1 : scene === "opacity" && n % 2 ? 0.42 : 0.5,
            table: scene === "filter" ? invert : undefined,
          };
          const start = performance.now();
          if (!result.cacheOpaqueBase(lower, true)) throw Error("prefix");
          if (fast) result.composeTop(layer, session);
          else result.recompose([layer], undefined, true);
          result.render(ctx);
          return performance.now() - start;
        }
        const firstA = run(false, 0);
        const pixel = ctx.getImageData(0, 540, 1, 1).data.join(",");
        const firstB = run(true, 0);
        if (pixel !== ctx.getImageData(0, 540, 1, 1).data.join(",")) throw Error("topPixel");
        for (let n = 1; n <= 24; n++) {
          const directFirst = n % 4 < 2;
          const one = run(!directFirst, n);
          const two = run(directFirst, n);
          if (n <= 4) continue;
          a.push(directFirst ? one : two);
          b.push(directFirst ? two : one);
        }
        const expected = ["mixed", "late", "denseOpaque"].includes(scene) ? 0 : 25;
        if (
          prep.length !== expected ||
          hits !== expected ||
          lookups !== expected
        )
          throw Error("path");
        if (arithmetic !== 25 - expected) throw Error("fallback");
        result.previewOverOpaque = lookup;
        reports.push({
          scene,
          lookups,
          arithmetic,
          firstA,
          firstB,
          firstPrep: prep[0] ?? 0,
          prep: stats(prep.slice(5)),
          a: stats(a),
          b: stats(b),
        });
        continue;
      }
      const prefix: number[] = [], blend: number[] = [], publish: number[] = [], total: number[] = [];
      for (let n = -3; n < 20; n++) {
        const start = performance.now();
        if (!result.cacheOpaqueBase(lower,true)) throw Error("prefix");
        const cached = performance.now();
        result.composeTop(target, cache);
        const composed = performance.now();
        result.render(ctx);
        const end = performance.now();
        if (n < 0) continue;
        prefix.push(cached-start);
        blend.push(composed-cached);
        publish.push(end-composed);
        total.push(end-start);
      }
      const pixel = ctx.getImageData(0,540,1,1).data.join(",");
      if (pixel !== (scene === "empty" ? "196,204,213,255" : "30,51,73,255")) throw Error(scene+pixel);
      reports.push({scene,prefix:stats(prefix),blend:stats(blend),publish:stats(publish),total:stats(total)});
    }
    return reports;
  },
  checkRenderBuffers() {
    const Native = globalThis.ImageData;
    const run = (mode: "native" | "copy" | "throw") => {
      const raster = new Raster(2, 1, "#00000000");
      let allocations = 0;
      const makeContext = () => {
        const surface = document.createElement("canvas");
        surface.width = 2;
        surface.height = 1;
        const ctx = surface.getContext("2d");
        if (!ctx) throw Error("canvas");
        const create = ctx.createImageData.bind(ctx);
        ctx.createImageData = (...args: unknown[]) => {
          allocations++;
          return Reflect.apply(create,ctx,args);
        };
        return ctx;
      };
      const a = makeContext(), b = makeContext();
      const bytes = (ctx: CanvasRenderingContext2D) => Array.from(ctx.getImageData(0,0,2,1).data);
      if (mode !== "native") globalThis.ImageData = new Proxy(Native, {
        construct(_,args) {
          if (mode === "throw") throw new TypeError("no wrapped data");
          return new Native(new Uint8ClampedArray(args[0]),2,1);
        }
      });
      try {
        raster.bytes.set([18,52,86,255,255,0,0,128]);
        raster.render(a);
        raster.render(b);
        const first = bytes(a);
        raster.clear();
        raster.render(a);
        const cleared = bytes(a);
        const previous = bytes(b);
        raster.bytes.set([1,2,3,255,4,5,6,255]);
        raster.render(b);
        raster.render(a);
        return {allocations,first,cleared,previous,lastA:bytes(a),lastB:bytes(b)};
      } finally {
        globalThis.ImageData = Native;
      }
    };
    return [run("native"),run("copy"),run("throw")];
  },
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
  benchmarkLayers(count: number, measureFilter = false, compareBlend = "") {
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
    let opaque: ReturnType<typeof measurePreview> | undefined;
    let mixed: ReturnType<typeof measurePreview> | undefined;
    let middle: ReturnType<typeof measurePreview> | undefined;
    let halfOpacity: ReturnType<typeof measurePreview> | undefined;
    let blendReport: string | undefined;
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
      opaque = measurePreview(engine,lastLayer,context,200);
      if (rgb() !== "237,203,169,255") throw Error("previewPixel");
      engine.cancelFilterPreview();
      engine.render(context);
      if (rgb() !== "18,52,86,255") throw Error("cancelPixel");
      if (!engine.previewFilter({target:lastLayer,preset:"invert",intensity:1}).ok || !engine.commitFilter().ok) throw Error("commit");
      engine.render(context);
      if (rgb() !== "237,203,169,255") throw Error("committedPixel");
      if (count === 5 || compareBlend === "half" || compareBlend === "prefix") {
        if (!engine.undo().ok || !engine.clear().ok) throw Error("reset");
        const translucent = DrawingOperation.parse({...fill, opId:crypto.randomUUID(),baseRevision:engine.getDocumentMeta().revision,
          payload:{...fill.payload,color:"#12345680"}});
        if (!engine.applyOperation(translucent).ok) throw Error("mixedFill");
        const compare = (opacity: number, expected: string) => {
          const originalCompose = Raster.prototype.recompose;
          const original = Raster.prototype.prepareUniformBlend;
          const originalBlend = Raster.prototype.previewOverOpaque;
          const comparisons = [];
          const tmpTable = new Uint8ClampedArray(65536);
          const builds = [];
          for (let i = 1; i <= 100; i++) {
            const start = performance.now();
            writeBlendTable(tmpTable, i / 255);
            builds.push(performance.now() - start);
          }
          // Force the existing arithmetic fallback in the same page and document.
          for (const enable of [false, true, true, false, false, true]) {
            engine.cancelFilterPreview();
            let prep = 0;
            let preparations = 0;
            let frames = 0;
            Raster.prototype.recompose = function (layers, bounds, overOpaqueBase) {
              if (enable || opacity === 1 || !overOpaqueBase || layers.length !== 1 || layers[0]?.opacity !== opacity)
                throw Error("wrongCompositionPath");
              frames++;
              originalCompose.call(this, layers, bounds, overOpaqueBase);
            };
            Raster.prototype.previewOverOpaque = function (source, table, blend) {
              if (!enable && opacity !== 1) throw Error("wrongOpacityPath");
              if (Boolean(blend) !== enable) throw Error("wrongBlendPath");
              frames++;
              originalBlend.call(this, source, table, blend);
            };
            Raster.prototype.prepareUniformBlend = function (cache, actualOpacity) {
              if (actualOpacity !== opacity) throw Error("wrongBlendOpacity");
              preparations++;
              if (!enable) return undefined;
              const start = performance.now();
              const value = original.call(this, cache, actualOpacity);
              prep += performance.now() - start;
              if (!value) throw Error("missingLookup");
              return value;
            };
            try {
              const result = measurePreview(engine, lastLayer, context, 100);
              if (rgb() !== expected) throw Error("blendPixel");
              if (preparations !== 1 || frames !== 105) throw Error("blendCoverage");
              comparisons.push({ enable, prep, preparations, frames, first: result.first, ...result.total });
            } finally {
              Raster.prototype.prepareUniformBlend = original;
              Raster.prototype.previewOverOpaque = originalBlend;
              Raster.prototype.recompose = originalCompose;
            }
          }
          engine.cancelFilterPreview();
          blendReport = JSON.stringify({ opacity, builds: stats(builds), comparisons });
        };
        if (compareBlend === "1") compare(1, "246,229,212,255");
        mixed = measurePreview(engine,lastLayer,context,20);
        if(rgb() !== "246,229,212,255") throw Error("mixedPixel");
        engine.cancelFilterPreview();
        if (count === 5) {
          const reorder = DrawingOperation.parse({
            formatVersion: 1, drawingId: meta.drawingId, opId: crypto.randomUUID(),
            baseRevision: engine.getDocumentMeta().revision, kind: "layerReorder",
            payload: { layerId: lastLayer, index: 2 },
          });
          if (!engine.applyOperation(reorder).ok) throw Error("reorder");
          middle = measurePreview(engine, lastLayer, context, 20);
          if (rgb() !== "246,229,212,255") throw Error("middlePixel");
          engine.cancelFilterPreview();
          if (!engine.undo().ok) throw Error("restoreOrder");
        }
        const opacity = DrawingOperation.parse({
          formatVersion: 1, drawingId: meta.drawingId, opId: crypto.randomUUID(),
          baseRevision: engine.getDocumentMeta().revision, kind: "layerOpacity",
          payload: { layerId: lastLayer, opacity: 0.5 },
        });
        if (!engine.applyOperation(opacity).ok) throw Error("opacity");
        if (compareBlend === "half") compare(0.5, "250,242,233,255");
        if (compareBlend === "prefix") {
          const series = [];
          for (let run = 0; run < 3; run++) {
            engine.cancelFilterPreview();
            const start = performance.now();
            engine.render(context);
            const ordinary = performance.now() - start;
            if (rgb() !== "196,204,213,255") throw Error("ordinaryPixel");
            const { first, total } = measurePreview(engine, lastLayer, context, 100);
            if (rgb() !== "250,242,233,255") throw Error("prefixPixel");
            series.push({ ordinary, first, ...total });
          }
          blendReport = JSON.stringify(series);
          engine.cancelFilterPreview();
        }
        halfOpacity = measurePreview(engine, lastLayer, context, 20);
        if (rgb() !== "250,242,233,255") throw Error("halfOpacityPixel");
      }
    }
    return { opaque, mixed, middle, halfOpacity, blendReport, idle: stats(times), activeStrokeAndRender: stats(activeStrokeTimes), sampleCount: activeStrokeTimes.length, warmupSamples };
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
