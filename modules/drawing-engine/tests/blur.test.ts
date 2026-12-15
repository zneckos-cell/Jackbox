import assert from "node:assert/strict";
import { test } from "node:test";
import { blur } from "../src/filters/blur.ts";

test("blur weights color by alpha, retains alpha and never mutates input", () => {
  const input = Uint8ClampedArray.of(255, 0, 0, 255, 0, 0, 255, 85, 0, 255, 0, 0);
  const original = input.slice();
  assert.deepEqual([...blur(input, 3, 1, 1)], [191, 0, 64, 255, 191, 0, 64, 85, 0, 255, 0, 0]);
  assert.deepEqual([...blur(input, 3, 1, 0.5)], [223, 0, 32, 255, 96, 0, 159, 85, 0, 255, 0, 0]);
  assert.deepEqual(blur(input, 3, 1, 0), original);
  assert.deepEqual(input, original);
});

test("sliding windows match a clipped reference at all edges", () => {
  const width = 11, height = 9;
  const input = Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => (i * 73 + Math.floor(i / 11)) % 256);
  const result = blur(input, width, height, 0.75);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    assert.equal(result[i + 3], input[i + 3]);
    if (!input[i + 3]) continue;
    let alpha = 0;
    const sums = [0, 0, 0];
    for (let row = Math.max(0, y - 3); row <= Math.min(height - 1, y + 3); row++)
      for (let col = Math.max(0, x - 3); col <= Math.min(width - 1, x + 3); col++) {
        const j = (row * width + col) * 4;
        const weight = input[j + 3] ?? 0;
        alpha += weight;
        for (let c = 0; c < 3; c++) sums[c] = (sums[c] ?? 0) + (input[j + c] ?? 0) * weight;
      }
    for (let c = 0; c < 3; c++)
      assert.equal(result[i + c], Math.round((input[i + c] ?? 0) * 0.25 + (sums[c] ?? 0) / alpha * 0.75));
  }
});

test("invalid inputs are rejected", () => {
  for (const [width, height, intensity] of [[0, 1, 1], [1, 2, 1], [1, 1, -1], [1, 1, NaN], [1, 1, 2]])
    assert.throws(() => blur(new Uint8ClampedArray(4), width ?? 0, height ?? 0, intensity ?? 0), RangeError);
});
