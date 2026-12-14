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
  private table?: Uint8ClampedArray;

  // Called once per eligible preview session. Reuse at most one 64 KiB table.
  prepare(bytes: Uint8ClampedArray) {
    const alpha = bytes[3];
    if (!alpha || alpha === 255) return undefined;
    for (let i = 7; i < bytes.length; i += 4) {
      if (bytes[i] !== alpha) return undefined;
    }
    if (alpha !== this.alphaByte) {
      this.table ??= new Uint8ClampedArray(65536);
      writeBlendTable(this.table, alpha / 255);
      this.alphaByte = alpha;
    }
    return this.table;
  }
}
