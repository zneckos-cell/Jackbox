import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAWING_ENGINE_VERSION, DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";

test("composite cache follows live strokes, cancellation and preview changes", () => {
  const id = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: DRAWING_ENGINE_VERSION,
    width: 3, height: 1, background: "#ffffffff", revision: 0,
    orderedLayers: [{ id, name: "Layer", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
    committedFilters: [],
  });
  const engine = createPenDocument(initial);
  assert.ok(engine.applyOperation(DrawingOperation.parse({
    formatVersion: 1, drawingId: initial.drawingId, opId: crypto.randomUUID(), baseRevision: 0,
    kind: "filterApply", payload: { target: "composite", preset: "invert", intensity: 1 },
  })).ok);
  const left = { x: 0, y: 0, pressure: 1 };
  const right = { x: 1, y: 0, pressure: 1 };
  assert.equal(engine.sampleColor(left), "#000000ff");
  assert.ok(engine.setTool({ tool: "pen", layerId: id, color: "#ff0000ff", sizePx: 1 }).ok);
  assert.ok(engine.input({ kind: "down", pointerId: 1, point: left }).ok);
  assert.equal(engine.sampleColor(left), "#00ffffff");
  assert.ok(engine.input({ kind: "move", pointerId: 1, point: right }).ok);
  assert.equal(engine.sampleColor(right), "#00ffffff");
  assert.ok(engine.input({ kind: "cancel", pointerId: 1, point: right }).ok);
  assert.equal(engine.sampleColor(left), "#000000ff");
  assert.ok(engine.previewFilter({ target: "composite", preset: "invert", intensity: 1 }).ok);
  assert.equal(engine.sampleColor(left), "#ffffffff");
  engine.cancelFilterPreview();
  assert.equal(engine.sampleColor(left), "#000000ff");
});

test("remaining transparent layer still renders the document background", () => {
  const bottom = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: DRAWING_ENGINE_VERSION,
    width: 3, height: 1, background: "#ffffffff", revision: 0, committedFilters: [],
    orderedLayers: [{ id: bottom, name: "Bottom", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  function apply(kind: string, payload: unknown) {
    assert.ok(engine.applyOperation(DrawingOperation.parse({
      formatVersion: 1, drawingId: initial.drawingId, opId: crypto.randomUUID(),
      baseRevision: engine.getDocumentMeta().revision, kind, payload,
    })).ok);
  }
  apply("layerCreate", { id: top, name: "Top" });
  assert.ok(engine.setTool({ tool: "pen", layerId: top, color: "#ff0000ff", sizePx: 1 }).ok);
  for (const kind of ["down", "up"] as const)
    assert.ok(engine.input({ kind, pointerId: 1, point: { x: 1, y: 0, pressure: 1 } }).ok);
  apply("layerRemove", { layerId: bottom });
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#ffffffff");
});

test("composite filters follow layer filters and preserve history and journal", async () => {
  const bottom = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: DRAWING_ENGINE_VERSION,
    width: 3, height: 1, background: "#ffffffff", revision: 0, committedFilters: [],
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
  const point = { x: 0, y: 0, pressure: 1 };
  assert.ok(engine.setTool({ tool: "pen", layerId: bottom, color: "#ff0000ff", sizePx: 1 }).ok);
  for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point }).ok);
  apply("filterApply", { target: bottom, preset: "invert", intensity: 1 });
  assert.equal(engine.sampleColor(point), "#00ffffff");
  assert.ok(engine.previewFilter({ target: "composite", preset: "invert", intensity: 1 }).ok);
  assert.equal(engine.sampleColor(point), "#ff0000ff");
  assert.equal(engine.sampleColor(point, "activeLayer"), "#00000000");
  engine.cancelFilterPreview();
  assert.equal(engine.sampleColor(point), "#00ffffff");
  apply("filterApply", { target: "composite", preset: "invert", intensity: 1 });
  assert.equal(engine.sampleColor(point), "#ff0000ff");
  apply("filterRemove", { index: 1 });
  assert.equal(engine.sampleColor(point), "#00ffffff");
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(point), "#ff0000ff");
  assert.ok(engine.redo().ok);
  assert.equal(engine.sampleColor(point), "#00ffffff");
  assert.ok(engine.undo().ok);
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.equal(restored.engine.sampleColor(point), "#ff0000ff");
  apply("layerLock", { layerId: bottom, locked: true });
  assert.deepEqual(engine.previewFilter({ target: "composite", preset: "invert", intensity: 1 }), { ok: false, code: "locked" });
  assert.deepEqual(engine.applyOperation(operation("filterRemove", { index: 1 })), { ok: false, code: "locked" });
});
