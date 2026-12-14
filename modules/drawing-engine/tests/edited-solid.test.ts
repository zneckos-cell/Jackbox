import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { UniformBlend } from "../src/filters/uniform-blend.ts";
import { createPenDocument } from "../src/index.ts";
import { Raster } from "../src/raster.ts";

const width = 64,
  height = 40;
const layer = () => new Raster(width, height, "#00000000");
const output = () => new Raster(width, height, "#acda51ff");
const layerId = LayerId.parse(crypto.randomUUID());
const at = { x: 0, y: 0, pressure: 1 };
const fill = (raster: Raster, color: string) => raster.fill({ color, layerId, at, tolerance: 0 });
type ColorOffsets = { first: number; second: number } | null | undefined;
const scanSpy = (t: TestContext, raster: Raster) => {
  const target = raster as unknown as { editColorOffsets: () => ColorOffsets };
  const original = target.editColorOffsets;
  const outcomes: ColorOffsets[] = [];
  const mock = t.mock.method(target, "editColorOffsets", function (this: typeof target) {
    const result = original.call(this);
    outcomes.push(result);
    return result;
  });
  return { mock, outcomes };
};
function bytes(raster: Pick<Raster, "render">) {
  let pixels: Uint8ClampedArray | undefined;
  raster.render({
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: (image: ImageData) => {
      pixels = image.data.slice();
    },
  } as unknown as CanvasRenderingContext2D);
  assert.ok(pixels);
  return pixels;
}

test("D05 direct solid refills preserve the proof until a writable view escapes", () => {
  const raster = layer();
  fill(raster, "#12345680");
  raster.consumeDirtyBounds();
  const same = { at, layerId, color: "#12345680", tolerance: 0.1 };
  raster.fill(same);
  assert.equal(raster.consumeDirtyBounds(), undefined);
  assert.ok(raster.isSolidFill());
  raster.fill({ ...same, color: "#13345680" });
  assert.ok(raster.isSolidFill());
  assert.deepEqual(raster.consumeDirtyBounds(), { left: 0, top: 0, right: width - 1, bottom: height - 1 });
  const escaped = raster.bytes;
  escaped[4] = 0x14;
  assert.ok(!raster.isSolidFill());
  raster.fill({ ...same, color: "#13345680" });
  assert.equal(escaped[4], 0x13);
  assert.deepEqual(raster.consumeDirtyBounds(), { left: 1, top: 0, right: 1, bottom: 0 });
});

