import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";

test("picker samples the composite by default and the filtered active layer independently", () => {
  const bottom = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: "0.10.0",
    width: 3, height: 3, background: "#ffffffff", revision: 0, committedFilters: [],
    orderedLayers: [{ id: bottom, name: "Bottom", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  const operations: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => operations.push(op));
  function apply(kind: string, payload: unknown) {
    assert.ok(engine.applyOperation(DrawingOperation.parse({
      formatVersion: 1, drawingId: initial.drawingId, opId: crypto.randomUUID(),
      baseRevision: engine.getDocumentMeta().revision, kind, payload,
    })).ok);
  }
  const point = { x: 0, y: 0, pressure: 1 };
  function draw(layerId: LayerId, color: string) {
    assert.ok(engine.setTool({ tool: "pen", layerId, color, sizePx: 1 }).ok);
    for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point }).ok);
  }
  draw(bottom, "#ff0000ff");
  apply("layerCreate", { id: top, name: "Top" });
  assert.equal(engine.sampleColor(point, "activeLayer"), "#00000000");
  draw(top, "#0000ff80");
  apply("layerOpacity", { layerId: top, opacity: 0.5 });
  const revision = engine.getDocumentMeta().revision;
  const count = operations.length;
  assert.equal(engine.sampleColor(point), engine.sampleColor(point, "composite"));
  assert.notEqual(engine.sampleColor(point), engine.sampleColor(point, "activeLayer"));
  assert.equal(engine.sampleColor(point, "activeLayer"), "#0000ff80");
  assert.ok(engine.previewFilter({ target: top, preset: "invert", intensity: 1 }).ok);
  assert.equal(engine.sampleColor(point, "activeLayer"), "#ffff0080");
  assert.equal(engine.sampleColor({ x: 1, y: 1 }, "activeLayer"), "#00000000");
  engine.cancelFilterPreview();
  assert.equal(engine.sampleColor(point, "activeLayer"), "#0000ff80");
  assert.equal(engine.getDocumentMeta().revision, revision);
  assert.equal(operations.length, count);
  assert.throws(() => engine.sampleColor({ x: NaN, y: 0 }, "activeLayer"), RangeError);
  apply("filterApply", { target: top, preset: "invert", intensity: 1 });
  assert.equal(engine.sampleColor(point, "activeLayer"), "#ffff0080");
  apply("layerVisibility", { layerId: top, visible: false });
  assert.ok(engine.selectLayer(top).ok);
  assert.equal(engine.sampleColor(point), "#ff0000ff");
  assert.equal(engine.sampleColor(point, "activeLayer"), "#ffff0080");
  assert.ok(engine.selectLayer(bottom).ok);
  assert.equal(engine.sampleColor(point, "activeLayer"), "#ff0000ff");
  assert.ok(engine.undo().ok);
  assert.ok(engine.undo().ok);
  assert.ok(engine.selectLayer(top).ok);
  assert.equal(engine.sampleColor(point, "activeLayer"), "#0000ff80");
});
