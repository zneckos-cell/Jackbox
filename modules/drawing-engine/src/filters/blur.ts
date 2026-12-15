/**
 * Return a box-blurred RGBA copy using a radius of 3 pixels.
 * The window is clipped at image edges. RGB averages are weighted by alpha,
 * while each output pixel retains its original alpha. Intensity interpolates
 * between the original color and the average.
 *
 * Sliding column and row sums require O(width) working memory.
 */
export function blur(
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
  ) throw new RangeError("invalidBlurInput");

  const output = new Uint8ClampedArray(input);
  if (intensity === 0) return output;
  const radius = 3;
  const columns = new Float64Array(width * 4);
  function addRow(row: number, sign: number) {
    for (let x = 0; x < width; x++) {
      const i = (row * width + x) * 4;
      const c = x * 4;
      const alpha = (input[i + 3] ?? 0) * sign;
      columns[c] = (columns[c] ?? 0) + (input[i] ?? 0) * alpha;
      columns[c + 1] = (columns[c + 1] ?? 0) + (input[i + 1] ?? 0) * alpha;
      columns[c + 2] = (columns[c + 2] ?? 0) + (input[i + 2] ?? 0) * alpha;
      columns[c + 3] = (columns[c + 3] ?? 0) + alpha;
    }
  }
  for (let row = 0; row <= Math.min(radius, height - 1); row++) addRow(row, 1);
  for (let y = 0; y < height; y++) {
    let red = 0, green = 0, blue = 0, alpha = 0;
    function addColumn(x: number, sign: number) {
      const c = x * 4;
      red += (columns[c] ?? 0) * sign;
      green += (columns[c + 1] ?? 0) * sign;
      blue += (columns[c + 2] ?? 0) * sign;
      alpha += (columns[c + 3] ?? 0) * sign;
    }
    for (let x = 0; x <= Math.min(radius, width - 1); x++) addColumn(x, 1);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (alpha && input[i + 3]) {
        output[i] = Math.round((input[i] ?? 0) * (1 - intensity) + red / alpha * intensity);
        output[i + 1] = Math.round((input[i + 1] ?? 0) * (1 - intensity) + green / alpha * intensity);
        output[i + 2] = Math.round((input[i + 2] ?? 0) * (1 - intensity) + blue / alpha * intensity);
      }
      if (x - radius >= 0) addColumn(x - radius, -1);
      if (x + radius + 1 < width) addColumn(x + radius + 1, 1);
    }
    if (y - radius >= 0) addRow(y - radius, -1);
    if (y + radius + 1 < height) addRow(y + radius + 1, 1);
  }
  return output;
}
