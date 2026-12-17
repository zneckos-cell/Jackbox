import { transformSelection } from "./selection-transform.ts";
import { transformLayer } from "./layer-transform.ts";
import type { DrawingOperation } from "@jackbox/types/drawing";
import type { UniformBlend } from "./filters/uniform-blend.ts";
import { transformColor, type ColorTable, type FilterOperation } from "./filters/invert.ts";
import { pixelate } from "./filters/pixelate.ts";
import { blur } from "./filters/blur.ts";
import { neon } from "./filters/neon.ts";
import { floodFill } from "./tools/fill/flood.ts";

export type Stroke = Extract<DrawingOperation, { kind: "stroke" }>["payload"];
export type Point = Stroke["points"][number];
export type RasterBounds = { left: number; top: number; right: number; bottom: number };

// One conservative [left, end) interval per row. End zero means untouched.
function includeSpan(rows: Uint16Array, i: number, left: number, end: number) {
  const previous = rows[i + 1] ?? 0;
  rows[i] = previous ? Math.min(rows[i] ?? left, left) : left;
  rows[i + 1] = Math.max(previous, end);
}

function rgba(color: string) {
  const packed = Number.parseInt(color.slice(1), 16);
  return [packed >>> 24, (packed >>> 16) & 255, (packed >>> 8) & 255, packed & 255] as const;
}

const identity = Uint8Array.from({ length: 256 }, (_, value) => value);
const MAX_CORRECTED_ROWS = 2048;
const MIN_COLOR_MAP_PIXELS = 32_768;

type BlendMode = "normal" | "multiply" | "screen" | "overlay";
type Layer = { raster: Raster; opacity: number; blendMode?: BlendMode; table?: ColorTable | undefined };

// Blend straight RGB before source-over alpha composition.
function blendChannel(base: number, source: number, mode: BlendMode) {
  if (mode === "multiply") return base * source / 255;
  if (mode === "screen") return 255 - (255 - base) * (255 - source) / 255;
  if (mode === "overlay") return base <= 127.5 ? 2 * base * source / 255 : 255 - 2 * (255 - base) * (255 - source) / 255;
  return source;
}

export class Raster {
  readonly width: number;
  readonly height: number;
  readonly #raw: Uint8ClampedArray<ArrayBuffer>;
  // An escaped view can be edited long after a new fill, even across a clear.
  // Never recover trust for this buffer. Aliased output writes are untrusted too.
  #untrusted = false;
  get bytes() {
    this.#untrusted = true;
    return this.#raw;
  }
  hasContent = false;

  // Conservative hint only. The prefix pass still checks every candidate pixel.
  private mayHaveMixedAlpha = false;
  // Only a fill replacing every pixel proves uniformity. Draws, partial fills
  // and merges drop the proof. A failed proof never triggers a full scan.
  private filledAlpha: number | undefined;
  // Independent of consumed dirty rectangles. Only untouched pixels outside
  // these intervals retain their original uniform color.
  #edits: Uint16Array | undefined;
  // Soft-brush coverage can produce many distinct RGBA values. Skip the
  // optional full interval scan once a brush contributes to tracked edits.
  #mayHaveManyEditedColors = false;
  #union: Uint16Array | undefined;
  // Conservative byte range for layer writes, independent of consumed dirty
  // rectangles. Erasing never shrinks the range. Unknown ranges scan in full.
  private firstWrite = 0;
  private endWrite = 0;
  private readonly background: ReturnType<typeof rgba>;
  private readonly composite: Uint8ClampedArray<ArrayBuffer>;
  private brushBase?: Uint8ClampedArray<ArrayBuffer>;
  private dirty: RasterBounds | undefined;
  private readonly renderImages = new WeakMap<object, ImageData>();

