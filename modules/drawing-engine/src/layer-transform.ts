// Inverse-mapped nearest-neighbor transform of straight RGBA pixels.
// The center uses normalized document coordinates. Pixels outside the source
// become transparent. The input is never modified.
export function transformLayer(
  input: Uint8ClampedArray,
  width: number,
  height: number,
  center: { x: number; y: number },
  degrees: number,
  scale: number,
  translation: { x: number; y: number } = { x: 0, y: 0 },
): Uint8ClampedArray {
  if (
    !Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
    width < 1 || height < 1 || width * height * 4 !== input.length ||
    !Number.isFinite(center.x) || !Number.isFinite(center.y) ||
    center.x < 0 || center.x > 1 || center.y < 0 || center.y > 1 ||
    !Number.isFinite(degrees) || degrees < -360 || degrees > 360 ||
    !Number.isFinite(scale) || scale < 0.01 || scale > 10 ||
    !Number.isFinite(translation.x) || !Number.isFinite(translation.y) ||
    Math.abs(translation.x) > 1 || Math.abs(translation.y) > 1
  ) throw new RangeError("Invalid layer transform");

  const radians = degrees * Math.PI / 180;
  // Eliminate floating point drift at quarter turns.
  const snap = (value: number) => Math.abs(value) < 1e-12 ? 0 : Math.abs(value - 1) < 1e-12 ? 1 : Math.abs(value + 1) < 1e-12 ? -1 : value;
  const cos = snap(Math.cos(radians)) / scale;
  const sin = snap(Math.sin(radians)) / scale;
  const cx = center.x * (width - 1);
  const cy = center.y * (height - 1);
  // Translation is in normalized document units, applied after rotation and scaling.
  const tx = translation.x * Math.max(width - 1, 1);
  const ty = translation.y * Math.max(height - 1, 1);
  const output = new Uint8ClampedArray(input.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - tx - cx;
      const dy = y - ty - cy;
      const sx = Math.round(cx + cos * dx + sin * dy);
      const sy = Math.round(cy - sin * dx + cos * dy);
      if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
      const from = (sy * width + sx) * 4;
      const to = (y * width + x) * 4;
      output.set(input.subarray(from, from + 4), to);
    }
  }
  return output;
}
