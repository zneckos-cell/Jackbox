import assert from "node:assert/strict";
import { test } from "node:test";
import { LayerId } from "@jackbox/types/drawing";
import { floodFill } from "../src/tools/fill/flood.ts";

const fill = {
  layerId: LayerId.parse(crypto.randomUUID()),
  at: { x: 0, y: 0, pressure: 1 },
  color: "#b133f480",
  tolerance: 0,
};

test("D01 fill cannot cross corners or wrap across a row boundary", () => {
  const bytes = new Uint8ClampedArray(3 * 3 * 4);
  for (const p of [0, 1, 4, 5, 6, 8]) bytes[p * 4 + 3] = 255;
  const before = bytes.slice();
  assert.equal(floodFill(bytes, 3, 3, { ...fill, at: { ...fill.at, x: 1 } }), 1);
  before.set([177, 51, 244, 128], 8);
  assert.deepEqual(bytes, before);
});

test("D01 fill traverses around a wall and updates each changed offset once", () => {
  const bytes = new Uint8ClampedArray(5 * 5 * 4);
  const wall = [2, 7, 12, 17];
  for (const p of wall) bytes[p * 4] = 200;
  const seen = new Set<number>();
  const changed = floodFill(bytes, 5, 5, { ...fill, at: { x: 1, y: 1, pressure: 0 } }, (i) => {
    assert.equal(i % 4, 0);
    assert.deepEqual([...bytes.slice(i, i + 4)], [177, 51, 244, 128]);
    assert.ok(!seen.has(i));
    seen.add(i);
  });
  assert.equal(changed, 21);
  assert.equal(seen.size, 21);
  for (let p = 0; p < 25; p++)
    assert.deepEqual(
      [...bytes.slice(4 * p, 4 * p + 4)],
      wall.includes(p) ? [200, 0, 0, 0] : [177, 51, 244, 128],
    );
});

test("D01 inclusive tolerance is relative to the seed in all four channels", () => {
  for (let c = 0; c < 4; c++) {
    const bytes = new Uint8ClampedArray(12);
    bytes[4 + c] = 5;
    bytes[8 + c] = 10;
    assert.equal(floodFill(bytes, 3, 1, { ...fill, tolerance: 5 / 255 }), 2);
    assert.equal(bytes[8 + c], 10);
    assert.equal(floodFill(bytes, 3, 1, { ...fill, tolerance: 1, color: "#90482000" }), 3);
    assert.deepEqual([...bytes], Array(3).fill([144, 72, 32, 0]).flat());
  }
});

test("D01 same-color seed still connects tolerant neighbors without duplicate notifications", () => {
  const bytes = Uint8ClampedArray.of(0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1);
  const replacement = { ...fill, color: "#00000000" };
  const offsets: number[] = [];
  assert.equal(floodFill(bytes, 1, 4, replacement), 0);
  assert.equal(
    floodFill(bytes, 1, 4, { ...replacement, tolerance: 1 / 255 }, (i) => offsets.push(i)),
    2,
  );
  assert.deepEqual(offsets, [4, 12]);
  assert.deepEqual(bytes, new Uint8ClampedArray(16));
});

test("D01 invalid geometry and parameters leave the layer intact", () => {
  const bytes = new Uint8ClampedArray(4);
  assert.throws(() => floodFill(bytes, 2, 1, fill), RangeError);
  assert.throws(() => floodFill(bytes, 1, 1, { ...fill, tolerance: NaN }), RangeError);
  assert.throws(() => floodFill(bytes, 1, 1, { ...fill, at: { ...fill.at, x: 1.01 } }), RangeError);
  assert.throws(() => floodFill(bytes, 1, 1, { ...fill, color: "#invalid" }), RangeError);
  assert.deepEqual(bytes, new Uint8ClampedArray(4));
});

test("D01 a full HD region fills without recursion", () => {
  const bytes = new Uint8ClampedArray(1920 * 1080 * 4);
  assert.equal(floodFill(bytes, 1920, 1080, { ...fill, at: { ...fill.at, x: 0.5, y: 0.5 } }), 1920 * 1080);
  const words = new Uint32Array(bytes.buffer);
  assert.ok(words.every((value) => value === words[0]));
  assert.deepEqual([...bytes.slice(-4)], [177, 51, 244, 128]);
});
