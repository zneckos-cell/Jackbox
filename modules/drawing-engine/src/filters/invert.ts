import type { DrawingOperation, LayerId } from "@jackbox/types/drawing";

export type FilterOperation = Extract<DrawingOperation, { kind: "filterApply" }>;
type Filter = FilterOperation["payload"];
export type FilterPipeline = { readonly kind: "rgb"; readonly filters: readonly Filter[] };
export type ColorTable = Uint8Array | FilterPipeline;

export function transformColor(table: ColorTable | undefined, red: number, green: number, blue: number) {
  if (!table) return [red, green, blue] as const;
  if (table instanceof Uint8Array)
    return [table[red] ?? red, table[green] ?? green, table[blue] ?? blue] as const;
  for (const filter of table.filters) {
    if (filter.preset === "invert") {
      red = Math.round(red + filter.intensity * (255 - 2 * red));
      green = Math.round(green + filter.intensity * (255 - 2 * green));
      blue = Math.round(blue + filter.intensity * (255 - 2 * blue));
    } else if (filter.preset === "grayscale") {
      const luminance = Math.round(0.299 * red + 0.587 * green + 0.114 * blue);
      red = Math.round(red + filter.intensity * (luminance - red));
      green = Math.round(green + filter.intensity * (luminance - green));
      blue = Math.round(blue + filter.intensity * (luminance - blue));
    } else if (filter.preset === "vivid") {
      const luminance = 0.299 * red + 0.587 * green + 0.114 * blue;
      const saturate = (channel: number) => Math.round(Math.min(255, Math.max(0,
        luminance + (channel - luminance) * (1 + filter.intensity))));
      red = saturate(red);
      green = saturate(green);
      blue = saturate(blue);
    } else if (filter.preset === "contrast") {
      const contrast = (channel: number) => Math.round(Math.min(255, Math.max(0,
        127.5 + (channel - 127.5) * (1 + filter.intensity))));
      red = contrast(red);
      green = contrast(green);
      blue = contrast(blue);
    } else if (filter.preset === "sepia") {
      const r = Math.min(255, Math.round(0.393 * red + 0.769 * green + 0.189 * blue));
      const g = Math.min(255, Math.round(0.349 * red + 0.686 * green + 0.168 * blue));
      const b = Math.min(255, Math.round(0.272 * red + 0.534 * green + 0.131 * blue));
      red = Math.round(red + filter.intensity * (r - red));
      green = Math.round(green + filter.intensity * (g - green));
      blue = Math.round(blue + filter.intensity * (b - blue));
    }
  }
  return [red, green, blue] as const;
}

// Chain rounded bytes in commit order. Lookups never mutate the original layer.
export function channelTable(
  target: LayerId,
  filters: readonly Filter[],
  preview?: Filter,
): ColorTable | undefined {
  const applicable = filters.filter((filter) => filter.target === target);
  if (preview?.target === target) applicable.push(preview);
  if (applicable.some((filter) => filter.preset === "grayscale" || filter.preset === "sepia" || filter.preset === "vivid"))
    return { kind: "rgb", filters: applicable } satisfies FilterPipeline;
  let table: Uint8Array | undefined;
  function append(filter: Filter) {
    table ??= Uint8Array.from({ length: 256 }, (_, value) => value);
    table.forEach((value, i, bytes) => {
      bytes[i] = filter.preset === "contrast"
        ? Math.round(Math.min(255, Math.max(0, 127.5 + (value - 127.5) * (1 + filter.intensity))))
        : Math.round(value + filter.intensity * (255 - 2 * value));
    });
  }
  for (const filter of applicable) if (filter.preset === "invert" || filter.preset === "contrast") append(filter);
  return table;
}
