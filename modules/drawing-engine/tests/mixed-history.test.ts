import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAWING_ENGINE_VERSION, DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";

test("D03 mixed history survives 100 undo redo and journal replay", async () => {
  let sequence = 0;
  const nextId = () => `00000000-0000-4000-8000-${(++sequence).toString(16).padStart(12, "0")}`;
  const bottom = LayerId.parse(nextId());
  const initial = DrawingDocument.parse({
    drawingId: nextId(), formatVersion: 1, engineVersion: DRAWING_ENGINE_VERSION,
    width: 32, height: 16, background: "#ffffffff", revision: 0, committedFilters: [],
    orderedLayers: [{ id: bottom, name: "Bottom", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  const operations: DrawingOperation[] = [];
  engine.onCommittedOperation((operation) => operations.push(operation));
  function apply(kind: string, payload: unknown) {
    const operation = DrawingOperation.parse({
      drawingId: initial.drawingId, formatVersion: 1, opId: nextId(),
      baseRevision: engine.getDocumentMeta().revision, kind, payload,
    });
    assert.ok(engine.applyOperation(operation).ok, kind);
  }
  function pixels(document: ReturnType<typeof createPenDocument>) {
    const data = new Uint8ClampedArray(initial.width * initial.height * 4);
    document.render({
      createImageData: () => ({ data }),
      putImageData(image: ImageData) { data.set(image.data); },
    } as unknown as CanvasRenderingContext2D);
    return data;
  }
  function metadata(document: ReturnType<typeof createPenDocument>) {
    const { revision: _revision, ...rest } = document.getDocumentMeta();
    return rest;
  }
  const blank = pixels(engine);
  const initialMeta = metadata(engine);
  for (let i = 0; i < 10; i++) {
    const layerId = LayerId.parse(nextId());
    apply("layerCreate", { id: layerId, name: `Layer ${i}` });
    apply("fill", { layerId, at: { x: 0.5, y: 0.5, pressure: 1 }, color: "#b03040ff", tolerance: 0 });
    apply("text", { layerId, at: { x: 0.1, y: 0.1, pressure: 1 }, text: "Hej Å", sizePx: 5, color: "#000000ff", font: "default" });
    apply("filterApply", { target: layerId, preset: "invert", intensity: 1 });
    apply("layerOpacity", { layerId, opacity: 0.5 });
    apply("filterRemove", { index: 0 });
    apply("layerRename", { layerId, name: `Renamed ${i}` });
    apply("clear", { target: layerId });
    apply("layerRemove", { layerId });
    apply("fill", { layerId: bottom, at: { x: 0.5, y: 0.5, pressure: 1 }, color: i % 2 ? "#123456ff" : "#abcdefFF", tolerance: 0 });
  }
  assert.equal(operations.length, 100);
  const painted = pixels(engine);
  const paintedMeta = metadata(engine);
  assert.notDeepEqual(painted, blank);
  for (let i = 0; i < 100; i++) assert.ok(engine.undo().ok);
  assert.deepEqual(pixels(engine), blank);
  assert.deepEqual(metadata(engine), initialMeta);
  for (let i = 0; i < 100; i++) assert.ok(engine.redo().ok);
  assert.deepEqual(pixels(engine), painted);
  assert.deepEqual(metadata(engine), paintedMeta);
  const restored = await restorePenJournal(await encodePenJournal(initial, operations), initial.drawingId);
  assert.deepEqual(pixels(restored.engine), painted);
  assert.deepEqual(metadata(restored.engine), paintedMeta);
  assert.ok(engine.undo().ok);
  apply("clear", { target: bottom });
  assert.equal(engine.redo().ok, false);
  const branch = await restorePenJournal(await encodePenJournal(initial, operations), initial.drawingId);
  assert.deepEqual(pixels(branch.engine), pixels(engine));
  assert.deepEqual(metadata(branch.engine), metadata(engine));
});