test("D05 local corrections cover every modified pixel across layers and abandon invalid regions", (t) => {
  const base = layer(),
    target = layer(),
    top = layer(),
    last = layer(),
    copy = layer();
  const actual = output(),
    reference = output(),
    cache = new UniformBlend();
  const table = Uint8Array.from({ length: 256 }, (_, c) => Math.round(c + 0.83 * (255 - 2 * c)));
  const dot = (raster: Raster, x: number, y: number, tool: "pen" | "brush" | "eraser" = "pen") => {
    const point = { x: x / (width - 1), y: y / (height - 1), pressure: 1 };
    raster.draw({ tool, color: "#ffd0647f", sizePx: 3 }, point, point, new Uint8Array(width * height));
    raster.consumeDirtyBounds();
  };
  fill(base, "#389671ff");
  fill(target, "#3912af80");
  fill(top, "#98aaccfe");
  fill(last, "#20387101");
  const prefix = [{ raster: base, opacity: 1, table }];
  assert.ok(actual.cacheOpaqueBase(prefix));
  const original = actual.bytes.slice();
  const compose = t.mock.method(actual, "recompose");
  const verify = (raster: Raster, expected: "patch" | "full") => {
    for (const opacity of [0.42, 0.5, 1]) {
      const stack = [
        { raster: target, opacity, table },
        { raster, opacity: 0.73 },
        { raster: last, opacity: 0.94, table },
      ];
      compose.mock.resetCalls();
      actual.composeMiddle(stack, cache);
      reference.recompose([...prefix, ...stack]);
      assert.deepEqual(bytes(actual), bytes(reference));
      assert.deepEqual(actual.bytes, original);
      assert.ok(compose.mock.callCount() > 0);
      if (expected === "full") assert.equal(compose.mock.callCount(), 1);
      for (const call of compose.mock.calls) {
        const bounds = call.arguments[1];
        assert.equal(Boolean(bounds), expected === "patch");
        if (bounds) assert.equal(bounds.top, bounds.bottom);
      }
    }
  };
  dot(top, 0, 0);
  verify(top, "patch");
  copy.copyFrom(top);
  dot(target, 6, 3, "brush");
  dot(last, 7, 5, "eraser");
  verify(top, "patch");
  dot(top, 63, 39);
  verify(top, "patch");
  verify(copy, "patch");
  const escaped = copy.bytes;
  fill(copy, "#0b38aa90");
  escaped[escaped.length - 4] = 0xaa;
  verify(copy, "full");
  top.clear();
  fill(top, "#b1438cff");
  dot(top, 1, 1);
  fill(top, "#12389780");
  verify(top, "patch");
  top.fill({ at: { ...at, x: 1 }, layerId, color: "#993344ff", tolerance: 0 });
  verify(top, "full");
  top.clear();
  fill(top, "#12389780");
  top.compositeFrom(last);
  verify(top, "full");
  dot(top, 0, 0);
  fill(top, "#098723ff");
  verify(top, "full");
  top.clear();
  dot(top, 0, 0);
  fill(top, "#098723ff");
  verify(top, "full");
});

