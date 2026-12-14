import assert from "node:assert/strict";
import { test } from "node:test";
import { LayerId } from "@jackbox/types/drawing";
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
