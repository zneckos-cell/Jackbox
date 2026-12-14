import assert from "node:assert/strict";
import { test } from "node:test";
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
function bytes(raster: Pick<Raster, "render">) {
  let pixels: Uint8ClampedArray | undefined;
  raster.render({
    createImageData: () => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: (image: ImageData) => {
      pixels = image.data.slice();
    },
  } as unknown as CanvasRenderingContext2D);
  assert.ok(pixels);
  return pixels;
}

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
      assert.equal(compose.mock.callCount(), 1);
      assert.equal(Boolean(compose.mock.calls[0]?.arguments[1]), expected === "patch");
    }
  };
  dot(top, 0, 0);
  verify(top, "patch");
  copy.copyFrom(top);
  dot(target, 6, 3, "brush");
  dot(last, 7, 5, "eraser");
  verify(top, "patch");
  dot(top, 63, 39);
  verify(top, "full");
  verify(copy, "patch");
  const escaped = copy.bytes;
  escaped[escaped.length - 4] = 0xaa;
  verify(copy, "full");
  top.clear();
  fill(top, "#b1438cff");
  dot(top, 1, 1);
  fill(top, "#12389780");
  verify(top, "full");
  top.clear();
  fill(top, "#12389780");
  top.compositeFrom(last);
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
  const original = compare();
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
    assert.equal(spy.mock.callCount(), 1);
    const area = spy.mock.calls[0]?.arguments[1];
    if (bounded) assert.deepEqual(area, { left: 0, top: 0, right: 31, bottom: 9 });
    else assert.equal(area, undefined);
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
  dot(0, 0);
  dot(30, 8);
  verify(true);
  dot(31, 8);
  verify(false);
  overlay.clear();
  fill(overlay, "#45678380");
  dot(0, 0);
  dot(30, 8);
  verify(true);
  bytes(overlay);
  verify(false);
});
