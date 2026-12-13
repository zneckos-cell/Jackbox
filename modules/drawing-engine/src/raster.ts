import type { DrawingOperation } from "@jackbox/types/drawing";

export type Stroke = Extract<DrawingOperation, { kind: "stroke" }>["payload"];
export type Point = Stroke["points"][number];

function rgba(color: string) {
  const packed = Number.parseInt(color.slice(1), 16);
  return [packed >>> 24, (packed >>> 16) & 255, (packed >>> 8) & 255, packed & 255] as const;
}

export class Raster {
  readonly width: number;
  readonly height: number;
  readonly bytes: Uint8ClampedArray<ArrayBuffer>;

  constructor(width: number, height: number, background: string) {
    this.width = width;
    this.height = height;
    this.bytes = new Uint8ClampedArray(width * height * 4);
    this.clear(background);
  }

  clear(color: string) {
    const pixel = rgba(color);
    this.bytes.set(pixel);
    const words = new Uint32Array(this.bytes.buffer);
    words.fill(words[0] ?? 0);
  }

  render(target: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) {
    const image = target.createImageData(this.width, this.height);
    image.data.set(this.bytes);
    target.putImageData(image, 0, 0);
  }

  // Sample the capsule at pixel centers. Cover overlapping segments only once per stroke.
  draw(style: Pick<Stroke, "sizePx" | "color">, a: Point, b: Point, covered: Uint8Array) {
    const x0 = Math.round(a.x * (this.width - 1)),
      y0 = Math.round(a.y * (this.height - 1));
    const dx = Math.round(b.x * (this.width - 1)) - x0,
      dy = Math.round(b.y * (this.height - 1)) - y0;
    const length2 = dx * dx + dy * dy;
    const radius = style.sizePx / 2;
    const ink = rgba(style.color);
    const alpha = ink[3] / 255;
    if (!alpha) return;
    const start = Math.max(0, Math.ceil(y0 + Math.min(0, dy) - radius));
    const end = Math.min(this.height - 1, Math.floor(y0 + Math.max(0, dy) + radius));
    for (let y = start; y <= end; y++) {
      // Restrict each scanline to the segment within one radius vertically.
      const t = dy ? (y - y0) / dy : 0;
      const reach = dy ? radius / Math.abs(dy) : 1;
      const left = x0 + dx * Math.max(0, t - reach),
        right = x0 + dx * Math.min(1, t + reach);
      const from = Math.max(0, Math.ceil(Math.min(left, right) - radius));
      const to = Math.min(this.width - 1, Math.floor(Math.max(left, right) + radius));
      for (let x = from; x <= to; x++) {
        const p = y * this.width + x;
        if (covered[p]) continue;
        const u = length2 ? Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / length2)) : 0;
        const rx = x - x0 - u * dx,
          ry = y - y0 - u * dy;
        const distance2 = rx * rx + ry * ry;
        // Half-open boundary keeps even diameters exact on axis-aligned lines.
        if (distance2 > radius ** 2 || (distance2 === radius ** 2 && (ry < 0 || (ry === 0 && rx < 0))))
          continue;
        covered[p] = 1;
        const i = p * 4;
        const under = ((this.bytes[i + 3] ?? 0) / 255) * (1 - alpha);
        const out = alpha + under;
        for (const c of [0, 1, 2] as const)
          this.bytes[i + c] = (ink[c] * alpha + (this.bytes[i + c] ?? 0) * under) / out;
        this.bytes[i + 3] = 255 * out;
      }
    }
  }
}
