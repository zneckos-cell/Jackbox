import {
  DrawingSnapshot,
  type DrawingDocument,
  type DrawingOperation,
  type DrawingResult,
  type DrawingViewer,
} from "@jackbox/types/drawing";
import { encodePenJournal, restorePenJournal } from "./journal.ts";
import { MAX_JOURNAL_BYTES } from "./journal-budget.ts";
import type { createPenDocument } from "../index.ts";

type SnapshotViewer = Pick<DrawingViewer, "getDocumentMeta" | "loadDocument" | "replay" | "render" | "showPreview"> & {
  clearPreviews(): void;
};
type Engine = ReturnType<typeof createPenDocument>;

async function hash(bytes: Uint8Array) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", Uint8Array.from(bytes)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// bytesRef and creation time belong to the host. This format retains replayable history.
export async function createJournalSnapshot(
  initial: DrawingDocument,
  operations: readonly DrawingOperation[],
  bytesRef: DrawingSnapshot["bytesRef"],
  createdAt: number,
): Promise<{ snapshot: DrawingSnapshot; bytes: Uint8Array }> {
  const last = operations.at(-1);
  if (last?.kind === "stroke" && !last.payload.last) throw Error("unfinishedStroke");
  const bytes = await encodePenJournal(initial, operations);
  const snapshot = DrawingSnapshot.parse({
    drawingId: initial.drawingId,
    documentVersion: initial.formatVersion,
    revision: operations.length,
    contentHash: await hash(bytes),
    bytesRef,
    byteLength: bytes.length,
    createdAt,
  });
  return { snapshot, bytes };
}

// No input, network, preview or viewport methods are exposed by this adapter.
export function createJournalViewer(): SnapshotViewer {
  let engine: Engine | undefined;
  let generation = 0;
  const invalid: DrawingResult = { ok: false, code: "invalidOperation" };
  return {
    async loadDocument(raw, input) {
      const request = ++generation;
      engine = undefined;
      try {
        const snapshot = DrawingSnapshot.parse(raw);
        if (!(input instanceof Uint8Array) || input.length !== snapshot.byteLength || input.length > MAX_JOURNAL_BYTES + 32)
          return invalid;
        const bytes = Uint8Array.from(input);
        if (await hash(bytes) !== snapshot.contentHash) return invalid;
        const restored = await restorePenJournal(bytes, snapshot.drawingId);
        if (request !== generation || restored.discarded ||
          restored.initial.formatVersion !== snapshot.documentVersion ||
          restored.engine.getDocumentMeta().revision !== snapshot.revision) return invalid;
        engine = restored.engine;
        return { ok: true, value: undefined };
      } catch {
        return invalid;
      }
    },
    getDocumentMeta() {
      if (!engine) throw Error("documentNotLoaded");
      return engine.getDocumentMeta();
    },
    replay(entry) {
      return engine ? engine.replay(entry) : invalid;
    },
    showPreview(segment) { engine?.showPreview(segment); },
    clearPreviews() { engine?.clearPreviews(); },
    render(target) {
      if (!engine) throw Error("documentNotLoaded");
      engine.render(target);
    },
  };
}
