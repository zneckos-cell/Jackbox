import assert from "node:assert/strict";
import { test } from "node:test";
import { pixelate } from "../src/filters/pixelate.ts";

test("pixelate uses alpha weighted RGB and preserves original alpha and input", () => {
  const input = Uint8ClampedArray.of(255, 0, 0, 255, 0, 0, 255, 85, 0, 255, 0, 0);
  const original = input.slice();
  assert.deepEqual([...pixelate(input, 3, 1, 1)], [191, 0, 64, 255, 191, 0, 64, 85, 0, 255, 0, 0]);
  assert.deepEqual(input, original);
  assert.deepEqual([...pixelate(input, 3, 1, 0.5)], [223, 0, 32, 255, 96, 0, 159, 85, 0, 255, 0, 0]);
  assert.deepEqual(pixelate(input, 3, 1, 0), input);
});

test("blocks are anchored to the origin and partial edge blocks remain separate", () => {
  const input = new Uint8ClampedArray(10 * 9 * 4);
  for (let i = 0; i < input.length; i += 4) {
    const x = (i / 4) % 10, y = Math.floor(i / 40);
    input.set([x < 8 ? 20 : 100, y < 8 ? 40 : 200, 0, 255], i);
  }
  assert.deepEqual(pixelate(input, 10, 9, 1), input);
  input.set([100, 40, 0, 255], 0);
  const output = pixelate(input, 10, 9, 1);
  assert.deepEqual([...output.slice(0, 4)], [21, 40, 0, 255]);
  assert.deepEqual([...output.slice(32, 36)], [100, 40, 0, 255]);
  assert.deepEqual([...output.slice(320, 324)], [20, 200, 0, 255]);
});

test("invalid dimensions, length and intensity are rejected", () => {
  const input = new Uint8ClampedArray(4);
  for (const [width, height, intensity] of [[0, 1, 1], [1, 2, 1], [1, 1, -1], [1, 1, NaN], [1, 1, 2]])
    assert.throws(() => pixelate(input, width ?? 0, height ?? 0, intensity ?? 0), RangeError);
});
