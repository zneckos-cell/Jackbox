import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { UniformBlend } from "../src/filters/uniform-blend.ts";
import { Raster } from "../src/raster.ts";

const width = 256;
const layer = () => new Raster(width, 1, "#00000000");
const output = () => new Raster(width, 1, "#432187ff");
const layerId = LayerId.parse(crypto.randomUUID());
const at = { x: 0, y: 0, pressure: 1 };
const fill = (raster: Raster, color: string) => {
  raster.clear();
  raster.fill({ layerId, color, at, tolerance: 0 });
};
const invert = Uint8Array.from({ length: 256 }, (_, value) => 255 - value);
function pixels(raster: Raster) {
  let bytes: Uint8ClampedArray | undefined;
  raster.render({
    createImageData: () => ({ data: new Uint8ClampedArray(width * 4) }),
    putImageData: (image: ImageData) => {
      bytes = image.data.slice();
    },
  } as unknown as CanvasRenderingContext2D);
  assert.ok(bytes);
  return bytes;
}
function gradient() {
  const base = layer();
  base.hasContent = true;
  for (let i = 0; i < width; i++) base.bytes.set([i, 255 - i, (i * 139) % 256, 255], i * 4);
  return { raster: base, opacity: 1 };
}

test("D05 dense solid preview folds each base byte without rounding intermediate colors", () => {
  const prefix = gradient(),
    target = layer(),
    overlay = layer(),
    top = layer();
  const actual = output(),
    reference = output();
  const cache = new UniformBlend();
  assert.ok(actual.cacheOpaqueBase([prefix]));
  const original = actual.bytes.slice();
  fill(target, "#012399ff");
  fill(top, "#98765480");
  for (let alpha = 0; alpha < 256; alpha++) {
    fill(overlay, `#a623cd${alpha.toString(16).padStart(2, "0")}`);
    for (const opacity of [0, 0.42, 0.5, 1]) {
      const stack = [
        { raster: target, opacity: 0.5 },
        { raster: overlay, opacity: 0.99, table: invert },
        { raster: top, opacity },
      ];
      if (alpha % 2) stack.reverse();
      if (!stack[0]?.opacity) stack.reverse();
      assert.equal(actual.solidMap(stack)?.length, 768);
      actual.composeMiddle(stack, cache);
      reference.recompose([prefix, ...stack]);
      assert.deepEqual(pixels(actual), pixels(reference));
    }
  }
  assert.deepEqual(actual.bytes, original);
});

test("D05 solid map rejects escaped RGB and alpha edits and discarded fill proofs", () => {
  const lower = gradient(),
    target = layer(),
    top = layer();
  const actual = output(),
    reference = output(),
    cache = new UniformBlend();
  fill(target, "#edcb2180");
  assert.ok(actual.cacheOpaqueBase([lower]));
  const stack = [
    { raster: target, opacity: 0.7, table: invert },
    { raster: top, opacity: 0.42 },
  ];
  const verify = (eligible: boolean) => {
    assert.equal(Boolean(actual.solidMap(stack)), eligible);
    actual.composeMiddle(stack, cache);
    reference.recompose([lower, ...stack]);
    assert.deepEqual(pixels(actual), pixels(reference));
  };
  fill(top, "#183254fe");
  verify(true);
  top.bytes[top.bytes.length - 2] = 127;
  verify(false);
  top.bytes[top.bytes.length - 2] = 0x54;
  verify(true);
  top.bytes[7] = 30;
  verify(false);
  top.copyFrom(target);
  verify(true);
  top.draw({ tool: "pen", color: "#91a262ff", sizePx: 1 }, at, at, new Uint8Array(width));
  verify(false);
  top.clear();
  verify(false);
});

test("D05 ordinary prefix keeps filters, partial opacity and edits out of opaque copying", () => {
  const lower = gradient(),
    cover = layer(),
    actual = output(),
    reference = output();
  fill(cover, "#1185feff");
  for (const table of [undefined, invert]) {
    const layers = [lower, { raster: cover, opacity: 1, table }];
    assert.ok(actual.cacheOpaqueBase(layers, true));
    reference.recompose(layers);
    assert.deepEqual(actual.bytes, pixels(reference));
  }
  assert.equal(actual.cacheOpaqueBase([lower, { raster: cover, opacity: 0.99 }], true), false);
  cover.bytes[7] = 0;
  const layers = [lower, { raster: cover, opacity: 1 }];
  assert.ok(actual.cacheOpaqueBase(layers, true));
  reference.recompose(layers);
  assert.deepEqual(actual.bytes, pixels(reference));
  cover.bytes[7] = 254;
  assert.equal(actual.cacheOpaqueBase(layers, true), false);
});

test("D05 escaped views remain untrusted through refill, copy and output aliasing", () => {
  const source = layer(),
    copy = layer(),
    target = layer(),
    actual = output();
  fill(target, "#87952d80");
  const view = source.bytes;
  fill(source, "#33557780");
  const stack = [
    { raster: target, opacity: 1 },
    { raster: source, opacity: 1 },
  ];
  assert.ok(actual.solidMap(stack));
  view[view.length - 4] = 0xff;
  assert.equal(actual.solidMap(stack), undefined);
  copy.copyFrom(source);
  assert.equal(copy.isSolidFill(), false);
  fill(source, "#77553380");
  assert.ok(source.isSolidFill());
  view[5] = 0x42;
  assert.equal(source.isSolidFill(), false);
  const alias = layer();
  fill(alias, "#456723ff");
  alias.recompose([gradient()]);
  assert.equal(alias.isSolidFill(), false);
});

