import assert from "node:assert/strict";
import { test } from "node:test";
import { transformLayer } from "../src/layer-transform.ts";

const center = { x: 0.5, y: 0.5 };
function pixels(values: number[]) {
  return Uint8ClampedArray.from(values.flatMap((v) => [v, 0, 0, 255]));
}
function reds(input: Uint8ClampedArray) {
  return Array.from({ length: input.length / 4 }, (_, i) => input[i * 4]);
}

test("layer transform preserves input and rotates around document center", () => {
  const input = pixels([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const original = input.slice();
  assert.deepEqual(transformLayer(input, 3, 3, center, 0, 1), input);
  assert.deepEqual(reds(transformLayer(input, 3, 3, center, 90, 1)), [7, 4, 1, 8, 5, 2, 9, 6, 3]);
  assert.deepEqual(reds(transformLayer(input, 3, 3, center, -90, 1)), [3, 6, 9, 2, 5, 8, 1, 4, 7]);
  assert.deepEqual(input, original);
});

test("layer transform scales and clips to transparent pixels", () => {
  const input = pixels([1, 2, 3, 4, 5]);
  assert.deepEqual(reds(transformLayer(input, 5, 1, center, 0, 2)), [2, 3, 3, 4, 4]);
  const result = transformLayer(input, 5, 1, center, 0, 0.5);
  assert.deepEqual(reds(result), [0, 1, 3, 5, 0]);
  assert.equal(result[3], 0);
  assert.equal(result[7], 255);
});

test("layer transform supports an off-center pivot and preserves alpha", () => {
  const input = Uint8ClampedArray.of(10, 20, 30, 128, 40, 50, 60, 0);
  assert.deepEqual([...transformLayer(input, 2, 1, { x: 0, y: 0 }, 180, 1)], [10, 20, 30, 128, 0, 0, 0, 0]);
});

test("layer transform rejects invalid dimensions and parameters", () => {
  const input = pixels([1]);
  assert.throws(() => transformLayer(input, 2, 1, center, 0, 1), RangeError);
  assert.throws(() => transformLayer(input, 1, 1, center, NaN, 1), RangeError);
  assert.throws(() => transformLayer(input, 1, 1, center, 0, 0), RangeError);
  assert.throws(() => transformLayer(input, 1, 1, { x: 2, y: 0 }, 0, 1), RangeError);
});


test("layer translation follows rotation and clips at document edges", () => {
  const input = pixels([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const original = input.slice();
  assert.deepEqual(reds(transformLayer(input, 3, 3, center, 0, 1, { x: 0.5, y: 0 })), [0, 1, 2, 0, 4, 5, 0, 7, 8]);
  assert.deepEqual(reds(transformLayer(input, 3, 3, center, 0, 1, { x: 0, y: -0.5 })), [4, 5, 6, 7, 8, 9, 0, 0, 0]);
  assert.deepEqual(reds(transformLayer(input, 3, 3, center, 90, 1, { x: 0.5, y: 0 })), [0, 7, 4, 0, 8, 5, 0, 9, 6]);
  assert.deepEqual(input, original);
});

test("layer translation rejects nonfinite and out of range values", () => {
  const input = pixels([1]);
  assert.throws(() => transformLayer(input, 1, 1, center, 0, 1, { x: NaN, y: 0 }), RangeError);
  assert.throws(() => transformLayer(input, 1, 1, center, 0, 1, { x: 0, y: -1.01 }), RangeError);
});
