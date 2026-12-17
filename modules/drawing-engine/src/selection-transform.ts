export function transformSelection(
  input: Uint8ClampedArray, width: number, height: number,
  from: { x: number; y: number }, to: { x: number; y: number },
  degrees: number, translation: { x: number; y: number }, mode: "move" | "delete" | "copy",
): Uint8ClampedArray {
  const validUnit = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 ||
    input.length !== width * height * 4 || ![from.x, from.y, to.x, to.y].every(validUnit) ||
    !Number.isFinite(degrees) || Math.abs(degrees) > 360 ||
    ![translation.x, translation.y].every(n => Number.isFinite(n) && Math.abs(n) <= 1) ||
    !["move", "delete", "copy"].includes(mode)) throw new RangeError("invalidSelection");
  const x0 = Math.round(Math.min(from.x, to.x) * (width - 1));
  const x1 = Math.round(Math.max(from.x, to.x) * (width - 1));
  const y0 = Math.round(Math.min(from.y, to.y) * (height - 1));
  const y1 = Math.round(Math.max(from.y, to.y) * (height - 1));
  const output = mode === "copy" ? new Uint8ClampedArray(input.length) : new Uint8ClampedArray(input);
  if (mode !== "copy") {
    for (let y = y0; y <= y1; y++) output.fill(0, (y * width + x0) * 4, (y * width + x1 + 1) * 4);
  }
  if (mode === "delete") return output;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const angle = degrees * Math.PI / 180;
  const snap = (n: number) => Math.abs(n) < 1e-12 ? 0 : Math.abs(n - 1) < 1e-12 ? 1 : Math.abs(n + 1) < 1e-12 ? -1 : n;
  const cos = snap(Math.cos(angle)), sin = snap(Math.sin(angle));
  // Quarter turns swap the fractional center coordinates on an even by odd rectangle.
  // Align the destination center to the pixel grid to preserve every source pixel.
  const oddQuarter = cos === 0 && Math.abs(sin) === 1;
  const dcx = oddQuarter ? Math.floor(cx) + (cy % 1) : cx;
  const dcy = oddQuarter ? Math.floor(cy) + (cx % 1) : cy;
  const tx = Math.round(translation.x * Math.max(width - 1, 1));
  const ty = Math.round(translation.y * Math.max(height - 1, 1));
  const radiusX = Math.abs(cos) * (x1 - x0 + 1) / 2 + Math.abs(sin) * (y1 - y0 + 1) / 2;
  const radiusY = Math.abs(sin) * (x1 - x0 + 1) / 2 + Math.abs(cos) * (y1 - y0 + 1) / 2;
  for (let y = Math.max(0, Math.floor(dcy + ty - radiusY)); y <= Math.min(height - 1, Math.ceil(dcy + ty + radiusY)); y++) {
    for (let x = Math.max(0, Math.floor(dcx + tx - radiusX)); x <= Math.min(width - 1, Math.ceil(dcx + tx + radiusX)); x++) {
      const dx = x - tx - dcx, dy = y - ty - dcy;
      const sx = Math.round(cx + cos * dx + sin * dy);
      const sy = Math.round(cy - sin * dx + cos * dy);
      if (sx < x0 || sx > x1 || sy < y0 || sy > y1) continue;
      const src = (sy * width + sx) * 4, dst = (y * width + x) * 4;
      const sa = (input[src + 3] ?? 0) / 255;
      if (!sa) continue;
      const da = (output[dst + 3] ?? 0) / 255 * (1 - sa), alpha = sa + da;
      for (let c = 0; c < 3; c++) output[dst + c] = ((input[src + c] ?? 0) * sa + (output[dst + c] ?? 0) * da) / alpha;
      output[dst + 3] = 255 * alpha;
    }
  }
  return output;
}