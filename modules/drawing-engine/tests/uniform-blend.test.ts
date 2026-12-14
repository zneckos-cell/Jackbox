import assert from "node:assert/strict";
import { test } from "node:test";
import { UniformBlend, writeBlendTable } from "../src/filters/uniform-blend.ts";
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
});