test("D05 internal blend preparation leaves a proven fill trusted while public bytes escape", (t) => {
  const source = layer(),
    cache = new UniformBlend();
  const scan = t.mock.method(source, "verifySolidPixels");
  fill(source, "#12345680");
  assert.equal(source.prepareUniformBlend(cache, 0.5)?.length, 65536);
  assert.ok(source.isSolidFill());
  assert.equal(scan.mock.callCount(), 0);
  const view = source.bytes;
  assert.ok(source.isSolidFill());
  assert.equal(scan.mock.callCount(), 1);
  fill(source, "#65432180");
  assert.ok(source.prepareUniformBlend(cache, 1));
  view[view.length - 4] = 0xaa;
  assert.equal(source.isSolidFill(), false);
  assert.equal(scan.mock.callCount(), 2);
});

test("D05 a retained render alias stays untrusted after refill and replay rebuilds detach it", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "ImageData");
  Object.defineProperty(globalThis, "ImageData", {
    configurable: true,
    value: class {
      readonly data: Uint8ClampedArray;
      constructor(data: Uint8ClampedArray) {
        this.data = data;
      }
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "ImageData", original);
    else Reflect.deleteProperty(globalThis, "ImageData");
  });
  let alias: Uint8ClampedArray | undefined;
  const ctx = {
    putImageData(image: ImageData) {
      alias = image.data;
    },
  } as unknown as CanvasRenderingContext2D;
  const source = layer();
  fill(source, "#22334480");
  source.render(ctx);
  const saved = alias;
  assert.ok(saved);
  fill(source, "#33881280");
  assert.ok(source.isSolidFill());
  saved[0] = 0xfa;
  assert.equal(source.isSolidFill(), false);

  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(),
    formatVersion: 1,
    engineVersion: "0.1.0",
    revision: 0,
    width,
    height: 1,
    background: "#00000000",
    committedFilters: [],
    orderedLayers: [
      { id: layerId, name: "A", visible: true, locked: false, opacity: 1, blendMode: "normal" },
    ],
  });
  const viewer = createPenDocument(initial);
  const replay = (color: string) => {
    const baseRevision = viewer.getDocumentMeta().revision;
    const operation = DrawingOperation.parse({
      formatVersion: 1,
      drawingId: initial.drawingId,
      opId: crypto.randomUUID(),
      baseRevision,
      kind: "fill",
      payload: { layerId, color, at, tolerance: 0 },
    });
    assert.ok(viewer.replay({ operation, resultingRevision: baseRevision + 1 }).ok);
  };
  replay("#22334480");
  viewer.render(ctx);
  const previous = alias;
  assert.ok(previous);
  replay("#33881280");
  assert.equal(previous[0], 0x33);
  assert.ok(viewer.undo().ok);
  assert.ok(viewer.redo().ok);
  previous[0] = 0xfa;
  assert.equal(viewer.sampleColor(at), "#33881280");
});

test("D05 an injected blend cache receives only validated scalar arguments", () => {
  const raster = layer();
  const injected = new UniformBlend();
  const calls: unknown[][] = [];
  injected.prepare = (...args) => {
    calls.push(args);
    return undefined;
  };
  injected.forAlpha = (...args) => {
    calls.push(args);
    return new Uint8ClampedArray(65536);
  };
  fill(raster, "#25178880");
  for (const invalid of ["0.5", true, false, NaN, Infinity, -Infinity, 0, -0.5, 1.01]) {
    assert.equal(raster.prepareUniformBlend(injected, invalid as number), undefined);
  }
  assert.equal(calls.length, 0);
  assert.ok(raster.prepareUniformBlend(injected, 0.42));
  assert.deepEqual(calls, [[128, 0.42]]);
  const escaped = raster.bytes;
  escaped[escaped.length - 1] = 127;
  assert.equal(raster.prepareUniformBlend(injected, 0.5), undefined);
  const outputRaster = output();
  assert.ok(outputRaster.cacheOpaqueBase([]));
  outputRaster.composeTop({ raster, opacity: 0.5 }, injected);
  const reference = output();
  reference.recompose([{ raster, opacity: 0.5 }]);
  assert.deepEqual(pixels(outputRaster), pixels(reference));
  assert.equal(calls.length, 1);
  fill(raster, "#21137140");
  escaped[7] = 0;
  assert.equal(raster.prepareUniformBlend(injected, 0.5), undefined);
  escaped[7] = 64;
  assert.ok(raster.prepareUniformBlend(injected, 0.5));
  assert.deepEqual(calls, [
    [128, 0.42],
    [64, 0.5],
  ]);
  const point = { x: 1, y: 0, pressure: 1 };
  const source = layer();
  source.draw({ tool: "pen", color: "#77441180", sizePx: 1 }, at, point, new Uint8Array(width));
  assert.ok(source.prepareUniformBlend(injected, 1));
  source.draw({ tool: "eraser", color: "#000000ff", sizePx: 1 }, point, point, new Uint8Array(width));
  assert.equal(source.prepareUniformBlend(injected, 1), undefined);
  assert.deepEqual(calls, [
    [128, 0.42],
    [64, 0.5],
    [128, 1],
  ]);
});
