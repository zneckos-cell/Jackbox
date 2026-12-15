import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, DrawingId, type DrawingSnapshot } from "@jackbox/types/drawing";
import { createDrawingReceiver } from "../src/index.ts";

const id = DrawingId.parse(crypto.randomUUID());
const layer = crypto.randomUUID();
const initial = DrawingDocument.parse({
  drawingId: id, width: 16, height: 9, formatVersion: 1, engineVersion: "0.14.0",
  revision: 0, background: "#ffffffff", committedFilters: [],
  orderedLayers: [{ id: layer, name: "Layer", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
});

async function snapshot(revision: number) {
  const bytes = new Uint8Array([revision + 1]);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const data: DrawingSnapshot = {
    drawingId: id, documentVersion: 1, revision, bytesRef: crypto.randomUUID() as DrawingSnapshot["bytesRef"],
    contentHash: Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join(""),
    byteLength: bytes.length, createdAt: 0,
  };
  return { data, bytes };
}
function operation(baseRevision: number) {
  return {
    operation: { formatVersion: 1, drawingId: id, opId: crypto.randomUUID(), baseRevision,
      kind: "layerRename", payload: { layerId: layer, name: "Renamed" } },
    resultingRevision: baseRevision + 1,
  };
}
function fixture() {
  let allowed = true;
  const receiver = createDrawingReceiver({
    drawingId: id, canRead: () => allowed,
    createViewer() {
      let meta = structuredClone(initial);
      return {
        getDocumentMeta: () => meta,
        async loadDocument(snap) { meta = { ...meta, revision: snap.revision }; return { ok: true, value: undefined }; },
        replay(entry) {
          if (entry.operation.baseRevision !== meta.revision) return { ok: false, code: "revisionGap" };
          meta = { ...meta, revision: entry.resultingRevision };
          return { ok: true, value: undefined };
        },
      };
    },
  });
  return { receiver, revoke: () => { allowed = false; } };
}

test("ordered operations deduplicate and gaps require a sufficiently new snapshot", async () => {
  const { receiver } = fixture();
  const base = await snapshot(0);
  assert.equal(await receiver.recover(base.data, base.bytes), "recovered");
  const first = operation(0);
  assert.equal(receiver.receive(first), "applied");
  assert.equal(receiver.receive(first), "duplicate");
  assert.equal(receiver.receive(operation(2)), "needsSnapshot");
  assert.equal(receiver.getViewer(), null);
  assert.equal(await receiver.recover(base.data, base.bytes), "stale");
  const newer = await snapshot(3);
  assert.equal(await receiver.recover(newer.data, newer.bytes), "recovered");
  assert.equal(receiver.receive(first), "stale");
  assert.equal(receiver.receive(operation(3)), "applied");
});

test("conflicting revisions, wrong drawings and corrupt snapshots are rejected", async () => {
  const { receiver } = fixture();
  const base = await snapshot(0);
  assert.equal(await receiver.recover(base.data, new Uint8Array([99])), "invalid");
  assert.equal(await receiver.recover(base.data, base.bytes), "recovered");
  const first = operation(0);
  assert.equal(receiver.receive(first), "applied");
  assert.equal(receiver.receive(operation(0)), "needsSnapshot");
  const other = operation(1);
  other.operation.drawingId = DrawingId.parse(crypto.randomUUID());
  assert.equal(receiver.receive(other), "invalid");
  assert.equal(receiver.receive({}), "invalid");
});

test("revoked permission clears the view and denies recovery and operations", async () => {
  const { receiver, revoke } = fixture();
  const base = await snapshot(0);
  assert.equal(await receiver.recover(base.data, base.bytes), "recovered");
  revoke();
  assert.equal(receiver.getViewer(), null);
  assert.equal(receiver.receive(operation(0)), "denied");
  assert.equal(await receiver.recover(base.data, base.bytes), "denied");
});

test("permission revoked while loading never publishes the candidate", async () => {
  let allowed = true;
  let resume: (() => void) | undefined;
  let started: (() => void) | undefined;
  const loading = new Promise<void>((resolve) => { started = resolve; });
  const receiver = createDrawingReceiver({
    drawingId: id,
    canRead: () => allowed,
    createViewer() {
      return {
        getDocumentMeta: () => initial,
        async loadDocument() {
          started?.();
          await new Promise<void>((resolve) => { resume = resolve; });
          return { ok: true, value: undefined };
        },
        replay: () => ({ ok: false, code: "invalidOperation" }),
      };
    },
  });
  const base = await snapshot(0);
  const recovery = receiver.recover(base.data, base.bytes);
  await loading;
  allowed = false;
  resume?.();
  assert.equal(await recovery, "denied");
  assert.equal(receiver.getViewer(), null);
});
