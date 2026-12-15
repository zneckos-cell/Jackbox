import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, type DrawingOperation } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";

for (const tool of ["line", "rectangle", "ellipse"] as const) {
  test(`D08 ${tool} draft captures preview without committing`, () => {
    const doc = DrawingDocument.parse({
      drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: "0.1.0", revision: 0,
      width: 32, height: 16, background: "#ffffffff", committedFilters: [],
      orderedLayers: [{ id: crypto.randomUUID(), name: "Layer", locked: false, visible: true, opacity: 1, blendMode: "normal" }],
    });
    const engine = createPenDocument(doc);
    const layer = doc.orderedLayers[0];
    assert.ok(layer);
    const ops: DrawingOperation[] = [];
    engine.onCommittedOperation((op) => ops.push(op));
    assert.ok(engine.setTool({ layerId: layer.id, tool, sizePx: 2, color: "#b03040ff", filled: false }).ok);
    assert.ok(engine.input({ kind: "down", pointerId: 1, point: { x: 0.1, y: 0.2, pressure: 1 } }).ok);
    assert.ok(engine.input({ kind: "move", pointerId: 1, point: { x: 0.7, y: 0.8, pressure: 1 }, shiftKey: true }).ok);
    const draft = engine.getLocalInputDraft();
    assert.equal(draft?.length, 1);
    const shape = draft?.[0];
    assert.ok(shape?.kind === "shape");
    assert.equal(shape.payload.shape, tool);
    assert.equal(shape.baseRevision, 0);
    assert.equal(engine.getLocalStrokeDraft(), null);
    assert.equal(ops.length, 0);
    const end = structuredClone(shape.payload.end);
    assert.ok(engine.input({ kind: "move", pointerId: 1, point: { x: 0.9, y: 0.9, pressure: 1 } }).ok);
    assert.deepEqual(shape.payload.end, end);
    assert.ok(engine.input({ kind: "cancel", pointerId: 1, point: { x: 0.9, y: 0.9, pressure: 1 } }).ok);
    assert.equal(engine.getLocalInputDraft(), null);
    assert.equal(ops.length, 0);
  });
}
