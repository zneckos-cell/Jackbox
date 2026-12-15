import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";

test("pixelate preview, order, blend and journal preserve raster data", async () => {
  const bottom = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: "0.8.0",
    width: 2, height: 1, background: "#ffffffff", revision: 0, committedFilters: [],
    orderedLayers: [{ id: bottom, name: "Bottom", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  function apply(kind: string, payload: unknown) {
    const result = engine.applyOperation(DrawingOperation.parse({
      formatVersion: 1, drawingId: initial.drawingId, opId: crypto.randomUUID(),
      baseRevision: engine.getDocumentMeta().revision, kind, payload,
    }));
    assert.ok(result.ok);
  }
  const left = { x: 0, y: 0, pressure: 1 };
  const right = { x: 1, y: 0, pressure: 1 };
  function dot(layerId: LayerId, color: string, point: typeof left) {
    assert.ok(engine.setTool({ tool: "pen", layerId, color, sizePx: 1 }).ok);
    for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point }).ok);
  }
  dot(bottom, "#ff0000ff", left);
  dot(bottom, "#0000ffff", right);
  assert.ok(engine.previewFilter({ target: bottom, preset: "pixelate", intensity: 1 }).ok);
  assert.equal(engine.sampleColor(left), "#800080ff");
  assert.equal(engine.sampleColor(right), "#800080ff");
  engine.cancelFilterPreview();
  assert.equal(engine.sampleColor(left), "#ff0000ff");
  apply("filterApply", { target: bottom, preset: "pixelate", intensity: 1 });
  apply("filterApply", { target: bottom, preset: "vivid", intensity: 1 });
  const after = engine.sampleColor(left);
  assert.equal(after, "#cb00cbff");
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(left), "#800080ff");
  assert.ok(engine.redo().ok);
  assert.equal(engine.sampleColor(left), after);
  apply("layerCreate", { id: top, name: "Top" });
  dot(top, "#00ff00ff", left);
  apply("layerBlend", { layerId: top, blendMode: "multiply" });
  assert.equal(engine.sampleColor(left), "#000000ff");
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.equal(restored.engine.sampleColor(left), "#000000ff");
  assert.equal(restored.engine.sampleColor(right), after);
  apply("filterRemove", { index: 0 });
  assert.equal(engine.sampleColor(right), "#0000ffff");
  apply("filterApply", { target: bottom, preset: "pixelate", intensity: 1 });
  assert.equal(engine.sampleColor(right), "#800080ff");
  dot(bottom, "#00ff00ff", left);
  assert.equal(engine.sampleColor(right), "#008080ff");
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(right), "#800080ff");
});

test("older documents reject pixelate", () => {
  const id = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: "0.7.0", revision: 0,
    width: 1, height: 1, background: "#ffffffff", committedFilters: [],
    orderedLayers: [{ id, name: "Layer", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
  });
  assert.deepEqual(createPenDocument(initial).previewFilter({ target: id, preset: "pixelate", intensity: 1 }),
    { ok: false, code: "invalidOperation" });
});
