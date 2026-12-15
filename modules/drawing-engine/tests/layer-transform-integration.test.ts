import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAWING_ENGINE_VERSION, DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";

test("layer translation is versioned and survives undo and journal", async () => {
  const id = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: DRAWING_ENGINE_VERSION,
    width: 3, height: 3, background: "#00000000", revision: 0, committedFilters: [],
    orderedLayers: [{ id, name: "Layer", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  function operation(kind: string, payload: unknown) {
    return DrawingOperation.parse({ formatVersion: 1, drawingId: initial.drawingId,
      opId: crypto.randomUUID(), baseRevision: engine.getDocumentMeta().revision, kind, payload });
  }
  const payload = { layerId: id, center: { x: 0.5, y: 0.5, pressure: 1 }, degrees: 0, scale: 1, translation: { x: 0.5, y: 0.5 } };
  const older = createPenDocument({ ...initial, engineVersion: "0.13.0" });
  assert.deepEqual(older.applyOperation(operation("layerTransform", payload)), { ok: false, code: "invalidOperation" });
  const start = { x: 0, y: 0, pressure: 1 };
  const end = { x: 0.5, y: 0.5, pressure: 1 };
  assert.ok(engine.setTool({ tool: "pen", layerId: id, color: "#ff0000ff", sizePx: 1 }).ok);
  for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point: start }).ok);
  assert.ok(engine.applyOperation(operation("layerTransform", payload)).ok);
  assert.equal(engine.sampleColor(start), "#00000000");
  assert.equal(engine.sampleColor(end), "#ff0000ff");
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(start), "#ff0000ff");
  assert.ok(engine.redo().ok);
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.equal(restored.engine.sampleColor(end), "#ff0000ff");
});

test("layer transform requires engine version 0.11", () => {
  const id = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: "0.10.0",
    width: 1, height: 1, background: "#ffffffff", revision: 0, committedFilters: [],
    orderedLayers: [{ id, name: "Layer", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  const op = DrawingOperation.parse({ formatVersion: 1, drawingId: initial.drawingId,
    opId: crypto.randomUUID(), baseRevision: 0, kind: "layerTransform",
    payload: { layerId: id, center: { x: 0.5, y: 0.5, pressure: 1 }, degrees: 90, scale: 1 } });
  assert.deepEqual(engine.applyOperation(op), { ok: false, code: "invalidOperation" });
});

test("layer transform preserves raw pixels, filters, history and journal", async () => {
  const bottom = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: DRAWING_ENGINE_VERSION,
    width: 3, height: 3, background: "#00000000", revision: 0, committedFilters: [],
    orderedLayers: [{ id: bottom, name: "Bottom", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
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
  const start = { x: 0.5, y: 0, pressure: 1 };
  const end = { x: 1, y: 0.5, pressure: 1 };
  assert.ok(engine.setTool({ tool: "pen", layerId: bottom, color: "#ff0000ff", sizePx: 1 }).ok);
  for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point: start }).ok);
  apply("filterApply", { target: bottom, preset: "invert", intensity: 1 });
  apply("layerCreate", { id: top, name: "Top" });
  apply("layerTransform", { layerId: bottom, center: { x: 0.5, y: 0.5, pressure: 1 }, degrees: 90, scale: 1 });
  assert.equal(engine.getActiveLayer(), top);
  assert.equal(engine.sampleColor(start, "activeLayer"), "#00000000");
  assert.equal(engine.sampleColor(end, "composite"), "#00ffffff");
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(start, "composite"), "#00ffffff");
  assert.equal(engine.sampleColor(end, "composite"), "#00000000");
  assert.ok(engine.redo().ok);
  assert.equal(engine.sampleColor(end, "composite"), "#00ffffff");
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.equal(restored.engine.sampleColor(end, "composite"), "#00ffffff");
  assert.ok(restored.engine.undo().ok);
  assert.equal(restored.engine.sampleColor(start, "composite"), "#00ffffff");
  apply("layerLock", { layerId: bottom, locked: true });
  assert.deepEqual(engine.applyOperation(operation("layerTransform", {
    layerId: bottom, center: { x: 0.5, y: 0.5, pressure: 1 }, degrees: 90, scale: 1,
  })), { ok: false, code: "locked" });
});
