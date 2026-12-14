// Only for the final blend over an opaque base. Rounding intermediate layers
// to bytes would change the result of subsequent source-over operations.
export function writeBlendTable(table: Uint8ClampedArray, alpha: number) {
  const under = 1 - alpha;
  for (let source = 0; source < 256; source++) {
    for (let base = 0; base < 256; base++) {
      table[(source << 8) | base] = source * alpha + base * under;
    }
  }
}

export class UniformBlend {
  private alphaByte?: number;
  private opacity?: number;
  private table?: Uint8ClampedArray;

  // Validate each new preview session. Reuse at most one 64 KiB table.
  prepare(bytes: Uint8ClampedArray, opacity = 1) {
    const alpha = bytes[3];
    if (!alpha || !(opacity > 0 && opacity <= 1) || (alpha === 255 && opacity === 1)) return undefined;
    for (let i = 7; i < bytes.length; i += 4) {
      if (bytes[i] !== alpha) return undefined;
    }
    return this.forAlpha(alpha, opacity);
  }

  // The caller must have proved uniformity by a full overwrite or validation.
  forAlpha(alpha: number, opacity: number) {
    if (!alpha || !(opacity > 0 && opacity <= 1) || (alpha === 255 && opacity === 1)) return undefined;
    if (alpha !== this.alphaByte || opacity !== this.opacity) {
      this.table ??= new Uint8ClampedArray(65536);
      writeBlendTable(this.table, (alpha / 255) * opacity);
      this.opacity = opacity;
      this.alphaByte = alpha;
    }
    return this.table;
  }
}
