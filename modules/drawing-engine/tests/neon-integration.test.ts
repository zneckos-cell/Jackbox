import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAWING_ENGINE_VERSION, DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";

test("neon preserves spatial order, preview, history and journal with blended layers", async () => {
  const bottom = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: DRAWING_ENGINE_VERSION,
    width: 2, height: 1, background: "#ffffffff", revision: 0, committedFilters: [],
    orderedLayers: [{ id: bottom, name: "Bottom", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  function apply(kind: string, payload: unknown) {
    assert.ok(engine.applyOperation(DrawingOperation.parse({
      formatVersion: 1, drawingId: initial.drawingId, opId: crypto.randomUUID(),
      baseRevision: engine.getDocumentMeta().revision, kind, payload,
    })).ok);
  }
  const left = { x: 0, y: 0, pressure: 1 };
  const right = { x: 1, y: 0, pressure: 1 };
  for (const [point, color] of [[left, "#ff0000ff"], [right, "#0000ffff"]] as const) {
    assert.ok(engine.setTool({ tool: "pen", layerId: bottom, color, sizePx: 1 }).ok);
    for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point }).ok);
  }
  assert.ok(engine.previewFilter({ target: bottom, preset: "neon", intensity: 1 }).ok);
  assert.equal(engine.sampleColor(left), "#40ccffff");
  engine.cancelFilterPreview();
  assert.equal(engine.sampleColor(left), "#ff0000ff");
  apply("filterApply", { target: bottom, preset: "neon", intensity: 1 });
  apply("filterApply", { target: bottom, preset: "pixelate", intensity: 1 });
  assert.equal(engine.sampleColor(right), "#40ccffff");
  assert.ok(engine.undo().ok);
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(right), "#0000ffff");
  assert.ok(engine.redo().ok);
  assert.ok(engine.redo().ok);
  apply("layerCreate", { id: top, name: "Top" });
  apply("layerBlend", { layerId: top, blendMode: "multiply" });
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.equal(restored.engine.sampleColor(right), engine.sampleColor(right));
  apply("filterRemove", { index: 0 });
  assert.equal(engine.sampleColor(right), "#800080ff");
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(right), "#40ccffff");
});

test("older documents reject neon and retain blur support", () => {
  const id = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: "0.9.0",
    width: 1, height: 1, background: "#ffffffff", revision: 0, committedFilters: [],
    orderedLayers: [{ id, name: "Layer", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  assert.deepEqual(engine.previewFilter({ target: id, preset: "neon", intensity: 1 }),
    { ok: false, code: "invalidOperation" });
  assert.ok(engine.previewFilter({ target: id, preset: "blur", intensity: 1 }).ok);
  const neonEngine = createPenDocument({ ...initial, engineVersion: "0.10.0" });
  assert.ok(neonEngine.previewFilter({ target: id, preset: "neon", intensity: 1 }).ok);
});
