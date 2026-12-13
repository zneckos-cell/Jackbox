import type { DrawingOperation } from "@jackbox/types/drawing";
import type { Raster, Point } from "../../raster.ts";

type Shape = Extract<DrawingOperation, { kind: "shape" }>["payload"];

// Both corners are inclusive. Outline widths extend inward so the shape stays within the drag box.
export function renderShape(raster: Raster, shape: Shape, covered: Uint8Array): void {
  const { width, height } = raster;
  if (covered.length !== width * height) throw Error("invalidCoverage");
  covered.fill(0);
  const pen = { tool: "pen", sizePx: shape.sizePx, color: shape.color } as const;
  if (shape.shape === "line") {
    raster.draw(pen, shape.start, shape.end, covered);
    return;
  }
  const ax = Math.round(shape.start.x * (width - 1)),
    ay = Math.round(shape.start.y * (height - 1));
  const bx = Math.round(shape.end.x * (width - 1)),
    by = Math.round(shape.end.y * (height - 1));
  const left = Math.min(ax, bx),
    top = Math.min(ay, by),
    right = Math.max(ax, bx),
    bottom = Math.max(ay, by);
  const cx = (left + right) / 2,
    cy = (top + bottom) / 2;
  const rx = (right - left + 1) / 2,
    ry = (bottom - top + 1) / 2;
  const rowPen = { ...pen, sizePx: 1 };
  const point = (x: number, y: number): Point => ({
    x: x / Math.max(1, width - 1),
    y: y / Math.max(1, height - 1),
    pressure: 1,
  });
  function span(y: number, lo: number, hi: number) {
    if (lo <= hi) raster.draw(rowPen, point(lo, y), point(hi, y), covered);
  }
  function extent(y: number, inset: number) {
    const a = rx - inset,
      b = ry - inset;
    if (a <= 0 || b <= 0 || Math.abs(y - cy) >= b) return -1;
    return shape.shape === "rectangle" ? a - 0.5 : a * Math.sqrt(1 - ((y - cy) / b) ** 2);
  }
  for (let y = top; y <= bottom; y++) {
    // A two-pixel wide tall ellipse still needs both center columns at its tips.
    const outer = Math.max(0.5, extent(y, 0));
    const x0 = Math.ceil(cx - outer),
      x1 = Math.floor(cx + outer);
    const inner = shape.filled ? -1 : extent(y, shape.sizePx);
    if (inner < 0) span(y, x0, x1);
    else {
      span(y, x0, Math.ceil(cx - inner) - 1);
      span(y, Math.floor(cx + inner) + 1, x1);
    }
  }
}