  constructor(width: number, height: number, background: string) {
    this.width = width;
    this.height = height;
    this.#raw = new Uint8ClampedArray(width * height * 4);
    this.background = rgba(background);
    // A fully transparent black background needs no extra display buffer.
    this.composite = this.background.some(Boolean) ? new Uint8ClampedArray(this.#raw.length) : this.#raw;
    this.clear();
  }

  hasBackground(color: string) {
    const bytes = rgba(color);
    return this.background.every((value, index) => value === bytes[index]);
  }

  // Copy a rendered composite into a newly created transparent layer.
  bakeFrom(source: Raster) {
    if (source.width !== this.width || source.height !== this.height || source === this ||
      this.background.some(Boolean)) throw new RangeError("invalidRaster");
    this.#raw.set(source.composite);
    this.hasContent = source.composite.some((value, index) => index % 4 === 3 && value !== 0);
    this.mayHaveMixedAlpha = true;
    this.#edits = undefined;
    this.filledAlpha = undefined;
    this.firstWrite = 0;
    this.endWrite = this.#raw.length;
    this.dirty = { left: 0, top: 0, right: this.width - 1, bottom: this.height - 1 };
  }

  filteredComposite(filters: readonly FilterOperation["payload"][]) {
    return this.filterPixels(this.composite.slice(), filters, true);
  }

  filtered(filters: readonly FilterOperation["payload"][]) {
    return this.filterPixels(this.#raw.slice(), filters, this.hasContent);
  }

  private filterPixels(pixels: Uint8ClampedArray<ArrayBuffer>, filters: readonly FilterOperation["payload"][], hasContent: boolean) {
    for (const filter of filters) {
      if (filter.preset === "neon") pixels = neon(pixels, this.width, this.height, filter.intensity);
      else if (filter.preset === "blur") pixels = blur(pixels, this.width, this.height, filter.intensity);
      else if (filter.preset === "pixelate") pixels = pixelate(pixels, this.width, this.height, filter.intensity);
      else {
        const table = { kind: "rgb", filters: [filter] } as const;
        for (let i = 0; i < pixels.length; i += 4) {
          const [red, green, blue] = transformColor(table, pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0);
          pixels[i] = red;
          pixels[i + 1] = green;
          pixels[i + 2] = blue;
        }
      }
    }
    const result = new Raster(this.width, this.height, "#00000000");
    result.#raw.set(pixels);
    result.hasContent = hasContent;
    return result;
  }

  // Composite a straight RGBA source over this raster, rounding once per output channel.
  over(source: Raster) {
    if (source.width !== this.width || source.height !== this.height || source === this) throw new RangeError("invalidRaster");
    const bytes = source.#raw;
    for (let i = 0; i < this.#raw.length; i += 4) {
      const sa = (bytes[i + 3] ?? 0) / 255;
      if (!sa) continue;
      const da = (this.#raw[i + 3] ?? 0) / 255 * (1 - sa);
      const alpha = sa + da;
      for (let c = 0; c < 3; c++)
        this.#raw[i + c] = ((bytes[i + c] ?? 0) * sa + (this.#raw[i + c] ?? 0) * da) / alpha;
      this.#raw[i + 3] = 255 * alpha;
    }
    this.hasContent ||= source.hasContent;
    this.#edits = undefined;
    this.#mayHaveManyEditedColors = true;
    this.filledAlpha = undefined;
    this.firstWrite = 0;
    this.endWrite = this.#raw.length;
    this.mayHaveMixedAlpha = true;
    if (this.#raw !== this.composite)
      for (let i = 0; i < this.#raw.length; i += 4) this.updateComposite(i);
    this.dirty = { left: 0, top: 0, right: this.width - 1, bottom: this.height - 1 };
  }

  selectionTransform(from: { x: number; y: number }, to: { x: number; y: number }, degrees: number,
    translation: { x: number; y: number }, mode: "move" | "delete" | "copy") {
    const pixels = transformSelection(this.#raw, this.width, this.height, from, to, degrees, translation, mode);
    this.replaceTransformedPixels(pixels);
  }

  private replaceTransformedPixels(pixels: Uint8ClampedArray) {
    this.#raw.set(pixels);
    this.hasContent = pixels.some((byte, index) => index % 4 === 3 && byte !== 0);
    this.#edits = undefined;
    this.#mayHaveManyEditedColors = true;
    this.filledAlpha = undefined;
    this.firstWrite = 0;
    this.endWrite = this.#raw.length;
    this.mayHaveMixedAlpha = true;
    if (this.#raw !== this.composite) {
      for (let i = 0; i < this.#raw.length; i += 4) this.updateComposite(i);
    }
    this.dirty = { left: 0, top: 0, right: this.width - 1, bottom: this.height - 1 };
  }

  transform(center: { x: number; y: number }, degrees: number, scale: number, translation?: { x: number; y: number }) {
    const pixels = transformLayer(this.#raw, this.width, this.height, center, degrees, scale, translation);
    this.replaceTransformedPixels(pixels);
  }
  clear() {
    this.#raw.fill(0);
    this.hasContent = false;
    this.#edits = undefined;
    this.#mayHaveManyEditedColors = false;
    this.filledAlpha = undefined;
    this.firstWrite = this.#raw.length;
    this.endWrite = 0;
    this.mayHaveMixedAlpha = false;
    this.dirty = { left: 0, top: 0, right: this.width - 1, bottom: this.height - 1 };
    if (this.#raw === this.composite) return;
    this.composite.set(this.background);
    const words = new Uint32Array(this.composite.buffer);
    words.fill(words[0] ?? 0);
  }

  private updateComposite(i: number) {
    if (i < this.firstWrite) this.firstWrite = i;
    if (i + 4 > this.endWrite) this.endWrite = i + 4;
    const byte = this.#raw[i + 3] ?? 0;
    if (byte !== 0 && byte !== 255) this.mayHaveMixedAlpha = true;
    if (this.#raw === this.composite) return;
    const alpha = byte / 255;
    const under = (this.background[3] / 255) * (1 - alpha);
    const out = alpha + under;
    for (const c of [0, 1, 2] as const)
      this.composite[i + c] = out
        ? ((this.#raw[i + c] ?? 0) * alpha + this.background[c] * under) / out
        : this.background[c];
    this.composite[i + 3] = 255 * out;
  }

  // Read straight layer RGBA without exposing the writable pixel buffer.
  sampleLayerColor({ x, y }: Pick<Point, "x" | "y">, table?: ColorTable): string {
    if (![x, y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) throw new RangeError("invalidPoint");
    const column = Math.round(x * (this.width - 1));
    const row = Math.round(y * (this.height - 1));
    const start = (row * this.width + column) * 4;
    const alpha = this.#raw[start + 3] ?? 0;
    if (!alpha) return "#00000000";
    const [red, green, blue] = transformColor(table, this.#raw[start] ?? 0, this.#raw[start + 1] ?? 0, this.#raw[start + 2] ?? 0);
    return `#${[red, green, blue, alpha].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  }
  sampleColor({ x, y }: Pick<Point, "x" | "y">): string {
    if (![x, y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) throw new RangeError("invalidPoint");
    const column = Math.round(x * (this.width - 1));
    const row = Math.round(y * (this.height - 1));
    const start = (row * this.width + column) * 4;
    return `#${Array.from(this.composite.subarray(start, start + 4), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  }

  copyFrom(source: Raster) {
    this.#raw.set(source.#raw);
    this.#untrusted ||= source.#untrusted || source.#raw.length !== this.#raw.length;
    this.hasContent = source.hasContent;
    this.filledAlpha = source.filledAlpha;
    this.#edits = !this.#untrusted && source.width === this.width && source.height === this.height
      ? source.#edits?.slice() : undefined;
    this.#mayHaveManyEditedColors = source.#mayHaveManyEditedColors;
    this.firstWrite = source.firstWrite;
    this.endWrite = source.endWrite;
    this.mayHaveMixedAlpha = source.mayHaveMixedAlpha;
    if (this.#raw !== this.composite) this.composite.set(source.composite);
    this.dirty = { left: 0, top: 0, right: this.width - 1, bottom: this.height - 1 };
  }

  clone() {
    const background = `#${this.background.map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
    const copy = new Raster(this.width, this.height, background);
    copy.copyFrom(this);
    return copy;
  }

  consumeDirtyBounds(): RasterBounds | undefined {
    const dirty = this.dirty;
    this.dirty = undefined;
    return dirty;
  }

  // A repeated intensity change cannot affect holes in the same layer. Mixed
  // alpha or uncached holes require the exact unrounded compositor instead.
  previewTop(source: Raster, table: ColorTable, reuseHoles: boolean): boolean {
    if (this.#raw === this.composite) this.#untrusted = true;
    const bytes = source.#raw;
    const out = this.composite;
    if (table instanceof Uint8Array) {
      for (let i = 0; i < bytes.length; i += 4) {
        const alpha = bytes[i + 3];
        if (alpha !== 255) {
          if (reuseHoles && alpha === 0) continue;
          return false;
        }
        out[i] = table[bytes[i] ?? 0] ?? 0;
        out[i + 1] = table[bytes[i + 1] ?? 0] ?? 0;
        out[i + 2] = table[bytes[i + 2] ?? 0] ?? 0;
        out[i + 3] = 255;
      }
      return true;
    }
    for (let i = 0; i < bytes.length; i += 4) {
      const alpha = bytes[i + 3];
      if (alpha !== 255) {
        if (reuseHoles && alpha === 0) continue;
        return false;
      }
      const [red, green, blue] = transformColor(table, bytes[i] ?? 0, bytes[i + 1] ?? 0, bytes[i + 2] ?? 0);
      out[i] = red;
      out[i + 1] = green;
      out[i + 2] = blue;
      out[i + 3] = 255;
    }
    return true;
  }

  // Only for the output raster. Its unused raw buffer is separate from the
  // visible composite on opaque backgrounds. Never quantize a blended base.
  cacheOpaqueBase(layers: readonly Layer[], ordinaryRender = false): boolean {
    if (this.background[3] !== 255) return false;
    if (layers.some(({ table }) => table && !(table instanceof Uint8Array))) return false;
    // Avoid scanning part of the prefix and then repeating that work in a full render.
    if (ordinaryRender && layers.some(({ raster, opacity }) =>
      raster.hasContent && opacity !== 0 && (opacity !== 1 || raster.mayHaveMixedAlpha)
    )) return false;
    this.#untrusted = true;
    const base = this.#raw;
    const cover = layers.at(-1);
    // An unfiltered full overwrite hides the entire lower stack. Leave the
    // eligibility checks above intact for ordinary rendering.
    if (
      ordinaryRender &&
      cover?.opacity === 1 &&
      cover.raster.filledAlpha === 255 &&
      !cover.table &&
      cover.raster.isSolidFill()
    ) {
      base.set(cover.raster.#raw);
      return true;
    }
    base.set(this.background);
    const words = new Uint32Array(base.buffer);
    words.fill(words[0] ?? 0);
    for (const { raster, opacity, table } of layers) {
      if (!raster.hasContent || opacity === 0) continue;
      if (opacity !== 1) return false;
      const bytes = raster.#raw;
      const sparse = raster.endWrite > 0 && raster.endWrite - raster.firstWrite <= bytes.length / 2;
      const start = sparse ? raster.firstWrite : 0;
      const end = sparse ? raster.endWrite : bytes.length;
      // Copy RGBA together only when the source alpha equals the opaque
      // destination alpha. Both views use the same native byte order.
      if (!table) {
        const source = new Uint32Array(bytes.buffer);
        for (let p = start / 4; p < end / 4; p++) {
          const alpha = bytes[p * 4 + 3];
          if (!alpha) continue;
          if (alpha !== 255) return false;
          words[p] = source[p] ?? 0;
        }
        continue;
      }
      for (let i = start; i < end; i += 4) {
        const alpha = bytes[i + 3];
        if (!alpha) continue;
        if (alpha !== 255) return false;
        for (let c = i; c < i + 3; c++) {
          const value = bytes[c] ?? 0;
          base[c] = table instanceof Uint8Array ? table[value] ?? value : value;
        }
      }
    }
    return true;
  }

  // Only scalars cross the cache boundary. An escaped view can change even
  // after a refill, so only a private full fill can skip alpha validation.
  prepareUniformBlend(cache: UniformBlend, opacity: number) {
    const alpha = this.#raw[3];
    if (typeof opacity !== "number" || !Number.isFinite(opacity)) return;
    if (!alpha || opacity <= 0 || opacity > 1 || (alpha === 255 && opacity === 1)) return;
    if (this.#untrusted || this.filledAlpha !== alpha) {
      for (let i = 7; i < this.#raw.length; i += 4) {
        if (this.#raw[i] !== alpha) return;
      }
    }
    return cache.forAlpha(alpha, opacity);
  }

  // Raw bytes can escape to callers. Treat the last full fill as a hint only
  // and validate every RGBA word before reducing a layer to a single color.
  isSolidFill() {
    if (this.filledAlpha === undefined || this.#raw[3] !== this.filledAlpha) return false;
    return !this.#untrusted || this.verifySolidPixels();
  }

  verifySolidPixels() {
    const pixels = new Uint32Array(this.#raw.buffer);
    const first = pixels[0];
    for (let i = 1; i < pixels.length; i++) if (pixels[i] !== first) return false;
    return true;
  }

  // With verified solid layers only the opaque base byte varies. Fold in the same
  // order as recompose, rounding once per final channel. Never cache across edits.
  solidMap(layers: readonly Layer[]) {
    if (layers.length < 2 || !layers.every(({ raster }) => raster.filledAlpha !== undefined)) return;
    if (!layers.every(({ raster }) => raster.isSolidFill())) return;
    return this.#channelMap(layers, 0);
  }

  #channelMap(layers: readonly Layer[], offset: number) {
    const map = new Uint8ClampedArray(3 * 256);
    const sources = layers.map(({ raster, opacity, table }) => ({
      alpha: ((raster.#raw[offset + 3] ?? 0) / 255) * opacity,
      color: transformColor(table, raster.#raw[offset] ?? 0, raster.#raw[offset + 1] ?? 0, raster.#raw[offset + 2] ?? 0),
    }));
    for (let channel = 0; channel < 3; channel++) {
      for (let base = 0; base < 256; base++) {
        let value = base;
        for (const { alpha, color } of sources) {
          const source = color[channel] ?? 0;
          value = source * alpha + value * (1 - alpha);
        }
        map[channel * 256 + base] = value;
      }
    }
    return map;
  }

  // Compare whole RGBA words without copying or exposing the private storage.
  // Return representative byte offsets only after checking every interval.
  private editColorOffsets() {
    const rows = this.#edits;
    if (!rows || this.#untrusted) return;
    if (this.#mayHaveManyEditedColors) return null;
    const words = new Uint32Array(this.#raw.buffer);
    let first = -1, second = -1;
    for (let y = 0; y < this.height; y++) {
      const row = y * this.width;
      const end = row + (rows[2 * y + 1] ?? 0);
      for (let p = row + (rows[2 * y] ?? 0); p < end; p++) {
        if (first < 0) first = p;
        else if (words[p] !== words[first]) {
          if (second < 0) second = p;
          else if (words[p] !== words[second]) return;
        }
      }
    }
    if (first >= 0) return { first: first * 4, second: second * 4 };
  }

  #correctColors(layers: readonly Layer[], edited: Raster, rows: Uint16Array) {
    const offsets = edited.editColorOffsets();
    if (!offsets) return false;
    const words = new Uint32Array(edited.#raw.buffer);
    const color = words[offsets.first / 4];
    const first = this.#channelMap(layers, offsets.first);
    const second = offsets.second < 0 ? first : this.#channelMap(layers, offsets.second);
    const out = this.composite, base = this.#raw;
    for (let y = 0; y < this.height; y++) {
      const row = y * this.width;
      const end = row + (rows[2 * y + 1] ?? 0);
      for (let p = row + (rows[2 * y] ?? 0); p < end; p++) {
        const map = words[p] === color ? first : second;
        const i = 4 * p;
        out[i] = map[base[i] ?? 0] ?? 0;
        out[i + 1] = map[256 + (base[i + 1] ?? 0)] ?? 0;
        out[i + 2] = map[512 + (base[i + 2] ?? 0)] ?? 0;
        // The preceding full-image pass already set opaque alpha.
      }
    }
    return true;
  }

  #editRows(layers: readonly Layer[]) {
    if (layers.length < 2) return;
    let rows: Uint16Array | undefined;
    let single: Raster | undefined;
    for (const { raster } of layers) {
      if (raster.#untrusted || raster.width !== this.width || raster.height !== this.height) return;
      const edits = raster.#edits;
      if (!edits) {
        if (raster.filledAlpha === undefined) return;
        continue;
      }
      if (!rows) {
        single = raster;
        rows = this.#union ??= new Uint16Array(this.height * 2);
        rows.set(edits);
      } else {
        single = undefined;
        for (let i = 0; i < edits.length; i += 2) {
          const end = edits[i + 1] ?? 0;
          if (end) includeSpan(rows, i, edits[i] ?? 0, end);
        }
      }
    }
    if (!rows) return;
    let pixels = 0,
      spans = 0,
      offset = -1;
    for (let y = 0; y < this.height; y++) {
      const left = rows[2 * y] ?? 0;
      const end = rows[2 * y + 1] ?? 0;
      // Find one pixel outside every edit, including when both corners changed.
      if (offset < 0 && (left > 0 || end < this.width)) {
        offset = 4 * (y * this.width + (left ? 0 : end));
      }
      if (!end) continue;
      pixels += end - left;
      spans++;
      // Limit the extra full-image lookup to the largest area tested against full composition.
      if (spans > MAX_CORRECTED_ROWS || pixels > (this.width * this.height) / 2) return;
    }
    if (offset >= 0) return { rows, offset, single: pixels >= MIN_COLOR_MAP_PIXELS ? single : undefined };
  }

  // Only for a preview over an exact cached prefix. Outside these rows the
  // target is the last contributor. Inside, start again at the raw prefix so
  // the top-only pass cannot introduce intermediate rounding.
  composeMiddle(stack: readonly Layer[], cache: UniformBlend) {
    // At effective alpha 1 the previous color is multiplied by zero. Start
    // again at the highest proven cover, preserving its filter and all layers
    // above. RGB tables never change alpha. Leave the raw prefix untouched.
    if (this.#raw === this.composite) this.#untrusted = true;
    let layers = stack;
    for (let i = stack.length - 1; i > 0; i--) {
      const cover = stack[i];
      if (cover?.opacity !== 1 || cover.raster.filledAlpha !== 255 || !cover.raster.isSolidFill()) continue;
      if (i === stack.length - 1 && !cover.table) {
        this.composite.set(cover.raster.#raw);
        return;
      }
      layers = stack.slice(i);
      break;
    }
    const target = layers[0];
    if (!target?.raster.hasContent || target.opacity === 0) return this.recompose(layers, undefined, true);
    let map = this.solidMap(layers);
    const edits = map ? undefined : this.#editRows(layers);
    if (edits) map = this.#channelMap(layers, edits.offset);
    if (map) {
      const out = this.composite;
      const base = this.#raw;
      for (let i = 0; i < base.length; i += 4) {
        out[i] = map[base[i] ?? 0] ?? 0;
        out[i + 1] = map[256 + (base[i + 1] ?? 0)] ?? 0;
        out[i + 2] = map[512 + (base[i + 2] ?? 0)] ?? 0;
        out[i + 3] = 255;
      }
      // Restore every edited pixel from the raw prefix, never from rounded output.
      if (edits) {
        if (edits.single && this.#correctColors(layers, edits.single, edits.rows)) return;
        for (let y = 0; y < this.height; y++) {
          const end = edits.rows[2 * y + 1] ?? 0;
          if (end)
            this.recompose(layers, { left: edits.rows[2 * y] ?? 0, right: end - 1, top: y, bottom: y }, true);
        }
      }
      return;
    }
    const bands: { top: number; bottom: number }[] = [];
    const stride = this.width * 4;
    for (let i = 1; i < layers.length; i++) {
      const layer = layers[i];
      if (!layer?.raster.hasContent || layer.opacity === 0) continue;
      const { firstWrite, endWrite } = layer.raster;
      if (!endWrite) return this.recompose(layers, undefined, true);
      const top = Math.floor(firstWrite / stride);
      const bottom = Math.floor((endWrite - 1) / stride);
      if (bottom - top + 1 > this.height / 2) return this.recompose(layers, undefined, true);
      bands.push({ top, bottom });
    }
    // Merge overlapping or adjacent ranges without reordering the layers.
    bands.sort((a, b) => a.top - b.top);
    let count = 0,
      rows = 0;
    for (const band of bands) {
      const previous = bands[count - 1];
      if (previous && band.top <= previous.bottom + 1) {
        rows += Math.max(0, band.bottom - previous.bottom);
        previous.bottom = Math.max(previous.bottom, band.bottom);
      } else {
        bands[count++] = band;
        rows += band.bottom - band.top + 1;
      }
    }
    if (rows > this.height / 2) return this.recompose(layers, undefined, true);
    this.composeTop(target, cache);
    bands.length = count;
    for (const band of bands) this.recompose(layers, { left: 0, right: this.width - 1, ...band }, true);
  }

  // Final visible layer only, after cacheOpaqueBase succeeded. Unknown
  // source alpha uses per-pixel arithmetic without a validation scan.
  composeTop(top: Layer, cache: UniformBlend) {
    if (top.raster.hasContent && top.opacity > 0) {
      const alpha = top.raster.filledAlpha;
      const blend = alpha === undefined ? undefined : top.raster.prepareUniformBlend(cache, top.opacity);
      this.previewOverOpaque(top.raster, top.table ?? identity, blend, top.opacity);
    } else this.recompose([top], undefined, true);
  }

  previewOverOpaque(source: Raster, table: ColorTable, blend?: Uint8ClampedArray, opacity = 1) {
    if (this.#raw === this.composite) this.#untrusted = true;
    const bytes = source.#raw;
    const out = this.composite;
    const base = this.#raw;
    if (blend && table instanceof Uint8Array) {
      for (let i = 0; i < bytes.length; i += 4) {
        out[i] = blend[((table[bytes[i] ?? 0] ?? 0) << 8) | (base[i] ?? 0)] ?? 0;
        out[i + 1] = blend[((table[bytes[i + 1] ?? 0] ?? 0) << 8) | (base[i + 1] ?? 0)] ?? 0;
        out[i + 2] = blend[((table[bytes[i + 2] ?? 0] ?? 0) << 8) | (base[i + 2] ?? 0)] ?? 0;
        out[i + 3] = 255;
      }
      return;
    }
    if (table instanceof Uint8Array) {
      for (let i = 0; i < bytes.length; i += 4) {
        const alpha = ((bytes[i + 3] ?? 0) / 255) * opacity;
        const under = 1 - alpha;
        out[i] = (table[bytes[i] ?? 0] ?? 0) * alpha + (base[i] ?? 0) * under;
        out[i + 1] = (table[bytes[i + 1] ?? 0] ?? 0) * alpha + (base[i + 1] ?? 0) * under;
        out[i + 2] = (table[bytes[i + 2] ?? 0] ?? 0) * alpha + (base[i + 2] ?? 0) * under;
        out[i + 3] = 255;
      }
      return;
    }
    for (let i = 0; i < bytes.length; i += 4) {
      const [sourceRed, sourceGreen, sourceBlue] = transformColor(
        table,
        bytes[i] ?? 0,
        bytes[i + 1] ?? 0,
        bytes[i + 2] ?? 0,
      );
      if (blend) {
        out[i] = blend[(sourceRed << 8) | (base[i] ?? 0)] ?? 0;
        out[i + 1] = blend[(sourceGreen << 8) | (base[i + 1] ?? 0)] ?? 0;
        out[i + 2] = blend[(sourceBlue << 8) | (base[i + 2] ?? 0)] ?? 0;
        out[i + 3] = 255;
        continue;
      }
      // Base alpha and output alpha are both exactly 1 for every input byte.
      const alpha = ((bytes[i + 3] ?? 0) / 255) * opacity;
      const under = 1 - alpha;
      out[i] = sourceRed * alpha + (base[i] ?? 0) * under;
      out[i + 1] = sourceGreen * alpha + (base[i + 1] ?? 0) * under;
      out[i + 2] = sourceBlue * alpha + (base[i + 2] ?? 0) * under;
      out[i + 3] = 255;
    }
  }

  recompose(layers: readonly Layer[], bounds?: RasterBounds, overOpaqueBase = false) {
    if (this.#raw === this.composite) this.#untrusted = true;
    const opaque = overOpaqueBase || this.background[3] === 255;
    const area = bounds ?? { left: 0, top: 0, right: this.width - 1, bottom: this.height - 1 };
    const left = Math.max(0, area.left), top = Math.max(0, area.top);
    const right = Math.min(this.width - 1, area.right), bottom = Math.min(this.height - 1, area.bottom);
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const i = (y * this.width + x) * 4;
        const backgroundAlpha = this.background[3] / 255;
        let alpha = backgroundAlpha;
        let red = this.background[0], green = this.background[1], blue = this.background[2];
        // cacheOpaqueBase only accepts opaque backgrounds and exact RGB bytes.
        // Resume at the target, preserving every subsequent blend and rounding.
        if (overOpaqueBase) {
          red = this.#raw[i] ?? 0;
          green = this.#raw[i + 1] ?? 0;
          blue = this.#raw[i + 2] ?? 0;
        }
        for (const { raster, opacity, table, blendMode = "normal" } of layers) {
          if (!raster.hasContent || opacity === 0) continue;
          const sourceAlpha = ((raster.#raw[i + 3] ?? 0) / 255) * opacity;
          if (!sourceAlpha) continue;
          const redByte = raster.#raw[i] ?? 0;
          const greenByte = raster.#raw[i + 1] ?? 0;
          const blueByte = raster.#raw[i + 2] ?? 0;
          let filteredRed: number, filteredGreen: number, filteredBlue: number;
          if (table instanceof Uint8Array) {
            filteredRed = table[redByte] ?? redByte;
            filteredGreen = table[greenByte] ?? greenByte;
            filteredBlue = table[blueByte] ?? blueByte;
          } else if (table) {
            [filteredRed, filteredGreen, filteredBlue] = transformColor(table, redByte, greenByte, blueByte);
          } else {
            filteredRed = redByte;
            filteredGreen = greenByte;
            filteredBlue = blueByte;
          }
          if (blendMode !== "normal") {
            const nextAlpha = sourceAlpha + alpha * (1 - sourceAlpha);
            const mix = (base: number, source: number) => nextAlpha
              ? ((1 - sourceAlpha) * alpha * base + (1 - alpha) * sourceAlpha * source +
                sourceAlpha * alpha * blendChannel(base, source, blendMode)) / nextAlpha : 0;
            red = mix(red, filteredRed);
            green = mix(green, filteredGreen);
            blue = mix(blue, filteredBlue);
            alpha = nextAlpha;
            continue;
          }
          const sourceRed = filteredRed * sourceAlpha;
          const sourceGreen = filteredGreen * sourceAlpha;
          const sourceBlue = filteredBlue * sourceAlpha;
          const under = 1 - sourceAlpha;
          // Over an opaque base every intermediate alpha remains exactly one.
          // Keep the original operation order and clamp only after the last layer.
          if (opaque) {
            red = sourceRed + red * under;
            green = sourceGreen + green * under;
            blue = sourceBlue + blue * under;
            continue;
          }
          const nextAlpha = sourceAlpha + alpha * under;
          red = nextAlpha ? (sourceRed + red * alpha * under) / nextAlpha : 0;
          green = nextAlpha ? (sourceGreen + green * alpha * under) / nextAlpha : 0;
          blue = nextAlpha ? (sourceBlue + blue * alpha * under) / nextAlpha : 0;
          alpha = nextAlpha;
        }
        this.composite[i] = red;
        this.composite[i + 1] = green;
        this.composite[i + 2] = blue;
        this.composite[i + 3] = 255 * alpha;
      }
    }
  }

  private markDirty(bounds: RasterBounds) {
    const left = Math.max(0, bounds.left), top = Math.max(0, bounds.top);
    const right = Math.min(this.width - 1, bounds.right), bottom = Math.min(this.height - 1, bounds.bottom);
    if (left > right || top > bottom) return;
    if (!this.dirty) this.dirty = { left, top, right, bottom };
    else {
      this.dirty.left = Math.min(this.dirty.left, left);
      this.dirty.top = Math.min(this.dirty.top, top);
      this.dirty.right = Math.max(this.dirty.right, right);
      this.dirty.bottom = Math.max(this.dirty.bottom, bottom);
    }
  }

  compositeFrom(source: Raster, opacity = 1) {
    if (source.width !== this.width || source.height !== this.height || !Number.isFinite(opacity) || opacity < 0 || opacity > 1)
      throw new RangeError("invalidComposite");
    if (opacity === 0 || !source.hasContent) return;
    this.hasContent = true;
    this.mayHaveMixedAlpha = true;
    this.#edits = undefined;
    this.#mayHaveManyEditedColors = false;
    this.filledAlpha = undefined;
    this.firstWrite = 0;
    this.endWrite = this.#raw.length;
    for (let i = 0; i < this.composite.length; i += 4) {
      const sourceAlpha = ((source.#raw[i + 3] ?? 0) / 255) * opacity;
      if (sourceAlpha === 0) continue;
      const destinationAlpha = (this.composite[i + 3] ?? 0) / 255;
      const alpha = sourceAlpha + destinationAlpha * (1 - sourceAlpha);
      for (const channel of [0, 1, 2] as const) {
        this.composite[i + channel] = alpha
          ? ((source.#raw[i + channel] ?? 0) * sourceAlpha + (this.composite[i + channel] ?? 0) * destinationAlpha * (1 - sourceAlpha)) / alpha
          : 0;
      }
      this.composite[i + 3] = 255 * alpha;
    }
  }

  fill(payload: Extract<DrawingOperation, { kind: "fill" }>["payload"]) {
    // Only strokes over a private full fill establish an editable baseline.
    // Flood fill reports each changed byte offset, including tolerance matches.
    const edits = this.#untrusted ? undefined : this.#edits;
    const uniform = !this.#untrusted && this.filledAlpha !== undefined;
    const changed = floodFill(this.#raw, this.width, this.height, payload, (offset) => {
      this.updateComposite(offset);
      const pixel = offset / 4;
      const x = pixel % this.width, y = Math.floor(pixel / this.width);
      this.markDirty({ left: x, top: y, right: x, bottom: y });
      if (edits) includeSpan(edits, y * 2, x, x + 1);
    }, uniform);
    const alpha = Number.parseInt(payload.color.slice(7, 9), 16);
    if (changed) {
      const complete = changed === this.width * this.height;
      this.#edits = complete ? undefined : edits;
      if (complete) this.#mayHaveManyEditedColors = false;
      this.filledAlpha = complete ? alpha : undefined;
    }
    if (alpha > 0) this.hasContent = true;
  }

  render(target: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) {
    if (this.#raw === this.composite) this.#untrusted = true;
    let image = this.renderImages.get(target);
    if (!image) {
      // Use native RGBA8 storage only when ImageData preserves the exact view.
      // Test doubles and older runtimes can still supply an independent buffer.
      if (typeof ImageData !== "undefined") {
        try {
          const shared = new ImageData(this.composite, this.width, this.height);
          if (shared.data === this.composite) image = shared;
        } catch {
          // Some implementations only accept a width and height.
        }
      }
      image ??= target.createImageData(this.width, this.height);
      this.renderImages.set(target, image);
    }
    if (image.data !== this.composite) image.data.set(this.composite);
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
    this.hasContent = true;
    this.markDirty({
      left: Math.floor(Math.min(x0, x0 + dx) - radius),
      top: Math.floor(Math.min(y0, y0 + dy) - radius),
      right: Math.ceil(Math.max(x0, x0 + dx) + radius),
      bottom: Math.ceil(Math.max(y0, y0 + dy) + radius),
    });
    if (!this.#untrusted && this.filledAlpha !== undefined && this.width <= 65535) {
      this.#edits = new Uint16Array(this.height * 2);
      this.#mayHaveManyEditedColors = false;
    }
    this.filledAlpha = undefined;
    const brush = style.tool === "brush";
    if (brush && this.#edits) this.#mayHaveManyEditedColors = true;
    if (brush) this.brushBase ??= new Uint8ClampedArray(this.#raw.length);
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
      if (this.#edits && from <= to) includeSpan(this.#edits, y * 2, from, to + 1);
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
          this.#raw.fill(0, i, i + 4);
          this.updateComposite(i);
          continue;
        }
        const base = brush && this.brushBase ? this.brushBase : this.#raw;
        if (brush && !prior) {
          for (let c = 0; c < 4; c++) base[i + c] = this.#raw[i + c] ?? 0;
        }
        const alpha = (ink[3] / 255) * (coverage / 255);
        if (alpha * 255 <= 0.5) continue;
        const under = ((base[i + 3] ?? 0) / 255) * (1 - alpha);
        const out = alpha + under;
        for (const c of [0, 1, 2] as const)
          this.#raw[i + c] = (ink[c] * alpha + (base[i + c] ?? 0) * under) / out;
        this.#raw[i + 3] = 255 * out;
        this.updateComposite(i);
      }
    }
  }
}
