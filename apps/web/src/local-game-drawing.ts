import { restorePenJournal } from "@jackbox/drawing-engine/journal";
import { DrawingId, type DrawingOperation, LayerId, type PreviewSegment } from "@jackbox/types/drawing";

// The full editor uses this connection without opening any local project store.
export async function connectGameEditor() {
  const data = document.body.dataset;
  const id = DrawingId.parse(data.drawingId);
  if (!data.csrf) throw new Error("missingCsrf");
  const headers = { "content-type": "application/json", "x-csrf-token": data.csrf };
  const path = `/play/api/drawings/${id}`;
  async function post(url: string, value: unknown) {
    const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(value) });
    if (!response.ok) throw new Error("saveFailed");
    return response.json() as Promise<unknown>;
  }
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) throw new Error("loadFailed");
  const initial = await response.json() as { journal: string; revision: number; layerId: string; writableLayers?: string[] };
  const restored = await restorePenJournal(Uint8Array.from(atob(initial.journal), (char) => char.charCodeAt(0)), id);
  if (restored.discarded || restored.operations.length !== initial.revision) throw new Error("invalidJournal");
  const writable = new Set((initial.writableLayers ?? [initial.layerId]).map((layer) => LayerId.parse(layer)));
  if (!writable.has(LayerId.parse(initial.layerId))) throw new Error("invalidLayer");
  restored.engine.selectLayer(LayerId.parse(initial.layerId));
  let revision = initial.revision;
  let failed = false;
  let tail = Promise.resolve();
  let pending = 0;
  const changed = () => document.dispatchEvent(new Event("gameSaveState"));
  function save(batch: DrawingOperation[]) {
    if (!batch.length) return;
    pending++;
    changed();
    tail = tail.then(async () => {
      if (failed || batch.length > 32) throw new Error("invalidBatch");
      const result = await post(path, { operations: batch }) as { result: { drawingRevision: number } };
      if (result.result.drawingRevision !== revision + batch.length) throw new Error("revisionMismatch");
      revision += batch.length;
    }).catch(() => { failed = true; }).finally(() => { pending--; changed(); });
  }
  let preview: PreviewSegment | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;
  function flush() {
    timer = undefined;
    if (busy || !preview || failed) return;
    const segment = preview;
    preview = undefined;
    busy = true;
    void post(`/play/api/live/${id}`, segment).catch(() => {}).finally(() => {
      busy = false;
      if (preview && !timer) timer = setTimeout(flush, 100);
    });
  }
  restored.engine.onPreviewSegment((segment) => {
    preview = segment;
    timer ??= setTimeout(flush, 100);
  });
  restored.engine.onCommittedOperation(() => {
    preview = undefined;
    if (timer) clearTimeout(timer);
    timer = undefined;
  });
  return {
    ...restored, id, writable, save,
    grantLayer(layer: string) { writable.add(LayerId.parse(layer)); },
    removeLayer(layer: string) { writable.delete(LayerId.parse(layer)); },
    get failed() { return failed; },
    get pending() { return pending; },
    async submit() {
      await tail;
      if (failed || pending || restored.engine.getLocalInputDraft()) throw new Error("saveFailed");
      await post("/play/api/submit", { revision });
    },
  };
}

// Only supported edits made on this page enter the history stack.
// Restored history may belong to another player.
export function createGameHistory() {
  const applied: string[] = [];
  const reverted: string[] = [];
  let strokeStart: string | undefined;
  return {
    record(operation: DrawingOperation) {
      if (operation.kind === "stroke") {
        strokeStart ??= operation.opId;
        if (!operation.payload.last) return;
        applied.push(strokeStart);
        strokeStart = undefined;
        reverted.length = 0;
        return;
      }
      if (operation.kind === "shape" || operation.kind === "fill" || operation.kind === "text" ||
        operation.kind === "clear" || operation.kind === "filterApply" || operation.kind === "filterRemove" ||
        operation.kind === "layerCreate" || operation.kind === "layerDuplicate" || operation.kind === "selectionTransform" || operation.kind === "layerRename" ||
        operation.kind === "layerOpacity" || operation.kind === "layerBlend" || operation.kind === "layerTransform") {
        applied.push(operation.opId);
        reverted.length = 0;
      } else if (operation.kind === "undo" && applied.at(-1) === operation.payload.targetOpId) {
        const id = applied.pop();
        if (id) reverted.push(id);
      } else if (operation.kind === "redo" && reverted.at(-1) === operation.payload.targetOpId) {
        const id = reverted.pop();
        if (id) applied.push(id);
      } else {
        applied.length = 0;
        reverted.length = 0;
      }
    },
    get canUndo() { return applied.length > 0; },
    get canRedo() { return reverted.length > 0; },
  };
}
