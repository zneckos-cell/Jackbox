/**
 * Blend a cyan edge map into a copy of the input.
 * Use the largest RGB difference between opposite neighbors on either axis.
 * Clip neighbors at the image boundary and weight differences by neighbor alpha.
 * Transparent pixels retain their original bytes. Working memory is O(1)
 * beyond the output buffer.
 */
export function neon(
  input: Uint8ClampedArray,
  width: number,
  height: number,
  intensity: number,
): Uint8ClampedArray<ArrayBuffer> {
  if (
    !Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
    width < 1 || height < 1 || width > 4096 || height > 4096 ||
    width * height > 4096 * 2160 || input.length !== width * height * 4 ||
    !Number.isFinite(intensity) || intensity < 0 || intensity > 1
  ) throw new RangeError("invalidNeonInput");

  const output = new Uint8ClampedArray(input);
  if (intensity === 0) return output;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (!input[i + 3]) continue;
      const left = (y * width + Math.max(0, x - 1)) * 4;
      const right = (y * width + Math.min(width - 1, x + 1)) * 4;
      const up = (Math.max(0, y - 1) * width + x) * 4;
      const down = (Math.min(height - 1, y + 1) * width + x) * 4;
      let edge = 0;
      for (let c = 0; c < 3; c++) {
        const center = input[i + c] ?? 0;
        const neighbor = (offset: number) => center +
          ((input[offset + c] ?? 0) - center) * ((input[offset + 3] ?? 0) / 255);
        edge = Math.max(edge, Math.abs(neighbor(right) - neighbor(left)), Math.abs(neighbor(down) - neighbor(up)));
      }
      const colors = [edge * 0.25, edge * 0.8, edge];
      for (let c = 0; c < 3; c++)
        output[i + c] = Math.round((input[i + c] ?? 0) * (1 - intensity) + (colors[c] ?? 0) * intensity);
    }
  }
  return output;
}
