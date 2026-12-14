import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { Raster } from "../src/raster.ts";

function fixture(background = "#f3a342ff", lowerColor = "#3443adff", lowerOpacity = 1) {
  const bottom = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(),
    formatVersion: 1,
    engineVersion: "0.1.0",
    revision: 0,
    width: 4,
    height: 1,
    background,
    committedFilters: [],
    orderedLayers: [bottom, top].map((id, i) => ({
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
  function apply(kind: string, payload: unknown) {
    assert.ok(
      engine.applyOperation(
        DrawingOperation.parse({
          formatVersion: 1,
          drawingId: initial.drawingId,
          opId: crypto.randomUUID(),
          baseRevision: ops.length,
          kind,
          payload,
        }),
      ).ok,
    );
  }
  const points = [0, 1, 2, 3].map((n) => ({ x: n / 3, y: 0, pressure: 1 }));
  const pixels = () => points.map((p) => engine.sampleColor(p));
  const preview = (target = top) => {
    assert.ok(engine.previewFilter({ target, preset: "invert", intensity: 1 }).ok);
    return pixels();
  };
  apply("fill", { layerId: bottom, color: lowerColor, tolerance: 0, at: points[0] });
  apply("fill", { layerId: top, color: "#12568980", tolerance: 0, at: points[0] });
  apply("layerOpacity", { layerId: bottom, opacity: lowerOpacity });
  apply("layerOpacity", { layerId: top, opacity: 0.5 });
  return { engine, apply, pixels, preview, bottom, top, points, initial, ops };
}

test("D05 full render prepares the top base once, dirty rectangles and revisions invalidate it", (t) => {
  const { engine, apply, pixels, preview, bottom, top, points } = fixture();
  const cache = t.mock.method(Raster.prototype, "cacheOpaqueBase");
  const lookup = t.mock.method(Raster.prototype, "previewOverOpaque");
  const original = pixels();
  assert.equal(lookup.mock.callCount(), 1);
  assert.equal(lookup.mock.calls[0]?.arguments[2]?.length, 65536);
  assert.equal(cache.mock.callCount(), 1);
  assert.equal(cache.mock.calls[0]?.result, true);
  const filtered = preview();
  assert.notDeepEqual(filtered, original);
  assert.equal(cache.mock.callCount(), 1);
  engine.cancelFilterPreview();
  assert.deepEqual(pixels(), original);
  const afterCancel = cache.mock.callCount();
  // A one-pixel edit cannot release the old snapshot to a new preview.
  assert.ok(engine.setTool({ tool: "pen", layerId: bottom, sizePx: 1, color: "#ed3290ff" }).ok);
  const point = points[1];
  assert.ok(point);
  for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point }).ok);
  const edited = pixels();
  assert.notEqual(edited[1], original[1]);
  assert.equal(cache.mock.callCount(), afterCancel);
  const changed = preview();
  assert.equal(cache.mock.callCount(), afterCancel + 1);
  assert.notEqual(changed[1], filtered[1]);
  assert.equal(changed[0], filtered[0]);
  assert.ok(engine.commitFilter().ok);
  assert.deepEqual(pixels(), changed);
  assert.ok(engine.undo().ok);
  assert.deepEqual(pixels(), edited);
  apply("layerVisibility", { layerId: bottom, visible: false });
  const hidden = preview();
  assert.notDeepEqual(hidden, changed);
  assert.ok(engine.commitFilter().ok);
  assert.deepEqual(pixels(), hidden);
  assert.ok(engine.undo().ok);
  assert.ok(engine.undo().ok);
  assert.deepEqual(pixels(), edited);
  apply("filterApply", { target: bottom, preset: "invert", intensity: 1 });
  const lowerFiltered = preview(top);
  assert.notDeepEqual(lowerFiltered, changed);
  assert.ok(engine.commitFilter().ok);
  assert.deepEqual(pixels(), lowerFiltered);
});

test("D05 partial alpha, fractional opacity and transparent backgrounds use full composition", (t) => {
  const cache = t.mock.method(Raster.prototype, "cacheOpaqueBase");
  const full = t.mock.method(Raster.prototype, "recompose");
  const ordinaryTop = t.mock.method(Raster.prototype, "composeTop");
  for (const [background, lowerColor, lowerOpacity] of [
    ["#00000000", "#3443adff", 1],
    ["#00aaff00", "#3443adff", 1],
    ["#af804f80", "#3443adff", 1],
    ["#f3a342ff", "#3443adfe", 1],
    ["#f3a342ff", "#3443adff", 0.51],
  ] as const) {
    const { engine, pixels, preview } = fixture(background, lowerColor, lowerOpacity);
    const original = pixels();
    assert.equal(cache.mock.calls.at(-1)?.result, false);
    assert.equal(ordinaryTop.mock.callCount(), 0);
    assert.equal(full.mock.calls.at(-1)?.arguments[0].length, 2);
    const filtered = preview();
    assert.equal(full.mock.calls.at(-1)?.arguments[0].length, 2);
    assert.notDeepEqual(filtered, original);
    assert.ok(engine.commitFilter().ok);
    assert.deepEqual(pixels(), filtered);
    assert.ok(engine.undo().ok);
    assert.deepEqual(pixels(), original);
  }
});