test("D05 corrected document matches full replay after edits, opacity, undo, redo and commit", (t) => {
  const [base, target, top] = Array.from({ length: 3 }, () => LayerId.parse(crypto.randomUUID()));
  assert.ok(base && target && top);
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(),
    formatVersion: 1,
    engineVersion: "0.1.0",
    revision: 0,
    width,
    height,
    background: "#acda51ff",
    committedFilters: [],
    orderedLayers: [base, target, top].map((id, i) => ({
      id,
      name: String(i),
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: "normal",
    })),
  });
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  const make = (kind: string, payload: unknown) =>
    DrawingOperation.parse({
      formatVersion: 1,
      drawingId: initial.drawingId,
      opId: crypto.randomUUID(),
      baseRevision: ops.length,
      kind,
      payload,
    });
  const apply = (kind: string, payload: unknown) => assert.ok(engine.applyOperation(make(kind, payload)).ok);
  for (const [id, color] of [
    [base, "#21a907ff"],
    [target, "#7f421380"],
    [top, "#139bef7f"],
  ] as const)
    apply("fill", { layerId: id, at, color, tolerance: 0 });
  apply("filterApply", { target: top, preset: "invert", intensity: 0.23 });
  const payload = { target, preset: "invert" as const, intensity: 0.71 };
  const compare = () => {
    const before = bytes(engine);
    assert.ok(engine.previewFilter(payload).ok);
    const preview = bytes(engine);
    engine.cancelFilterPreview();
    assert.deepEqual(bytes(engine), before);
    const disable = t.mock.method(Raster.prototype, "cacheOpaqueBase", () => false);
    try {
      const viewer = createPenDocument(initial);
      for (const op of ops)
        assert.ok(viewer.replay({ operation: op, resultingRevision: op.baseRevision + 1 }).ok);
      assert.deepEqual(bytes(viewer), before);
      assert.ok(viewer.applyOperation(make("filterApply", payload)).ok);
      assert.deepEqual(bytes(viewer), preview);
    } finally {
      disable.mock.restore();
    }
    return preview;
  };
  const beforeRefill = compare();
  apply("fill", { layerId: top, at, color: "#139bef7f", tolerance: 0.1 });
  assert.deepEqual(compare(), beforeRefill);
  apply("fill", { layerId: top, at, color: "#1432efa0", tolerance: 0.1 });
  const refilled = compare();
  assert.notDeepEqual(refilled, beforeRefill);
  assert.ok(engine.undo().ok);
  assert.deepEqual(compare(), beforeRefill);
  assert.ok(engine.redo().ok);
  assert.deepEqual(compare(), refilled);
  const divider = { ...at, y: 2 / (height - 1) };
  apply("shape", {
    layerId: top,
    shape: "line",
    filled: false,
    sizePx: 1,
    color: "#623580ff",
    start: divider,
    end: { ...divider, x: 1 },
  });
  const beforeFill = compare();
  apply("fill", { layerId: top, at, color: "#af02739f", tolerance: 0.01 });
  const original = compare();
  assert.notDeepEqual(original, beforeFill);
  assert.ok(engine.undo().ok);
  assert.deepEqual(compare(), beforeFill);
  assert.ok(engine.redo().ok);
  assert.deepEqual(compare(), original);
  assert.ok(engine.setTool({ tool: "pen", color: "#da0812ff", sizePx: 3, layerId: top }).ok);
  for (const kind of ["down", "move", "up"] as const)
    assert.ok(
      engine.input({ kind, pointerId: 1, point: kind === "down" ? at : { ...at, x: 0.2, y: 0.1 } }).ok,
    );
  const changed = compare();
  assert.notDeepEqual(changed, original);
  assert.ok(engine.undo().ok);
  assert.deepEqual(compare(), original);
  assert.ok(engine.redo().ok);
  assert.deepEqual(compare(), changed);
  const opposite = { ...at, x: 1, y: 1 };
  assert.ok(engine.setTool({ tool: "eraser", color: "#000000ff", sizePx: 3, layerId: top }).ok);
  for (const kind of ["down", "up"] as const)
    assert.ok(engine.input({ kind, pointerId: 1, point: opposite }).ok);
  const apart = compare();
  assert.notDeepEqual(apart, changed);
  assert.ok(engine.undo().ok);
  assert.deepEqual(compare(), changed);
  assert.ok(engine.redo().ok);
  assert.deepEqual(compare(), apart);
  apply("shape", {
    layerId: target,
    shape: "line",
    filled: false,
    sizePx: 1,
    color: "#6235807f",
    start: opposite,
    end: at,
  });
  const diagonal = compare();
  assert.notDeepEqual(diagonal, apart);
  assert.ok(engine.undo().ok);
  assert.deepEqual(compare(), apart);
  assert.ok(engine.redo().ok);
  assert.deepEqual(compare(), diagonal);
  apply("layerOpacity", { layerId: top, opacity: 0.53 });
  const adjusted = compare();
  assert.ok(engine.previewFilter(payload).ok);
  assert.ok(engine.commitFilter().ok);
  assert.deepEqual(bytes(engine), adjusted);
});

test("D05 edits at the area threshold fall back after extension or aliased rendering", (t) => {
  const source = layer(),
    overlay = layer(),
    actual = output(),
    reference = output();
  const cache = new UniformBlend();
  const layers = [
    { raster: source, opacity: 1 },
    { raster: overlay, opacity: 0.5 },
  ];
  fill(source, "#87014380");
  fill(overlay, "#56749880");
  assert.ok(actual.cacheOpaqueBase([]));
  const spy = t.mock.method(actual, "recompose");
  const verify = (bounded: boolean) => {
    spy.mock.resetCalls();
    actual.composeMiddle(layers, cache);
    reference.recompose(layers);
    assert.deepEqual(bytes(actual), bytes(reference));
    assert.equal(spy.mock.callCount(), bounded ? height : 1);
    if (bounded)
      for (const [y, call] of spy.mock.calls.entries())
        assert.deepEqual(call.arguments[1], { left: 0, top: y, right: 31, bottom: y });
    else assert.equal(spy.mock.calls[0]?.arguments[1], undefined);
  };
  const dot = (x: number, y: number) => {
    const point = { x: x / (width - 1), y: y / (height - 1), pressure: 1 };
    overlay.draw(
      { tool: "pen", color: "#c31123ff", sizePx: 1 },
      point,
      point,
      new Uint8Array(width * height),
    );
  };
  const halfRows = () => {
    for (let y = 0; y < height; y++) {
      dot(0, y);
      dot(31, y);
    }
  };
  halfRows();
  verify(true);
  dot(32, 8);
  verify(false);
  overlay.clear();
  fill(overlay, "#45678380");
  halfRows();
  verify(true);
  bytes(overlay);
  verify(false);
});

