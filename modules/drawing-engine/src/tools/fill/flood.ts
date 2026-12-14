import type { DrawingOperation } from "@jackbox/types/drawing";

type Fill = Extract<DrawingOperation, { kind: "fill" }>["payload"];

// The caller validates the operation, layer assignment and lock before editing.
// Straight RGBA replacement, including alpha. The observer may read but must not edit the layer.
export function floodFill(
  bytes: Uint8ClampedArray,
  width: number,
  height: number,
  { at, color, tolerance }: Fill,
  onChange?: (byteOffset: number) => void,
  uniform = false,
): number {
  const size = width * height;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 4096 ||
    height > 4096 ||
    size > 4096 * 2160 ||
    bytes.length !== size * 4 ||
    ![at.x, at.y, tolerance].every((value) => Number.isFinite(value) && value >= 0 && value <= 1) ||
    !/^#[0-9a-f]{8}$/i.test(color)
  )
    throw new RangeError("invalidOperation");

  const seed = Math.round(at.y * (height - 1)) * width + Math.round(at.x * (width - 1));
  // Big-endian reads match #RRGGBBAA, including when bytes is an unaligned subarray.
  const pixels = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const source = pixels.getUint32(seed * 4);
  const packed = Number.parseInt(color.slice(1), 16);

  const limit = Math.floor(tolerance * 255);
  // A trusted single-color raster has no other matching color to replace.
  if ((!limit || uniform) && packed === source) return 0;

  // Claim a whole horizontal run before queuing it. Disjoint runs are separated
  // by at least one pixel. Even a comb-shaped region fits this fixed bound.
  const visited = new Uint8Array(size);
  const runs = new Uint32Array(Math.ceil(width / 2) * height);
  let count = 0;
  let changed = 0;

  function matches(p: number) {
    if (visited[p]) return false;
    const candidate = pixels.getUint32(p * 4);
    if (!limit) return candidate === source;
    for (let shift = 0; shift < 32; shift += 8) {
      if (Math.abs(((candidate >>> shift) & 255) - ((source >>> shift) & 255)) > limit) return false;
    }
    return true;
  }

  function claim(p: number) {
    const row = p - (p % width);
    while (p > row && matches(p - 1)) p--;
    runs[count++] = p;
    do {
      visited[p] = 1;
      const i = p * 4;
      if (!limit || pixels.getUint32(i) !== packed) {
        pixels.setUint32(i, packed);
        changed++;
        onChange?.(i);
      }
      p++;
    } while (p < row + width && matches(p));
    visited[p - 1] = 2; // Inclusive end marker for this run.
  }

  claim(seed);
  while (count > 0) {
    const start = runs[--count] ?? 0;
    const end = start - (start % width) + width;
    for (let p = start; p < end; p++) {
      if (p >= width && matches(p - width)) claim(p - width);
      if (p + width < size && matches(p + width)) claim(p + width);
      if (visited[p] === 2) break;
    }
  }
  return changed;
}