test("D05 100 small strokes keep bounded renders after an ordinary full composition", (t) => {
  const lower = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const engine = createPenDocument(
    DrawingDocument.parse({
      drawingId: crypto.randomUUID(),
      formatVersion: 1,
      engineVersion: "0.1.0",
      revision: 0,
      width: 64,
      height: 64,
      background: "#ffffffff",
      committedFilters: [],
      orderedLayers: [lower, top].map((id, i) => ({
        id,
        name: String(i),
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: "normal",
      })),
    }),
  );
  function dot(layerId: LayerId, x: number) {
    assert.ok(engine.setTool({ tool: "pen", layerId, sizePx: 1, color: "#123456ff" }).ok);
    for (const kind of ["down", "up"] as const)
      assert.ok(engine.input({ kind, pointerId: 1, point: { x, y: 0.5, pressure: 1 } }).ok);
  }
  dot(lower, 0);
  dot(top, 1);
  const cache = t.mock.method(Raster.prototype, "cacheOpaqueBase");
  const composition = t.mock.method(Raster.prototype, "recompose");
  const ordinaryTop = t.mock.method(Raster.prototype, "composeTop");
  const render = () => engine.sampleColor({ x: 0.5, y: 0.5 });
  render();
  render();
  assert.equal(ordinaryTop.mock.callCount(), 1);
  assert.equal(composition.mock.callCount(), 0);
  for (let i = 0; i < 100; i++) {
    dot(i % 2 ? lower : top, ((i % 61) + 1) / 63);
    render();
  }
  assert.equal(cache.mock.callCount(), 1);
  assert.equal(ordinaryTop.mock.callCount(), 1);
  assert.equal(composition.mock.callCount(), 100);
  for (const entry of composition.mock.calls) {
    const bounds = entry.arguments[1];
    assert.ok(bounds && bounds.right - bounds.left <= 2 && bounds.bottom - bounds.top <= 2);
  }
});

test("D05 prepared sparse filtered base matches ordinary full replay including holes", (t) => {
  const { engine, apply, pixels, preview, bottom, points, initial, ops } = fixture();
  apply("clear", { target: bottom });
  assert.ok(engine.setTool({ tool: "pen", layerId: bottom, sizePx: 1, color: "#345678ff" }).ok);
  for (const point of [points[0], points[2]]) {
    assert.ok(point);
    for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point }).ok);
  }
  apply("filterApply", { target: bottom, preset: "invert", intensity: 0.73 });
  const cache = t.mock.method(Raster.prototype, "cacheOpaqueBase");
  const original = pixels();
  assert.equal(cache.mock.callCount(), 1);
  assert.equal(cache.mock.calls[0]?.result, true);
  assert.ok(cache.mock.calls[0]?.arguments[0][0]?.table);
  assert.notEqual(original[0], original[1]);
  assert.equal(original[1], original[3]);
  const filtered = preview();
  assert.equal(cache.mock.callCount(), 1);
  assert.notDeepEqual(filtered, original);
  assert.ok(engine.commitFilter().ok);

  cache.mock.mockImplementation(() => false);
  const viewer = createPenDocument(initial);
  const renderReference = () => points.map((p) => viewer.sampleColor(p));
  const full = t.mock.method(Raster.prototype, "recompose");
  for (const op of ops) {
    if (op === ops.at(-1)) assert.deepEqual(renderReference(), original);
    assert.ok(viewer.replay({ operation: op, resultingRevision: op.baseRevision + 1 }).ok);
  }
  assert.deepEqual(renderReference(), filtered);
  assert.equal(full.mock.calls.at(-1)?.arguments[0].length, 2);
});

test("D05 sparse scan bounds survive dirty consumption, copies, erasure, clear, fill and merge", () => {
  const width = 7,
    height = 5;
  const layer = () => new Raster(width, height, "#00000000");
  const source = layer();
  const copy = layer();
  const actual = new Raster(width, height, "#abcdefFF");
  const reference = new Raster(width, height, "#abcdefFF");
  const verify = (raster: Raster) => {
    raster.consumeDirtyBounds();
    const stack = [{ raster, opacity: 1 }];
    assert.ok(actual.cacheOpaqueBase(stack));
    actual.recompose([], undefined, true);
    reference.recompose(stack);
    for (let i = 0; i < width * height; i++) {
      const point = { x: (i % width) / (width - 1), y: Math.floor(i / width) / (height - 1) };
      assert.equal(actual.sampleColor(point), reference.sampleColor(point));
    }
  };
  const dot = (raster: Raster, x: number, y: number, tool: "pen" | "eraser" = "pen") => {
    const point = { x, y, pressure: 1 };
    raster.draw({ tool, sizePx: 1, color: "#342190ff" }, point, point, new Uint8Array(width * height));
    verify(raster);
  };
  dot(source, 0.5, 0.5);
  copy.copyFrom(source);
  dot(copy, 0, 0.5);
  verify(source);
  dot(source, 1, 1);
  dot(source, 0, 0);
  copy.copyFrom(source);
  source.clear();
  verify(copy);
  dot(copy, 0, 0, "eraser");
  dot(source, 0.5, 0.5);
  source.compositeFrom(copy);
  verify(source);
  copy.clear();
  dot(copy, 1, 0);
  copy.fill({
    layerId: LayerId.parse(crypto.randomUUID()),
    at: { x: 0, y: 0, pressure: 1 },
    color: "#ffcc00ff",
    tolerance: 0,
  });
  verify(copy);
});