test("D05 large two-color corrections use exact channel maps and three colors fall back", (t) => {
  const w = 512,
    h = 256,
    source = new Raster(w, h, "#00000000"),
    overlay = new Raster(w, h, "#00000000"),
    actual = new Raster(w, h, "#ffffffff"),
    reference = new Raster(w, h, "#ffffffff"),
    table = Uint8Array.from({ length: 256 }, (_, c) => 255 - c),
    cache = new UniformBlend();
  fill(source, "#12345680");
  fill(overlay, "#45678380");
  const line = (x: number, color: string) => {
    const point = (y: number) => ({ x: x / (w - 1), y: y / (h - 1), pressure: 1 });
    overlay.draw({ tool: "pen", color, sizePx: 1 }, point(0), point(h - 1), new Uint8Array(w * h));
  };
  line(w / 2 - 1, "#c31123ff");
  overlay.fill({ at, layerId, color: "#abcdef80", tolerance: 0 });
  const layers = [
    { raster: source, opacity: 1, table },
    { raster: overlay, opacity: 0.75 },
  ];
  assert.ok(actual.cacheOpaqueBase([]));
  const compose = t.mock.method(actual, "recompose");
  const colorScan = scanSpy(t, overlay);
  actual.composeMiddle(layers, new UniformBlend());
  reference.recompose(layers);
  assert.deepEqual(bytes(actual), bytes(reference));
  assert.equal(compose.mock.callCount(), 0);
  assert.equal(colorScan.mock.mock.callCount(), 1);
  assert.ok(colorScan.outcomes[0]);

  // A third raw RGBA value invalidates the bounded-map proof and uses exact rows.
  const lastPixel = { x: (w / 2 - 2) / (w - 1), y: 1, pressure: 1 };
  overlay.draw({ tool: "pen", color: "#18d04bff", sizePx: 1 }, lastPixel, lastPixel, new Uint8Array(w * h));
  compose.mock.resetCalls();
  actual.composeMiddle(layers, cache);
  reference.recompose(layers);
  assert.deepEqual(bytes(actual), bytes(reference));
  assert.equal(compose.mock.callCount(), h);
  assert.equal(colorScan.mock.mock.callCount(), 2);
  assert.equal(colorScan.outcomes[1], undefined);
});

