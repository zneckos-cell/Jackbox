import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAWING_ENGINE_VERSION, DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";

test("layer merge requires engine version 0.12", () => {
  const [bottom, top] = [LayerId.parse(crypto.randomUUID()), LayerId.parse(crypto.randomUUID())] as const;
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: "0.11.0",
    width: 1, height: 1, background: "#ffffffff", revision: 0, committedFilters: [],
    orderedLayers: [bottom, top].map((id) => ({ id, name: "Layer", visible: true, locked: false, opacity: 1, blendMode: "normal" })),
  });
  const engine = createPenDocument(initial);
  function operation(kind: string, payload: unknown) {
    return DrawingOperation.parse({ formatVersion: 1, drawingId: initial.drawingId,
      opId: crypto.randomUUID(), baseRevision: 0, kind, payload });
  }
  assert.deepEqual(engine.applyOperation(operation("layerMerge", { layerId: top, into: bottom })),
    { ok: false, code: "invalidOperation" });
  assert.ok(engine.applyOperation(operation("layerTransform", {
    layerId: top, center: { x: 0.5, y: 0.5, pressure: 1 }, degrees: 90, scale: 1,
  })).ok);
  const mergeEngine = createPenDocument({ ...initial, engineVersion: "0.12.0" });
  assert.ok(mergeEngine.applyOperation(operation("layerMerge", { layerId: top, into: bottom })).ok);
});

test("layer merge validates adjacency and locks and restores history", async () => {
  const bottom = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: DRAWING_ENGINE_VERSION,
    width: 3, height: 3, background: "#00000000", revision: 0, committedFilters: [],
    orderedLayers: [bottom, top].map((id) => ({ id, name: "Layer", visible: true, locked: false, opacity: 1, blendMode: "normal" })),
  });
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  function operation(kind: string, payload: unknown) {
    return DrawingOperation.parse({ formatVersion: 1, drawingId: initial.drawingId,
      opId: crypto.randomUUID(), baseRevision: engine.getDocumentMeta().revision, kind, payload });
  }
  function apply(kind: string, payload: unknown) {
    assert.ok(engine.applyOperation(operation(kind, payload)).ok);
  }
  const point = { x: 0.5, y: 0.5, pressure: 1 };
  for (const [layerId, color] of [[bottom, "#ff0000ff"], [top, "#0000ff80"]] as const) {
    assert.ok(engine.setTool({ tool: "pen", layerId, color, sizePx: 1 }).ok);
    for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point }).ok);
  }
  const before = engine.sampleColor(point);
  assert.deepEqual(engine.applyOperation(operation("layerMerge", { layerId: bottom, into: top })), { ok: false, code: "invalidOperation" });
  assert.deepEqual(engine.applyOperation(operation("layerMerge", { layerId: top, into: top })), { ok: false, code: "invalidOperation" });
  apply("layerLock", { layerId: bottom, locked: true });
  assert.deepEqual(engine.applyOperation(operation("layerMerge", { layerId: top, into: bottom })), { ok: false, code: "locked" });
  apply("layerLock", { layerId: bottom, locked: false });
  apply("layerOpacity", { layerId: top, opacity: 0.5 });
  assert.deepEqual(engine.applyOperation(operation("layerMerge", { layerId: top, into: bottom })), { ok: false, code: "invalidOperation" });
  assert.ok(engine.undo().ok);
  apply("filterApply", { target: bottom, preset: "invert", intensity: 1 });
  assert.deepEqual(engine.applyOperation(operation("layerMerge", { layerId: top, into: bottom })), { ok: false, code: "invalidOperation" });
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(point), before);
  apply("layerMerge", { layerId: top, into: bottom });
  assert.equal(engine.getDocumentMeta().orderedLayers.length, 1);
  assert.equal(engine.getActiveLayer(), bottom);
  assert.equal(engine.sampleColor(point), before);
  assert.ok(engine.undo().ok);
  assert.equal(engine.getDocumentMeta().orderedLayers.length, 2);
  assert.equal(engine.sampleColor(point), before);
  assert.ok(engine.redo().ok);
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.equal(restored.engine.getDocumentMeta().orderedLayers.length, 1);
  assert.equal(restored.engine.sampleColor(point), before);
});
