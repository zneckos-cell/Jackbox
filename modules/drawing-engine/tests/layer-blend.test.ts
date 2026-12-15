import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";

const point = { x: 0, y: 0, pressure: 1 };
function fixture(engineVersion = "0.6.0", background = "#ffffffff", size = 1) {
  const bottom = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion, revision: 0,
    width: size, height: size, background, committedFilters: [],
    orderedLayers: [{ id: bottom, name: "Bottom", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  function apply(kind: string, payload: unknown) {
    return engine.applyOperation(DrawingOperation.parse({
      formatVersion: 1, drawingId: initial.drawingId, opId: crypto.randomUUID(),
      baseRevision: engine.getDocumentMeta().revision, kind, payload,
    }));
  }
  function dot(layerId: LayerId, color: string, at = point) {
    assert.ok(engine.setTool({ tool: "pen", layerId, color, sizePx: 1 }).ok);
    for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point: at }).ok);
  }
  return { engine, initial, ops, bottom, top, apply, dot };
}

test("layer blend modes compose filtered pixels and survive history and journal", async () => {
  const { engine, initial, ops, bottom, top, apply, dot } = fixture("0.7.0");
  dot(bottom, "#4080c0ff");
  assert.ok(apply("layerCreate", { id: top, name: "Top" }).ok);
  dot(top, "#804020ff");
  for (const [mode, expected] of [
    ["multiply", "#202018ff"], ["screen", "#a0a0c8ff"], ["overlay", "#404191ff"], ["normal", "#804020ff"],
  ] as const) {
    assert.ok(apply("layerBlend", { layerId: top, blendMode: mode }).ok);
    assert.equal(engine.sampleColor(point), expected);
  }
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(point), "#404191ff");
  assert.ok(engine.redo().ok);
  assert.equal(engine.sampleColor(point), "#804020ff");
  assert.ok(apply("layerLock", { layerId: top, locked: true }).ok);
  assert.deepEqual(apply("layerBlend", { layerId: top, blendMode: "screen" }), { ok: false, code: "locked" });
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.equal(restored.engine.sampleColor(point), "#804020ff");
  assert.ok(restored.engine.undo().ok);
  assert.ok(restored.engine.undo().ok);
  assert.equal(restored.engine.sampleColor(point), "#404191ff");
});

test("blended layers update dirty regions and preserve untouched pixels", () => {
  const { engine, top, apply, dot } = fixture("0.6.0", "#ffffffff", 8);
  const end = { x: 1, y: 1, pressure: 1 };
  assert.ok(apply("layerCreate", { id: top, name: "Top" }).ok);
  assert.ok(apply("layerBlend", { layerId: top, blendMode: "multiply" }).ok);
  dot(top, "#804020ff");
  assert.equal(engine.sampleColor(point), "#804020ff");
  assert.equal(engine.sampleColor(end), "#ffffffff");
  dot(top, "#208040ff", end);
  assert.equal(engine.sampleColor(end), "#208040ff");
  assert.equal(engine.sampleColor(point), "#804020ff");
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(end), "#ffffffff");
  assert.equal(engine.sampleColor(point), "#804020ff");
  assert.ok(engine.redo().ok);
  assert.equal(engine.sampleColor(end), "#208040ff");
});

test("layer blend respects source and backdrop alpha and opacity", () => {
  const { engine, bottom, top, apply, dot } = fixture("0.6.0", "#00000000");
  dot(bottom, "#4080c080");
  assert.ok(apply("layerCreate", { id: top, name: "Top" }).ok);
  dot(top, "#80402080");
  assert.ok(apply("layerOpacity", { layerId: top, opacity: 0.5 }).ok);
  assert.ok(apply("layerBlend", { layerId: top, blendMode: "multiply" }).ok);
  assert.equal(engine.sampleColor(point), "#46607ea0");
});

test("older documents reject layer blend", () => {
  const { apply, bottom } = fixture("0.5.0");
  assert.deepEqual(apply("layerBlend", { layerId: bottom, blendMode: "multiply" }), { ok: false, code: "invalidOperation" });
});


test("layer blend preserves filter preview and removal through history", () => {
  const { engine, bottom, top, apply, dot } = fixture();
  dot(bottom, "#4080c0ff");
  assert.ok(apply("layerCreate", { id: top, name: "Top" }).ok);
  dot(top, "#804020ff");
  assert.ok(apply("layerBlend", { layerId: top, blendMode: "multiply" }).ok);
  const original = engine.sampleColor(point);
  assert.ok(engine.previewFilter({ target: top, preset: "invert", intensity: 1 }).ok);
  const preview = engine.sampleColor(point);
  assert.notEqual(preview, original);
  assert.ok(engine.commitFilter().ok);
  assert.equal(engine.sampleColor(point), preview);
  assert.ok(apply("filterRemove", { index: 0 }).ok);
  assert.equal(engine.sampleColor(point), original);
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(point), preview);
});