test("D05 color maps start at 32768 edited pixels and retain exact fallback", (t) => {
  const threshold = 32_768;
  const width = 4096;
  const run = (pixels: number, addThirdColor = false) => {
    const height = Math.max(17, Math.ceil(pixels / width));
    const source = new Raster(width, height, "#00000000"),
      overlay = new Raster(width, height, "#00000000"),
      actual = new Raster(width, height, "#ffffffff"),
      reference = new Raster(width, height, "#ffffffff"),
      table = Uint8Array.from({ length: 256 }, (_, c) => 255 - c);
    fill(source, "#12345680");
    fill(overlay, "#45678380");
    const point = (x: number, y: number) => ({ x: x / (width - 1), y: y / (height - 1), pressure: 1 });
    const rowCount = Math.ceil(pixels / width), lastRowWidth = pixels - (rowCount - 1) * width;
    for (let y = 0; y < rowCount - 1; y++) {
      overlay.draw({ tool: "pen", color: "#c31123ff", sizePx: 1 }, point(0, y), point(width - 1, y), new Uint8Array(width * height));
    }
    const lastY = rowCount - 1, hole = Math.floor(width / 2);
    overlay.draw({ tool: "pen", color: "#c31123ff", sizePx: 1 }, point(0, lastY), point(hole - 1, lastY), new Uint8Array(width * height));
    overlay.draw({ tool: "pen", color: "#c31123ff", sizePx: 1 }, point(hole + 1, lastY), point(lastRowWidth - 1, lastY), new Uint8Array(width * height));
    if (addThirdColor) {
      const last = point(Math.floor(width / 4), lastY);
      overlay.draw({ tool: "pen", color: "#18d04bff", sizePx: 1 }, last, last, new Uint8Array(width * height));
    }
    const layers = [{ raster: source, opacity: 1, table }, { raster: overlay, opacity: 0.75 }];
    assert.ok(actual.cacheOpaqueBase([]));
    const compose = t.mock.method(actual, "recompose");
    const colorScan = scanSpy(t, overlay);
    actual.composeMiddle(layers, new UniformBlend());
    reference.recompose(layers);
    assert.deepEqual(bytes(actual), bytes(reference));
    return { compose, colorScan };
  };

  const below = run(threshold - 1);
  assert.equal(below.colorScan.mock.mock.callCount(), 0);
  assert.equal(below.compose.mock.callCount(), 8);

  const at = run(threshold);
  assert.equal(at.colorScan.mock.mock.callCount(), 1);
  assert.ok(at.colorScan.outcomes[0]);
  assert.equal(at.compose.mock.callCount(), 0);

  const third = run(threshold, true);
  assert.equal(third.colorScan.mock.mock.callCount(), 1);
  assert.equal(third.colorScan.outcomes[0], undefined);
  assert.equal(third.compose.mock.callCount(), 8);
});

test("D05 soft brush edits skip color scans and retain exact row correction", (t) => {
  const w = 512,
    h = 512,
    source = new Raster(w, h, "#00000000"),
    brush = new Raster(w, h, "#00000000"),
    copied = new Raster(w, h, "#00000000"),
    actual = new Raster(w, h, "#ffffffff"),
    reference = new Raster(w, h, "#ffffffff"),
    cache = new UniformBlend();
  fill(source, "#12345680");
  fill(brush, "#45678380");
  const y = Math.floor(h / 2),
    start = { x: 0, y: y / (h - 1), pressure: 1 },
    end = { x: 1, y: y / (h - 1), pressure: 1 };
  brush.draw({ tool: "brush", color: "#c31123ff", sizePx: 192 }, start, end, new Uint8Array(w * h));
  const layers = [{ raster: source, opacity: 1 }, { raster: brush, opacity: 0.75 }];
  assert.ok(actual.cacheOpaqueBase([]));
  const compose = t.mock.method(actual, "recompose");
  const colorScan = scanSpy(t, brush);
  actual.composeMiddle(layers, cache);
  reference.recompose(layers);
  assert.deepEqual(bytes(actual), bytes(reference));
  assert.equal(colorScan.outcomes[0], null);
  assert.ok(compose.mock.callCount() > 0);
  assert.ok(compose.mock.callCount() < h);

  // The conservative hint survives a copy and a partial fill.
  copied.copyFrom(brush);
  copied.fill({ at: start, layerId, color: "#abc01390", tolerance: 0 });
  const copiedLayers = [{ raster: source, opacity: 1 }, { raster: copied, opacity: 0.75 }];
  const copiedScan = scanSpy(t, copied);
  compose.mock.resetCalls();
  actual.composeMiddle(copiedLayers, cache);
  reference.recompose(copiedLayers);
  assert.deepEqual(bytes(actual), bytes(reference));
  assert.equal(copiedScan.outcomes[0], null);

  // A complete fill replaces the edited baseline; a following pen edit may scan.
  const reset = new Raster(w, h, "#00000000");
  fill(reset, "#123456ff");
  reset.draw({ tool: "brush", color: "#c31123ff", sizePx: 192 }, start, end, new Uint8Array(w * h));
  reset.fill({ at: start, layerId, color: "#abcdef80", tolerance: 1 });
  const pen = (raster: Raster) => {
    const point = (column: number) => ({ x: column / (w - 1), y: 0.5, pressure: 1 });
    raster.draw({ tool: "pen", color: "#c31123ff", sizePx: 128 }, point(0), point(w - 1), new Uint8Array(w * h));
  };
  pen(reset);
  const resetLayers = [{ raster: source, opacity: 1 }, { raster: reset, opacity: 0.75 }];
  const resetScan = scanSpy(t, reset);
  compose.mock.resetCalls();
  actual.composeMiddle(resetLayers, cache);
  reference.recompose(resetLayers);
  assert.deepEqual(bytes(actual), bytes(reference));
  assert.equal(resetScan.mock.mock.callCount(), 1);
  assert.ok(resetScan.outcomes[0]);
});

