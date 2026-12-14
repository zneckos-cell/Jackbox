import type { DrawingOperation } from "@jackbox/types/drawing";
import { floodFill } from "./tools/fill/flood.ts";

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

  private readonly background: ReturnType<typeof rgba>;
  private readonly composite: Uint8ClampedArray<ArrayBuffer>;
  private brushBase?: Uint8ClampedArray<ArrayBuffer>;

  constructor(width: number, height: number, background: string) {
    this.width = width;
    this.height = height;
    this.bytes = new Uint8ClampedArray(width * height * 4);
    this.background = rgba(background);
    // A fully transparent black background needs no extra display buffer.
    this.composite = this.background.some(Boolean) ? new Uint8ClampedArray(this.bytes.length) : this.bytes;
    this.clear();
  }

  clear() {
    this.bytes.fill(0);
    if (this.bytes === this.composite) return;
    this.composite.set(this.background);
    const words = new Uint32Array(this.composite.buffer);
    words.fill(words[0] ?? 0);
  }

  private updateComposite(i: number) {
    if (this.bytes === this.composite) return;
    const alpha = (this.bytes[i + 3] ?? 0) / 255;
    const under = (this.background[3] / 255) * (1 - alpha);
    const out = alpha + under;
    for (const c of [0, 1, 2] as const)
      this.composite[i + c] = out
        ? ((this.bytes[i + c] ?? 0) * alpha + this.background[c] * under) / out
        : this.background[c];
    this.composite[i + 3] = 255 * out;
  }

  sampleColor({ x, y }: Pick<Point, "x" | "y">): string {
    if (![x, y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) throw new RangeError("invalidPoint");
    const column = Math.round(x * (this.width - 1));
    const row = Math.round(y * (this.height - 1));
    const start = (row * this.width + column) * 4;
    return `#${Array.from(this.composite.subarray(start, start + 4), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  }

  copyFrom(source: Raster) {
    this.bytes.set(source.bytes);
    if (this.bytes !== this.composite) this.composite.set(source.composite);
  }

  fill(payload: Extract<DrawingOperation, { kind: "fill" }>["payload"]) {
    floodFill(this.bytes, this.width, this.height, payload, (offset) => this.updateComposite(offset));
  }

  render(target: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) {
    const image = target.createImageData(this.width, this.height);
    image.data.set(this.composite);
    target.putImageData(image, 0, 0);
  }

  // Sample the capsule at pixel centers. Cover overlapping segments only once per stroke.
  draw(style: Pick<Stroke, "tool" | "sizePx" | "color">, a: Point, b: Point, covered: Uint8Array) {
    const x0 = Math.round(a.x * (this.width - 1)),
      y0 = Math.round(a.y * (this.height - 1));
    const dx = Math.round(b.x * (this.width - 1)) - x0,
      dy = Math.round(b.y * (this.height - 1)) - y0;
    const length2 = dx * dx + dy * dy;
    const radius = style.sizePx / 2;
    const ink = rgba(style.color);
    const erase = style.tool === "eraser";
    if (!erase && ink[3] === 0) return;
    const brush = style.tool === "brush";
    if (brush) this.brushBase ??= new Uint8ClampedArray(this.bytes.length);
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
        const prior = covered[p] ?? 0;
        if (prior === 255) continue;
        const u = length2 ? Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / length2)) : 0;
        const rx = x - x0 - u * dx,
          ry = y - y0 - u * dy;
        const distance2 = rx * rx + ry * ry;
        // Half-open boundary keeps even diameters exact on axis-aligned lines.
        if (distance2 > radius ** 2 || (distance2 === radius ** 2 && (ry < 0 || (ry === 0 && rx < 0))))
          continue;
        // Use the strongest touch per pixel, always blending from the pre-stroke layer.
        const coverage = brush ? Math.round(255 * (1 - Math.sqrt(distance2) / (radius + 0.5))) : 255;
        if (coverage <= prior) continue;
        covered[p] = coverage;
        const i = p * 4;
        if (erase) {
          this.bytes.fill(0, i, i + 4);
          this.updateComposite(i);
          continue;
        }
        const base = brush && this.brushBase ? this.brushBase : this.bytes;
        if (brush && !prior) {
          for (let c = 0; c < 4; c++) base[i + c] = this.bytes[i + c] ?? 0;
        }
        const alpha = (ink[3] / 255) * (coverage / 255);
        if (alpha * 255 <= 0.5) continue;
        const under = ((base[i + 3] ?? 0) / 255) * (1 - alpha);
        const out = alpha + under;
        for (const c of [0, 1, 2] as const)
          this.bytes[i + c] = (ink[c] * alpha + (base[i + c] ?? 0) * under) / out;
        this.bytes[i + 3] = 255 * out;
        this.updateComposite(i);
      }
    }
  }
}
