import assert from "node:assert/strict";
import { test } from "node:test";
import { neon } from "../src/filters/neon.ts";

test("neon highlights clipped edges and preserves input and alpha", () => {
  const input = Uint8ClampedArray.of(0, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255);
  const original = input.slice();
  assert.deepEqual([...neon(input, 3, 1, 1)], [64, 204, 255, 255, 64, 204, 255, 255, 0, 0, 0, 255]);
  assert.deepEqual([...neon(input, 3, 1, 0.5)], [32, 102, 128, 255, 159, 102, 128, 255, 128, 0, 0, 255]);
  assert.deepEqual(neon(input, 3, 1, 0), original);
  assert.deepEqual(input, original);
});

test("transparent neighbors do not create edges", () => {
  const input = Uint8ClampedArray.of(20, 30, 40, 255, 255, 255, 255, 0);
  assert.deepEqual([...neon(input, 2, 1, 1)], [0, 0, 0, 255, 255, 255, 255, 0]);
  assert.deepEqual([...neon(Uint8ClampedArray.of(12, 34, 56, 128), 1, 1, 1)], [0, 0, 0, 128]);
});

test("invalid neon inputs are rejected", () => {
  for (const [width, height, intensity] of [[0, 1, 1], [1, 2, 1], [1, 1, -1], [1, 1, NaN], [1, 1, 2]])
    assert.throws(() => neon(new Uint8ClampedArray(4), width ?? 0, height ?? 0, intensity ?? 0), RangeError);
});
