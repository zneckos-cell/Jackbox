import assert from "node:assert/strict";
import { test } from "node:test";
import { UniformBlend, writeBlendTable } from "../src/filters/uniform-blend.ts";
import { DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { Raster } from "../src/raster.ts";

test("D05 final lookup matches all source, base and alpha bytes and exact half ties", () => {
  const table = new Uint8ClampedArray(65536);
  const reference = new Uint8ClampedArray(65536);
  for (let byte = 0; byte <= 256; byte++) {
    const alpha = byte === 256 ? 0.5 : byte / 255;
    writeBlendTable(table, alpha);
    for (let i = 0; i < reference.length; i++) {
      reference[i] = (i >>> 8) * alpha + (i & 255) * (1 - alpha);
    }
    assert.deepEqual(table, reference);
  }
  assert.equal(table[256], 0);
  assert.equal(table[768], 2);
});

test("D05 only a uniform fractional alpha enables the one-table cache", () => {
  const cache = new UniformBlend();
  const bytes = new Uint8ClampedArray(256 * 4);
  const setAlpha = (alpha: number) => {
    for (let i = 3; i < bytes.length; i += 4) bytes[i] = alpha;
  };
  for (const alpha of [0, 255]) {
    setAlpha(alpha);
    assert.equal(cache.prepare(bytes), undefined);
  }
  setAlpha(128);
  const first = cache.prepare(bytes);
  assert.ok(first);
  assert.equal(first.byteLength, 65536);
  for (const count of [2, 16, 17, 256]) {
    for (let i = 0; i < 256; i++) bytes[i * 4 + 3] = (128 + (i % count)) % 256;
    assert.equal(cache.prepare(bytes), undefined);
  }
  setAlpha(128);
  bytes[bytes.length - 1] = 127;
  assert.equal(cache.prepare(bytes), undefined);
  for (const alpha of [1, 254, 32, 128]) {
    setAlpha(alpha);
    const table = cache.prepare(bytes);
    assert.equal(table, first);
    assert.equal(first[255 << 8], alpha);
  }
});

test("D05 preview validation detects late mismatches, edits and different layers", () => {
  const cache = new UniformBlend();
  const bytes = new Uint8ClampedArray(128).fill(128);
  const first = cache.prepare(bytes, 0.5);
  assert.ok(first);
  bytes[127] = 64;
  assert.equal(cache.prepare(bytes, 0.5), undefined);
  assert.equal(cache.prepare(bytes, 0.5), undefined);
  assert.equal(cache.prepare(bytes.subarray(0, 8), 0.5), first);
  bytes[127] = 128;
  bytes[31] = 0;
  assert.equal(cache.prepare(bytes, 0.5), undefined);
  bytes[31] = 128;
  assert.equal(cache.prepare(bytes, 0.5), first);
});

test("D05 final uniform lookup emits the same RGB bytes as direct composition", () => {
  const background = new Raster(256, 256, "#00000000");
  const source = new Raster(256, 256, "#00000000");
  const direct = new Raster(256, 256, "#ffffffff");
  const fast = new Raster(256, 256, "#ffffffff");
  background.hasContent = source.hasContent = true;
  const table = Uint8Array.from({ length: 256 }, (_, c) => 255 - c);
  for (let i = 0; i < 65536; i++) {
    const s = i >>> 8,
      d = i & 255;
    source.bytes.set([s, 255 - s, s, 128], 4 * i);
    background.bytes.set([d, d, 255 - d, 255], 4 * i);
  }
  const lower = [{ raster: background, opacity: 1 }];
  const blend = new UniformBlend().prepare(source.bytes);
  assert.ok(blend);
  assert.ok(fast.cacheOpaqueBase(lower));
  fast.previewOverOpaque(source, table, blend);
  direct.recompose([...lower, { raster: source, opacity: 1, table }]);
  function render(raster: Raster) {
    let result: Uint8ClampedArray | undefined;
    raster.render({
      createImageData: () => ({ data: new Uint8ClampedArray(raster.bytes.length) }),
      putImageData: (image: ImageData) => {
        result = image.data.slice();
      },
    } as unknown as CanvasRenderingContext2D);
    assert.ok(result);
    return result;
  }
  assert.deepEqual(render(fast), render(direct));

  // Every source/base channel pair for every alpha byte, including both
  // fallback endpoints, with and without a committed filter on the final layer.
  const cache = new UniformBlend();
  const layerId = LayerId.parse(crypto.randomUUID());
  for (let alpha = 0; alpha <= 255; alpha++) {
    source.clear();
    source.fill({
      layerId,
      at: { x: 0, y: 0, pressure: 1 },
      tolerance: 0,
      color: `#112233${alpha.toString(16).padStart(2, "0")}`,
    });
    // Preserve the fill's alpha while exercising every source channel.
    for (let i = 0; i < 65536; i++) {
      source.bytes[4 * i] = source.bytes[4 * i + 2] = i >>> 8;
      source.bytes[4 * i + 1] = 255 - (i >>> 8);
    }
    for (const layer of [
      { raster: source, opacity: 1 },
      { raster: source, opacity: 0.42, table },
    ]) {
      fast.composeTop(layer, cache);
      direct.recompose([...lower, layer]);
      assert.deepEqual(render(fast), render(direct));
    }
  }
  const point = { x: 1, y: 1, pressure: 1 };
  source.draw({ tool: "eraser", color: "#000000ff", sizePx: 1 }, point, point, new Uint8Array(65536));
  // Once a stroke invalidates the fill proof, exercise the arithmetic fallback
  // with every alpha/channel combination, including transparent holes.
  for (let i = 0; i < 65536; i++) source.bytes[i * 4 + 3] = i & 255;
  for (const opacity of [0, 0.42, 0.5, 1]) {
    const mixed = { raster: source, opacity, table };
    fast.composeTop(mixed, cache);
    direct.recompose([...lower, mixed]);
    assert.deepEqual(render(fast), render(direct));
  }
});

test("D05 uniform alpha is revalidated after cancellation, edits, target switches and history", () => {
  const base = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(),
    formatVersion: 1,
    engineVersion: "0.1.0",
    revision: 0,
    width: 3,
    height: 1,
    background: "#204060ff",
    committedFilters: [],
    orderedLayers: [base, top].map((id, i) => ({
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
  function operation(kind: string, payload: unknown) {
    return DrawingOperation.parse({
      formatVersion: 1,
      drawingId: initial.drawingId,
      opId: crypto.randomUUID(),
      baseRevision: ops.length,
      kind,
      payload,
    });
  }
  function fill(color: string) {
    assert.ok(
      engine.applyOperation(
        operation("fill", { layerId: top, at: { x: 0, y: 0, pressure: 1 }, color, tolerance: 0 }),
      ).ok,
    );
  }
  function pixels(doc: typeof engine) {
    return [0, 0.5, 1].map((x) => doc.sampleColor({ x, y: 0 }));
  }
  function compare(target: LayerId, intensity: number) {
    const payload = { target, preset: "invert" as const, intensity };
    const reference = createPenDocument(initial);
    for (const op of ops)
      assert.ok(reference.replay({ operation: op, resultingRevision: op.baseRevision + 1 }).ok);
    assert.ok(reference.applyOperation(operation("filterApply", payload)).ok);
    assert.ok(engine.previewFilter(payload).ok);
    assert.deepEqual(pixels(engine), pixels(reference));
  }
  assert.ok(
    engine.applyOperation(
      operation("fill", { layerId: base, at: { x: 0, y: 0, pressure: 1 }, color: "#135799ff", tolerance: 0 }),
    ).ok,
  );
  fill("#52b4df80");
  compare(top, 1);
  engine.cancelFilterPreview();
  assert.ok(engine.selectLayer(top).ok);
  assert.ok(engine.clear().ok);
  fill("#52b4df40");
  compare(top, 0);
  compare(top, 1);
  compare(base, 0.3);
  compare(top, 0);
  compare(top, 0.61);
  assert.ok(engine.applyOperation(operation("layerReorder", { layerId: top, index: 0 })).ok);
  compare(top, 1);
  assert.ok(engine.undo().ok);
  compare(top, 0);
  compare(top, 1);
  assert.ok(engine.undo().ok);
  assert.ok(engine.undo().ok);
  compare(top, 0);
  compare(top, 0.73);
  assert.ok(engine.redo().ok);
  assert.ok(engine.redo().ok);
  compare(top, 0);
  compare(top, 1);
});

test("D05 one table is keyed by exact layer opacity and pixel alpha", () => {
  const cache = new UniformBlend();
  const bytes = new Uint8ClampedArray(8);
  const reference = new Uint8ClampedArray(65536);
  let storage: Uint8ClampedArray | undefined;
  for (const alpha of [1, 64, 128, 254, 255, 128]) {
    bytes[3] = bytes[7] = alpha;
    for (const opacity of [Number.EPSILON, 0.1, 0.42, 0.5, 0.5 + Number.EPSILON, 0.5, 0.99, 1]) {
      const table = cache.prepare(bytes, opacity);
      if (alpha === 255 && opacity === 1) {
        assert.equal(table, undefined);
        continue;
      }
      assert.ok(table);
      storage ??= table;
      assert.equal(table, storage);
      const a = (alpha / 255) * opacity;
      for (let i = 0; i < reference.length; i++) {
        reference[i] = (i >>> 8) * a + (i & 255) * (1 - a);
      }
      assert.deepEqual(table, reference);
    }
    assert.equal(cache.prepare(bytes, 0), undefined);
    bytes[7] = 127;
    assert.equal(cache.prepare(bytes, 0.5), undefined);
  }
});

test("D05 only proven full fills can use the ordinary lookup, without scanning alpha", (t) => {
  const source = new Raster(4, 1, "#00000000");
  const copy = new Raster(4, 1, "#00000000");
  const output = new Raster(4, 1, "#ffffffff");
  const layerId = LayerId.parse(crypto.randomUUID());
  const point = { x: 1, y: 0, pressure: 1 };
  const fill = (color: string) => source.fill({ layerId, at: point, tolerance: 0, color });
  const cache = new UniformBlend();
  const lookup = t.mock.method(cache, "forAlpha");
  const scan = t.mock.method(cache, "prepare");
  const composed = (raster: Raster, expected: boolean) => {
    const before = lookup.mock.callCount();
    assert.ok(output.cacheOpaqueBase([]));
    output.composeTop({ raster, opacity: 0.5 }, cache);
    assert.equal(lookup.mock.callCount(), before + Number(expected));
    assert.equal(scan.mock.callCount(), 0);
  };
  fill("#aabbcc80");
  composed(source, true);
  copy.copyFrom(source);
  composed(copy, true);
  source.draw({ tool: "eraser", sizePx: 1, color: "#000000ff" }, point, point, new Uint8Array(4));
  composed(source, false);
  fill("#11335540");
  composed(source, false);
  composed(copy, true);
  copy.compositeFrom(source);
  composed(copy, false);
  source.clear();
  composed(source, false);
  fill("#120033ff");
  composed(source, true);
});
