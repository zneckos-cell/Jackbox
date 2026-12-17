import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAWING_ENGINE_VERSION, DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { transformSelection } from "../src/selection-transform.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";

const p = (x: number, y: number) => ({ x, y });
const zero = p(0, 0);
const bytes = (values: number[]) => Uint8ClampedArray.from(values.flatMap(v => [v, 0, 0, 255]));
const reds = (input: Uint8ClampedArray) => Array.from({ length: input.length / 4 }, (_, i) => input[i * 4]);

test("selection preview moves visible pixels without changing history or the layer", () => {
  const id = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({ drawingId: crypto.randomUUID(), formatVersion: 1,
    engineVersion: DRAWING_ENGINE_VERSION, revision: 0, width: 5, height: 5, background: "#ffffffff",
    committedFilters: [], orderedLayers: [{ id, name: "Base", visible: true, locked: false, opacity: 1, blendMode: "normal" }] });
  const engine = createPenDocument(initial);
  const start = { x: 0, y: 0, pressure: 1 };
  assert.ok(engine.setTool({ tool: "pen", layerId: id, color: "#ff0000ff", sizePx: 1 }).ok);
  for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point: start }).ok);
  const revision = engine.getDocumentMeta().revision;
  assert.ok(engine.previewSelection({ layerId: id, from: start, to: start, degrees: 0, translation: p(1, 0) }).ok);
  assert.equal(engine.sampleColor(p(1, 0)), "#ff0000ff");
  assert.equal(engine.sampleColor(p(1, 0), "activeLayer"), "#00000000");
  assert.equal(engine.getDocumentMeta().revision, revision);
  engine.cancelSelectionPreview();
  assert.equal(engine.sampleColor(p(1, 0)), "#ffffffff");
  assert.equal(engine.sampleColor(start), "#ff0000ff");
});

test("selection rotates even by odd rectangles without dropping pixels", () => {
  const input = bytes([0, 1, 2, 0, 0, 3, 4, 0, 0, 5, 6, 0, 0, 0, 0, 0]);
  const result = transformSelection(input, 4, 4, p(1 / 3, 0), p(2 / 3, 2 / 3), 90, zero, "copy");
  assert.deepEqual(reds(result), [0, 0, 0, 0, 5, 3, 1, 0, 6, 4, 2, 0, 0, 0, 0, 0]);
  assert.deepEqual(reds(input), [0, 1, 2, 0, 0, 3, 4, 0, 0, 5, 6, 0, 0, 0, 0, 0]);
});

test("overlapping move clears source then composites alpha over destination", () => {
  const input = Uint8ClampedArray.of(255, 0, 0, 128, 0, 255, 0, 128, 0, 0, 255, 255);
  const moved = transformSelection(input, 3, 1, p(0, 0), p(0.5, 0), 0, p(0.5, 0), "move");
  assert.deepEqual([...moved], [0, 0, 0, 0, 255, 0, 0, 128, 0, 128, 127, 255]);
  const deleted = transformSelection(input, 3, 1, p(0.5, 0), p(0.5, 0), 90, p(1, 0), "delete");
  assert.deepEqual([...deleted], [255, 0, 0, 128, 0, 0, 0, 0, 0, 0, 255, 255]);
  assert.throws(() => transformSelection(input, 3, 1, p(-1, 0), zero, 0, zero, "move"), RangeError);
});

test("selection operations validate layers and survive undo redo and journal replay", async () => {
  const id = LayerId.parse(crypto.randomUUID());
  const copy = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: DRAWING_ENGINE_VERSION,
    revision: 0, width: 3, height: 3, background: "#ffffffff", committedFilters: [],
    orderedLayers: [{ id, name: "Base", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation(op => ops.push(op));
  function operation(kind: string, payload: unknown) {
    return DrawingOperation.parse({ formatVersion: 1, drawingId: initial.drawingId,
      opId: crypto.randomUUID(), baseRevision: engine.getDocumentMeta().revision, kind, payload });
  }
  const start = { x: 0, y: 0, pressure: 1 }, end = { x: 1, y: 0, pressure: 1 };
  assert.ok(engine.setTool({ tool: "pen", layerId: id, color: "#ff0000ff", sizePx: 1 }).ok);
  for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point: start }).ok);
  assert.ok(engine.applyOperation(operation("layerOpacity", { layerId: id, opacity: 0.5 })).ok);
  const payload = { layerId: id, from: start, to: start, degrees: 0, translation: p(1, 0), mode: "copy", newLayerId: copy, name: "Copy" };
  assert.ok(engine.applyOperation(operation("selectionTransform", payload)).ok);
  assert.equal(engine.getDocumentMeta().orderedLayers[1]?.opacity, 0.5);
  assert.equal(engine.sampleColor(end, "activeLayer"), "#ff0000ff");
  assert.ok(engine.undo().ok);
  assert.equal(engine.getDocumentMeta().orderedLayers.length, 1);
  assert.ok(engine.redo().ok);
  assert.ok(engine.selectLayer(copy).ok);
  assert.equal(engine.sampleColor(end, "activeLayer"), "#ff0000ff");
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.equal(restored.engine.getDocumentMeta().orderedLayers.length, 2);
  assert.ok(restored.engine.selectLayer(copy).ok);
  assert.equal(restored.engine.sampleColor(end, "activeLayer"), "#ff0000ff");
  assert.ok(engine.applyOperation(operation("layerLock", { layerId: id, locked: true })).ok);
  assert.deepEqual(engine.applyOperation(operation("selectionTransform", { ...payload, newLayerId: LayerId.parse(crypto.randomUUID()) })), { ok: false, code: "locked" });
  const old = createPenDocument({ ...initial, engineVersion: "0.15.0" });
  assert.deepEqual(old.applyOperation({ ...operation("selectionTransform", payload), baseRevision: 0 }), { ok: false, code: "invalidOperation" });
});
