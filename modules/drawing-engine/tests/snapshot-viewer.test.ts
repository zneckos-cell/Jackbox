import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, DrawingId, type DrawingOperation, DrawingSnapshot } from "@jackbox/types/drawing";
import { createJournalSnapshot, createJournalViewer, createPenDocument } from "../src/index.ts";

function fixture() {
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: "0.1.0", revision: 0,
    width: 9, height: 9, background: "#00000000", committedFilters: [],
    orderedLayers: [{ id: crypto.randomUUID(), name: "Layer", locked: false, visible: true, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  const operations: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => operations.push(op));
  const layer = initial.orderedLayers[0];
  assert.ok(layer);
  assert.ok(engine.setTool({ tool: "pen", layerId: layer.id, sizePx: 1, color: "#ff0000ff" }).ok);
  const point = { x: 0.5, y: 0.5, pressure: 1 };
  assert.ok(engine.input({ kind: "down", pointerId: 1, point }).ok);
  assert.ok(engine.input({ kind: "up", pointerId: 1, point }).ok);
  return { initial, engine, operations };
}

test("journal viewer restores pixels and replays subsequent operations", async () => {
  const { initial, engine, operations } = fixture();
  const id = DrawingSnapshot.shape.bytesRef.parse(crypto.randomUUID());
  const { snapshot, bytes } = await createJournalSnapshot(initial, operations, id, 100);
  const viewer = createJournalViewer();
  assert.throws(() => viewer.getDocumentMeta(), /documentNotLoaded/);
  assert.ok((await viewer.loadDocument(snapshot, bytes)).ok);
  assert.deepEqual(viewer.getDocumentMeta(), engine.getDocumentMeta());
  function pixels(render: (target: CanvasRenderingContext2D) => void) {
    const data = new Uint8ClampedArray(9 * 9 * 4);
    render({
      createImageData: () => ({ data }),
      putImageData(image: ImageData) { data.set(image.data); },
    } as unknown as CanvasRenderingContext2D);
    return data;
  }
  assert.deepEqual(pixels(viewer.render), pixels(engine.render));
  assert.ok(engine.undo().ok);
  const op = operations.at(-1);
  assert.ok(op);
  const entry = { operation: op, resultingRevision: op.baseRevision + 1 };
  assert.ok(viewer.replay(entry).ok);
  assert.equal(viewer.replay(entry).ok, false);
  assert.equal(viewer.getDocumentMeta().revision, engine.getDocumentMeta().revision);
});

test("viewer rejects altered bytes and mismatched metadata and clears the old document", async () => {
  const { initial, operations } = fixture();
  const id = DrawingSnapshot.shape.bytesRef.parse(crypto.randomUUID());
  const { snapshot, bytes } = await createJournalSnapshot(initial, operations, id, 100);
  const viewer = createJournalViewer();
  assert.ok((await viewer.loadDocument(snapshot, bytes)).ok);
  const corrupt = bytes.slice();
  corrupt[0] = (corrupt[0] ?? 0) ^ 1;
  assert.equal((await viewer.loadDocument(snapshot, corrupt)).ok, false);
  assert.throws(() => viewer.getDocumentMeta());
  assert.equal((await viewer.loadDocument({ ...snapshot, revision: snapshot.revision + 1 }, bytes)).ok, false);
  assert.equal((await viewer.loadDocument({ ...snapshot, drawingId: DrawingId.parse(crypto.randomUUID()) }, bytes)).ok, false);
  assert.equal((await viewer.loadDocument({ ...snapshot, byteLength: bytes.length + 1 }, bytes)).ok, false);
});

test("a later load supersedes an earlier asynchronous load", async () => {
  const { initial, operations } = fixture();
  const id = DrawingSnapshot.shape.bytesRef.parse(crypto.randomUUID());
  const { snapshot, bytes } = await createJournalSnapshot(initial, operations, id, 100);
  const viewer = createJournalViewer();
  const first = viewer.loadDocument(snapshot, bytes);
  const second = viewer.loadDocument({ ...snapshot, contentHash: "0".repeat(64) }, bytes);
  assert.equal((await first).ok, false);
  assert.equal((await second).ok, false);
  assert.throws(() => viewer.getDocumentMeta());
});
