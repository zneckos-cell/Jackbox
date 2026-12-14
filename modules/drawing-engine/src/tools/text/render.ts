import type { DrawingOperation } from "@jackbox/types/drawing";
import type { Raster, Point } from "../../raster.ts";
import { glyph } from "./font.ts";

type TextMark = Extract<DrawingOperation, { kind: "text" }>["payload"];

export function renderText(raster: Raster, payload: TextMark, covered: Uint8Array) {
  const { width, height } = raster;
  const { sizePx, color, at } = payload;
  const xMax = width - 1,
    yMax = height - 1;
  const top = Math.round(at.y * yMax);
  let left = Math.round(at.x * xMax);
  const columns = Math.max(1, Math.round(sizePx * 0.5));
  const advance = Math.max(1, Math.round(sizePx * 0.6));
  const style = { tool: "pen", color, sizePx: 1 } as const;
  covered.fill(0);
  for (const character of payload.text.normalize("NFC")) {
    if (left >= width) break;
    const rows = glyph(character);
    const clipped = Math.min(columns, width - left);
    for (let y = 0; y < sizePx && top + y < height; y++) {
      const sy = Math.floor(((y + 0.5) * 10) / sizePx);
      const bits = Number.parseInt(rows[sy] ?? "0", 32);
      if (!bits) continue;
      const point = (x: number): Point => ({
        x: (left + x) / Math.max(xMax, 1),
        y: (top + y) / Math.max(yMax, 1),
        pressure: 1,
      });
      let start = -1;
      for (let x = 0; x <= clipped; x++) {
        const sx = Math.floor(((x + 0.5) * 5) / columns);
        const on = x < clipped && (bits & (16 >> sx)) !== 0;
        if (on && start < 0) start = x;
        if (!on && start >= 0) {
          raster.draw(style, point(start), point(x - 1), covered);
          start = -1;
        }
      }
    }
    left += advance;
  }
}
