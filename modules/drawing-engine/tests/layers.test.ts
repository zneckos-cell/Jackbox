import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, DrawingOperation, LayerId, type DrawingOperation as DrawingOperationType } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";

const bottom = LayerId.parse(crypto.randomUUID());
const top = LayerId.parse(crypto.randomUUID());
const initial = DrawingDocument.parse({
  drawingId: crypto.randomUUID(),
  formatVersion: 1,
  engineVersion: "0.1.0",
  revision: 0,
  width: 3,
  height: 3,
  background: "#ffffffff",
  committedFilters: [],
  orderedLayers: [
    { id: bottom, name: "Bottom", locked: false, visible: true, opacity: 1, blendMode: "normal" },
  ],
});

function fixture() {
  const engine = createPenDocument(initial);
  const operations: DrawingOperationType[] = [];
  engine.onCommittedOperation((operation) => operations.push(operation));
  const drawDot = (layerId: LayerId, color: string) => {
    assert.ok(engine.setTool({ tool: "pen", layerId, sizePx: 1, color }).ok);
    assert.ok(engine.input({ kind: "down", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok);
    assert.ok(engine.input({ kind: "up", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok);
  };
  const apply = (kind: "layerCreate" | "layerVisibility", payload: Record<string, unknown>) => {
    const operation = DrawingOperation.parse({
      formatVersion: 1,
      drawingId: initial.drawingId,
      opId: crypto.randomUUID(),
      baseRevision: engine.getDocumentMeta().revision,
      kind,
      payload,
    });
    assert.ok(engine.applyOperation(operation).ok);
    return operation;
  };
  return { engine, operations, drawDot, apply };
}

test("layer pixels composite in document order and visibility is undoable", () => {
  const { engine, operations, drawDot, apply } = fixture();
  drawDot(bottom, "#ff0000ff");
  apply("layerCreate", { id: top, name: "Top" });
  assert.equal(engine.getActiveLayer(), top);
  assert.ok(engine.selectLayer(bottom).ok);
  assert.ok(engine.setTool({ tool: "pen", layerId: bottom, sizePx: 1, color: "#0000ffff" }).ok);
  assert.ok(engine.selectLayer(top).ok);
  // Selecting a layer preserves the current tool and retargets it to the selected layer.
  assert.ok(engine.input({ kind: "down", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok);
  assert.ok(engine.input({ kind: "up", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#0000ffff");

  apply("layerVisibility", { layerId: top, visible: false });
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#ff0000ff");
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#0000ffff");
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#ff0000ff");
  assert.ok(engine.redo().ok);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#0000ffff");
  assert.equal(operations.map((operation) => operation.kind).join(","), "stroke,layerCreate,stroke,layerVisibility,undo,undo,redo");
});

test("hidden layers reveal the document background and visibility works at the 20-layer limit", () => {
  const { engine, apply } = fixture();
  apply("layerCreate", { id: top, name: "Top" });
  apply("layerVisibility", { layerId: bottom, visible: false });
  apply("layerVisibility", { layerId: top, visible: false });
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#ffffffff");

  const ids = Array.from({ length: 18 }, () => LayerId.parse(crypto.randomUUID()));
  for (const [index, id] of ids.entries()) apply("layerCreate", { id, name: `Layer ${index + 3}` });
  assert.equal(engine.getDocumentMeta().orderedLayers.length, 20);
  assert.ok(apply("layerVisibility", { layerId: ids[17], visible: false }));
});

test("undoing layer creation restores an editable active tool target", () => {
  const { engine, apply } = fixture();
  apply("layerCreate", { id: top, name: "Top" });
  assert.equal(engine.getActiveLayer(), top);
  assert.ok(engine.undo().ok);
  assert.equal(engine.getActiveLayer(), bottom);
  assert.ok(engine.input({ kind: "down", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok);
  assert.ok(engine.input({ kind: "up", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#000000ff");
});

test("shape preview on a fresh lazy layer is included in visible sampling", () => {
  const { engine, apply } = fixture();
  apply("layerCreate", { id: top, name: "Top" });
  assert.ok(engine.setTool({ tool: "rectangle", layerId: top, sizePx: 1, color: "#001122ff", filled: true }).ok);
  assert.ok(engine.input({ kind: "down", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok);
  assert.ok(engine.input({ kind: "move", pointerId: 1, point: { x: 1, y: 1, pressure: 1 } }).ok);
  assert.equal(engine.sampleColor({ x: 0.5, y: 0.5 }), "#001122ff");
});

test("semi-transparent upper-layer pixels blend over lower-layer pixels", () => {
  const { engine, apply, drawDot } = fixture();
  drawDot(bottom, "#ff0000ff");
  apply("layerCreate", { id: top, name: "Top" });
  assert.ok(engine.setTool({ tool: "pen", layerId: top, sizePx: 1, color: "#0000ff80" }).ok);
  assert.ok(engine.input({ kind: "down", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok);
  assert.ok(engine.input({ kind: "up", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#7f0080ff");
});

test("selecting a hidden layer is allowed and stays invisible until shown", () => {
  const { engine, apply } = fixture();
  apply("layerCreate", { id: top, name: "Top" });
  apply("layerVisibility", { layerId: top, visible: false });
  assert.ok(engine.selectLayer(top).ok);
  assert.ok(engine.setTool({ tool: "pen", layerId: top, sizePx: 1, color: "#0000ffff" }).ok);
  assert.ok(engine.input({ kind: "down", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok);
  assert.ok(engine.input({ kind: "up", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#ffffffff");
  apply("layerVisibility", { layerId: top, visible: true });
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#0000ffff");
});

test("layer creation, visibility, undo and replay survive the v1 journal", async () => {
  const { engine, operations, drawDot, apply } = fixture();
  drawDot(bottom, "#ff0000ff");
  apply("layerCreate", { id: top, name: "Top" });
  drawDot(top, "#0000ffff");
  apply("layerVisibility", { layerId: top, visible: false });
  const journal = await encodePenJournal(initial, operations);
  const restored = await restorePenJournal(journal, initial.drawingId);
  assert.equal(restored.initial.formatVersion, 1);
  assert.equal(restored.engine.getDocumentMeta().orderedLayers.length, 2);
  assert.equal(restored.engine.sampleColor({ x: 0, y: 0 }), "#ff0000ff");
  assert.ok(restored.engine.undo().ok);
  assert.equal(restored.engine.sampleColor({ x: 0, y: 0 }), "#0000ffff");

  const reader = createPenDocument(initial);
  for (const operation of operations)
    assert.ok(reader.replay({ operation, resultingRevision: operation.baseRevision + 1 }).ok);
  assert.equal(reader.sampleColor({ x: 0, y: 0 }), "#ff0000ff");
  assert.equal(engine.getDocumentMeta().revision, operations.length);
});

test("composite clear remains unavailable when a document has multiple layers", () => {
  const { engine, apply } = fixture();
  apply("layerCreate", { id: top, name: "Top" });
  const clear = DrawingOperation.parse({
    formatVersion: 1,
    drawingId: initial.drawingId,
    opId: crypto.randomUUID(),
    baseRevision: engine.getDocumentMeta().revision,
    kind: "clear",
    payload: { target: "composite" },
  });
  assert.equal(engine.applyOperation(clear).ok, false);
});

test("render reuses its pixel ImageData for the same context without changing pixels", () => {
  const { engine } = fixture();
  let allocations = 0;
  let blits = 0;
  let firstImage: ImageData | undefined;
  let firstPixel: number[] = [];
  const target = {
    createImageData(width: number, height: number) {
      allocations++;
      return { data: new Uint8ClampedArray(width * height * 4) } as ImageData;
    },
    putImageData(image: ImageData) {
      if (!firstImage) firstImage = image;
      assert.equal(image, firstImage);
      firstPixel = Array.from(image.data.slice(0, 4));
      blits++;
    },
  } as unknown as CanvasRenderingContext2D;
  engine.render(target);
  engine.render(target);
  assert.deepEqual([allocations, blits, firstPixel], [1, 2, [255, 255, 255, 255]]);

  let otherImage: ImageData | undefined;
  const otherTarget = {
    createImageData(width: number, height: number) {
      return { data: new Uint8ClampedArray(width * height * 4) } as ImageData;
    },
    putImageData(image: ImageData) {
      otherImage = image;
    },
  } as unknown as CanvasRenderingContext2D;
  engine.render(otherTarget);
  assert.notEqual(otherImage, firstImage);
});