test("D05 rightmost edit fits an exclusive uint16 end only up to width 65535", (t) => {
  for (const w of [65535, 65536]) {
    const target = new Raster(w, 1, "#00000000"),
      top = new Raster(w, 1, "#00000000");
    // Flood fill limits each dimension to 4096. Copy the same number of uniform pixels.
    const seed = new Raster(w === 65535 ? 255 : 256, w === 65535 ? 257 : 256, "#00000000");
    fill(seed, "#12345680");
    target.copyFrom(seed);
    top.copyFrom(seed);
    const actual = new Raster(w, 1, "#acda51ff"),
      reference = new Raster(w, 1, "#acda51ff");
    const layers = [
      { raster: target, opacity: 1 },
      { raster: top, opacity: 0.75 },
    ];
    assert.ok(actual.cacheOpaqueBase([]));
    const spy = t.mock.method(actual, "recompose");
    const right = { ...at, x: 1 };
    top.draw({ tool: "pen", color: "#773322ff", sizePx: 1 }, right, right, new Uint8Array(w));
    actual.composeMiddle(layers, new UniformBlend());
    reference.recompose(layers);
    const pixels = bytes(actual);
    assert.deepEqual(pixels, bytes(reference));
    assert.notDeepEqual(pixels.slice(-4), pixels.slice(0, 4));
    assert.equal(spy.mock.callCount(), 1);
    assert.deepEqual(
      spy.mock.calls[0]?.arguments[1],
      w === 65535 ? { left: w - 1, right: w - 1, top: 0, bottom: 0 } : undefined,
    );
  }
});

test("D05 tall narrow corrections remain exact at and beyond the row cap", (t) => {
  const w = 16,
    h = 2049;
  const target = new Raster(w, h, "#00000000"),
    top = new Raster(w, h, "#00000000");
  fill(target, "#12345680");
  fill(top, "#98765480");
  const actual = new Raster(w, h, "#acda51ff"),
    reference = new Raster(w, h, "#acda51ff");
  const layers = [
    { raster: target, opacity: 1 },
    { raster: top, opacity: 0.75 },
  ];
  assert.ok(actual.cacheOpaqueBase([]));
  const spy = t.mock.method(actual, "recompose");
  for (const count of [2048, 2049]) {
    top.draw(
      { tool: "pen", color: "#773322ff", sizePx: 1 },
      at,
      { ...at, y: (count - 1) / (h - 1) },
      new Uint8Array(w * h),
    );
    spy.mock.resetCalls();
    actual.composeMiddle(layers, new UniformBlend());
    reference.recompose(layers);
    assert.deepEqual(bytes(actual), bytes(reference));
    assert.equal(spy.mock.callCount(), count === 2048 ? 2048 : 1);
    if (count === 2049) assert.equal(spy.mock.calls[0]?.arguments[1], undefined);
  }
});
