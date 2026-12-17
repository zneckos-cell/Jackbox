import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAWING_ENGINE_VERSION, DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";

test("bounded history checkpoints preserve pixels and metadata across undo, redo and branching", () => {
  const id = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({ drawingId: crypto.randomUUID(), formatVersion: 1,
    engineVersion: DRAWING_ENGINE_VERSION, revision: 0, width: 16, height: 12, background: "#ffffffff",
    committedFilters: [], orderedLayers: [{ id, name: "Base", visible: true, locked: false, opacity: 1, blendMode: "normal" }] });
  const engine = createPenDocument(initial);
  const operations: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => operations.push(op));
  for (let i = 0; i < 13; i++) {
    const point = { x: (i % 8) / 8, y: Math.floor(i / 8) / 2, pressure: 1 };
    assert.ok(engine.setTool({ tool: "pen", layerId: id, color: i % 2 ? "#ff0000ff" : "#0000ffff", sizePx: 2 }).ok);
    for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point }).ok);
  }
  assert.ok(engine.undo().ok);
  assert.ok(engine.undo().ok);
  assert.ok(engine.redo().ok);
  assert.ok(engine.undo().ok);
  assert.ok(engine.applyOperation(DrawingOperation.parse({ formatVersion: 1, drawingId: initial.drawingId,
    opId: crypto.randomUUID(), baseRevision: engine.getDocumentMeta().revision, kind: "layerOpacity", payload: { layerId: id, opacity: .5 } })).ok);
  assert.ok(engine.undo().ok);
  assert.ok(engine.redo().ok);
  const replay = createPenDocument(initial);
  for (const op of operations) assert.ok(replay.applyOperation(op).ok);
  assert.deepEqual(engine.getDocumentMeta(), replay.getDocumentMeta());
  for (let y = 0; y < 12; y++) for (let x = 0; x < 16; x++) {
    const point = { x: x / 15, y: y / 11 };
    assert.equal(engine.sampleColor(point), replay.sampleColor(point));
  }
});
