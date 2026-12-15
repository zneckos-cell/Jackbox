export type StudioSize = { width: number; height: number };

// Match the dimension and area limits in DrawingDocument before allocating a canvas.
export function parseStudioSize(width: string, height: string): StudioSize | null {
  const parseDimension = (raw: string) => {
    const text = raw.trim();
    if (!/^\d{1,4}$/.test(text)) return null;
    const value = Number(text);
    return value >= 1 && value <= 4096 ? value : null;
  };
  const w = parseDimension(width);
  const h = parseDimension(height);
  if (w === null || h === null || w * h > 4096 * 2160) return null;
  return { width: w, height: h };
}
