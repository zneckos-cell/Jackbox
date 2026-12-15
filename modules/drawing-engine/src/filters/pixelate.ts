/**
 * Return a new RGBA raster with 8 by 8 blocks anchored at the document origin.
 * RGB averages are weighted by source alpha. Each pixel retains its own alpha.
 * Intensity interpolates from the original RGB to the block average.
 */
export function pixelate(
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
  ) throw new RangeError("invalidPixelateInput");

  const output = new Uint8ClampedArray(input);
  if (intensity === 0) return output;
  for (let y = 0; y < height; y += 8) {
    for (let x = 0; x < width; x += 8) {
      const bottom = Math.min(y + 8, height);
      const right = Math.min(x + 8, width);
      let red = 0, green = 0, blue = 0, alpha = 0;
      for (let row = y; row < bottom; row++) {
        for (let col = x; col < right; col++) {
          const i = (row * width + col) * 4;
          const weight = input[i + 3] ?? 0;
          red += (input[i] ?? 0) * weight;
          green += (input[i + 1] ?? 0) * weight;
          blue += (input[i + 2] ?? 0) * weight;
          alpha += weight;
        }
      }
      if (!alpha) continue;
      red /= alpha;
      green /= alpha;
      blue /= alpha;
      for (let row = y; row < bottom; row++) {
        for (let col = x; col < right; col++) {
          const i = (row * width + col) * 4;
          if (!input[i + 3]) continue;
          output[i] = Math.round((input[i] ?? 0) * (1 - intensity) + red * intensity);
          output[i + 1] = Math.round((input[i + 1] ?? 0) * (1 - intensity) + green * intensity);
          output[i + 2] = Math.round((input[i + 2] ?? 0) * (1 - intensity) + blue * intensity);
        }
      }
    }
  }
  return output;
}
