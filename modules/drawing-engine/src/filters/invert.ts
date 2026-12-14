import type { DrawingOperation, LayerId } from "@jackbox/types/drawing";

export type FilterOperation = Extract<DrawingOperation, { kind: "filterApply" }>;
type Filter = FilterOperation["payload"];

// Chain rounded bytes in commit order. Lookups never mutate the original layer.
export function channelTable(target: LayerId, filters: readonly Filter[], preview?: Filter) {
  let table: Uint8Array | undefined;
  function append(filter: Filter) {
    if (filter.target !== target || !filter.intensity) return;
    table ??= Uint8Array.from({ length: 256 }, (_, value) => value);
    table.forEach((value, i, bytes) => {
      bytes[i] = Math.round(value + filter.intensity * (255 - 2 * value));
    });
  }
  for (const filter of filters) append(filter);
  if (preview) append(preview);
  return table;
}
