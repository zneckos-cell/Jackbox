import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAWING_ENGINE_VERSION, DrawingDocument, DrawingOperation, LayerId, type DrawingOperation as Operation } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";

test("trusted flatten bakes committed visible pixels, preserves history and replays", async () => {
  const bottom = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const baked = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: DRAWING_ENGINE_VERSION, revision: 0,
    width: 4, height: 4, background: "#ffffff80", committedFilters: [],
    orderedLayers: [{ id: bottom, name: "Bottom", locked: false, visible: true, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  const operations: Operation[] = [];
  engine.onCommittedOperation((op) => operations.push(op));
  function operation(kind: string, payload: unknown) {
    return DrawingOperation.parse({ formatVersion: 1, drawingId: initial.drawingId, opId: crypto.randomUUID(),
      baseRevision: engine.getDocumentMeta().revision, kind, payload });
  }
  function apply(kind: string, payload: unknown) {
    assert.ok(engine.applyOperation(operation(kind, payload)).ok);
  }
  function dot(layerId: LayerId, color: string) {
    assert.ok(engine.setTool({ tool: "pen", layerId, sizePx: 1, color }).ok);
    assert.ok(engine.input({ kind: "down", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok);
    assert.ok(engine.input({ kind: "up", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok);
  }
  dot(bottom, "#ff0000aa");
  apply("layerCreate", { id: top, name: "Top" });
  dot(top, "#00ff00aa");
  apply("layerBlend", { layerId: top, blendMode: "multiply" });
  apply("layerOpacity", { layerId: top, opacity: 0.6 });
  assert.ok(engine.previewFilter({ target: "composite", preset: "invert", intensity: 1 }).ok);
  assert.ok(engine.commitFilter().ok);
  apply("layerLock", { layerId: bottom, locked: true });
  const points = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0.5, y: 0.5 }];
  const before = points.map((point) => engine.sampleColor(point));
  assert.ok(engine.previewFilter({ target: top, preset: "invert", intensity: 1 }).ok);
  const flatten = operation("layerFlatten", { id: baked, name: "Previous contributions" });
  assert.equal(engine.applyOperation(flatten).ok, false);
  assert.ok(engine.applyTrustedOperation(flatten).ok);
  assert.deepEqual(points.map((point) => engine.sampleColor(point)), before);
  assert.equal(engine.getDocumentMeta().background, "#00000000");
  assert.equal(engine.getDocumentMeta().orderedLayers.length, 1);
  assert.equal(engine.getDocumentMeta().committedFilters.length, 0);
  assert.equal(engine.getActiveLayer(), baked);
  assert.ok(engine.undo().ok);
  assert.equal(engine.getDocumentMeta().background, initial.background);
  assert.deepEqual(points.map((point) => engine.sampleColor(point)), before);
  assert.ok(engine.redo().ok);
  assert.deepEqual(points.map((point) => engine.sampleColor(point)), before);
  const restored = await restorePenJournal(await encodePenJournal(initial, operations), initial.drawingId);
  assert.deepEqual(points.map((point) => restored.engine.sampleColor(point)), before);
  assert.equal(restored.engine.getDocumentMeta().orderedLayers[0]?.id, baked);
});

test("older documents retain their version and reject flatten even through trusted replay", () => {
  const layer = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({ drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: "0.14.0",
    revision: 0, width: 2, height: 2, background: "#ffffffff", committedFilters: [],
    orderedLayers: [{ id: layer, name: "Base", locked: false, visible: true, opacity: 1, blendMode: "normal" }] });
  const engine = createPenDocument(initial);
  const op = DrawingOperation.parse({ formatVersion: 1, drawingId: initial.drawingId, opId: crypto.randomUUID(),
    baseRevision: 0, kind: "layerFlatten", payload: { id: crypto.randomUUID(), name: "Baked" } });
  assert.equal(engine.applyTrustedOperation(op).ok, false);
  assert.equal(engine.replay({ operation: op, resultingRevision: 1 }).ok, false);
});
