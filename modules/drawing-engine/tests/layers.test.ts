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
  const apply = (
    kind: "layerCreate" | "layerDuplicate" | "layerRemove" | "layerVisibility" | "layerLock" | "layerOpacity" | "layerReorder" | "layerRename",
    payload: Record<string, unknown>,
  ) => {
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
  const attempt = (
    kind: "layerCreate" | "layerDuplicate" | "layerRemove" | "layerVisibility" | "layerLock" | "layerOpacity" | "layerReorder" | "layerRename",
    payload: Record<string, unknown>,
  ) => engine.applyOperation(DrawingOperation.parse({
    formatVersion: 1,
    drawingId: initial.drawingId,
    opId: crypto.randomUUID(),
    baseRevision: engine.getDocumentMeta().revision,
    kind,
    payload,
  }));
  return { engine, operations, drawDot, apply, attempt };
}

test("duplicate and remove preserve filtered pixels, undo, redo and journal replay", async () => {
  const { engine, operations, drawDot, apply } = fixture();
  apply("layerCreate", { id: top, name: "Top" });
  drawDot(top, "#ff0000ff");
  assert.ok(engine.previewFilter({ target: top, preset: "invert", intensity: 1 }).ok);
  assert.ok(engine.commitFilter().ok);
  const copy = LayerId.parse(crypto.randomUUID());
  apply("layerDuplicate", { layerId: top, newLayerId: copy });
  assert.equal(engine.getActiveLayer(), copy);
  apply("layerVisibility", { layerId: top, visible: false });
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#00ffffff");
  apply("layerRemove", { layerId: copy });
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#ffffffff");
  assert.equal(engine.getDocumentMeta().committedFilters.length, 1);
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#00ffffff");
  assert.equal(engine.getDocumentMeta().committedFilters.length, 2);
  assert.ok(engine.redo().ok);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#ffffffff");
  const restored = await restorePenJournal(await encodePenJournal(initial, operations), initial.drawingId);
  assert.equal(restored.engine.sampleColor({ x: 0, y: 0 }), "#ffffffff");
  assert.ok(restored.engine.undo().ok);
  assert.equal(restored.engine.sampleColor({ x: 0, y: 0 }), "#00ffffff");
});

test("layer removal and duplication reject locked, missing and boundary layers", () => {
  const { engine, apply, attempt } = fixture();
  const copy = LayerId.parse(crypto.randomUUID());
  assert.equal(attempt("layerRemove", { layerId: bottom }).ok, false);
  assert.equal(attempt("layerDuplicate", { layerId: top, newLayerId: copy }).ok, false);
  assert.equal(attempt("layerDuplicate", { layerId: bottom, newLayerId: bottom }).ok, false);
  apply("layerCreate", { id: top, name: "Top" });
  apply("layerLock", { layerId: top, locked: true });
  assert.deepEqual(attempt("layerRemove", { layerId: top }), { ok: false, code: "locked" });
  assert.deepEqual(attempt("layerDuplicate", { layerId: top, newLayerId: copy }), { ok: false, code: "locked" });
  assert.equal(engine.getDocumentMeta().orderedLayers.length, 2);
});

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

test("hidden layers reveal the document background and visibility works at the 10-layer limit", () => {
  const { engine, apply, attempt } = fixture();
  apply("layerCreate", { id: top, name: "Top" });
  apply("layerVisibility", { layerId: bottom, visible: false });
  apply("layerVisibility", { layerId: top, visible: false });
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#ffffffff");

  const ids = Array.from({ length: 8 }, () => LayerId.parse(crypto.randomUUID()));
  for (const [index, id] of ids.entries()) apply("layerCreate", { id, name: `Layer ${index + 3}` });
  assert.equal(engine.getDocumentMeta().orderedLayers.length, 10);
  assert.ok(apply("layerVisibility", { layerId: ids[7], visible: false }));
  assert.equal(attempt("layerCreate", { id: LayerId.parse(crypto.randomUUID()), name: "Extra" }).ok, false);
  assert.equal(attempt("layerDuplicate", { layerId: bottom, newLayerId: LayerId.parse(crypto.randomUUID()) }).ok, false);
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

test("hiding the active layer retargets the current tool before the next drag", () => {
  const { engine, apply, drawDot } = fixture();
  drawDot(bottom, "#ff0000ff");
  apply("layerCreate", { id: top, name: "Top" });
  drawDot(top, "#0000ffff");
  assert.ok(engine.setTool({ tool: "pen", layerId: top, sizePx: 1, color: "#00ff00ff" }).ok);

  apply("layerVisibility", { layerId: top, visible: false });
  assert.equal(engine.getActiveLayer(), bottom);
  assert.ok(engine.input({ kind: "down", pointerId: 4, point: { x: 0, y: 0, pressure: 1 } }).ok);
  assert.ok(engine.input({ kind: "up", pointerId: 4, point: { x: 0, y: 0, pressure: 1 } }).ok);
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

test("layer opacity and order change pixels and are undoable and redoable", () => {
  const { engine, apply, drawDot } = fixture();
  drawDot(bottom, "#ff0000ff");
  apply("layerCreate", { id: top, name: "Top" });
  drawDot(top, "#0000ffff");

  apply("layerOpacity", { layerId: top, opacity: 0.5 });
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#800080ff");
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#0000ffff");
  assert.ok(engine.redo().ok);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#800080ff");

  apply("layerReorder", { layerId: bottom, index: 1 });
  assert.deepEqual(engine.getDocumentMeta().orderedLayers.map((layer) => layer.id), [top, bottom]);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#ff0000ff");
  assert.ok(engine.undo().ok);
  assert.deepEqual(engine.getDocumentMeta().orderedLayers.map((layer) => layer.id), [bottom, top]);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#800080ff");
  assert.ok(engine.redo().ok);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#ff0000ff");
});

test("layer lock blocks drawing and metadata edits, unlock is allowed, and lock retargets active tool", () => {
  const { engine, apply, attempt } = fixture();
  apply("layerCreate", { id: top, name: "Top" });
  assert.equal(engine.getActiveLayer(), top);
  apply("layerLock", { layerId: top, locked: true });
  assert.equal(engine.getDocumentMeta().orderedLayers[1]?.locked, true);
  assert.equal(engine.getActiveLayer(), bottom);
  const revision = engine.getDocumentMeta().revision;
  assert.equal(engine.selectLayer(top).ok, false);
  assert.ok(engine.setTool({ tool: "pen", layerId: top, sizePx: 1, color: "#00ff00ff" }).ok);
  assert.deepEqual(engine.input({ kind: "down", pointerId: 7, point: { x: 0, y: 0, pressure: 1 } }), {
    ok: false,
    code: "locked",
  });
  assert.equal(engine.getDocumentMeta().revision, revision);
  assert.equal(attempt("layerVisibility", { layerId: top, visible: false }).ok, false);
  assert.equal(attempt("layerOpacity", { layerId: top, opacity: 0.4 }).ok, false);
  assert.equal(attempt("layerReorder", { layerId: bottom, index: 1 }).ok, false);
  assert.equal(engine.getDocumentMeta().revision, revision);
  assert.ok(engine.setTool({ tool: "pen", layerId: bottom, sizePx: 1, color: "#000000ff" }).ok);
  assert.equal(engine.input({ kind: "down", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok, true);
  assert.equal(engine.input({ kind: "up", pointerId: 1, point: { x: 0, y: 0, pressure: 1 } }).ok, true);
  assert.equal(engine.getDocumentMeta().revision, revision + 1);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#000000ff");
  assert.equal(attempt("layerRename", { layerId: top, name: "Locked" }).ok, false);
  apply("layerLock", { layerId: top, locked: false });
  assert.equal(engine.getDocumentMeta().orderedLayers[1]?.locked, false);
  assert.ok(engine.selectLayer(top).ok);
  assert.ok(engine.input({ kind: "down", pointerId: 2, point: { x: 0, y: 0, pressure: 1 } }).ok);
  assert.ok(engine.input({ kind: "up", pointerId: 2, point: { x: 0, y: 0, pressure: 1 } }).ok);
  assert.equal(engine.sampleColor({ x: 0, y: 0 }), "#000000ff");
});

test("rename and reorder preserve revisions and malformed layer actions do not commit", () => {
  const { engine, apply, operations } = fixture();
  apply("layerCreate", { id: top, name: "Top" });
  apply("layerRename", { layerId: top, name: "Renamed" });
  assert.equal(engine.getDocumentMeta().orderedLayers[1]?.name, "Renamed");
  const revision = engine.getDocumentMeta().revision;
  const invalidOrder = DrawingOperation.parse({
    formatVersion: 1,
    drawingId: initial.drawingId,
    opId: crypto.randomUUID(),
    baseRevision: revision,
    kind: "layerReorder",
    payload: { layerId: top, index: 2 },
  });
  assert.equal(engine.applyOperation(invalidOrder).ok, false);
  const missingLayer = DrawingOperation.parse({
    formatVersion: 1,
    drawingId: initial.drawingId,
    opId: crypto.randomUUID(),
    baseRevision: revision,
    kind: "layerOpacity",
    payload: { layerId: LayerId.parse(crypto.randomUUID()), opacity: 0.4 },
  });
  assert.equal(engine.applyOperation(missingLayer).ok, false);
  assert.equal(engine.getDocumentMeta().revision, revision);
  assert.equal(operations.map((operation) => operation.kind).join(","), "layerCreate,layerRename");
});

test("layer lock, opacity, order, and rename survive undo, redo, replay, and v1 journal recovery", async () => {
  const { engine, operations, drawDot, apply, attempt } = fixture();
  drawDot(bottom, "#ff0000ff");
  apply("layerCreate", { id: top, name: "Top" });
  drawDot(top, "#0000ffff");
  apply("layerOpacity", { layerId: top, opacity: 0.5 });
  apply("layerReorder", { layerId: bottom, index: 1 });
  apply("layerRename", { layerId: top, name: "Blue" });
  apply("layerLock", { layerId: top, locked: true });
  assert.equal(attempt("layerRename", { layerId: top, name: "Unauthorized" }).ok, false);
  const authorizedRename = DrawingOperation.parse({
    formatVersion: 1,
    drawingId: initial.drawingId,
    opId: crypto.randomUUID(),
    baseRevision: engine.getDocumentMeta().revision,
    kind: "layerRename",
    payload: { layerId: top, name: "Server-authorized" },
  });
  const journalOperations = [...operations, authorizedRename];
  assert.equal(engine.getDocumentMeta().revision, operations.length);

  const reader = createPenDocument(initial);
  for (const operation of journalOperations)
    assert.ok(reader.replay({ operation, resultingRevision: operation.baseRevision + 1 }).ok);
  assert.deepEqual(reader.getDocumentMeta().orderedLayers.map(({ id, name, locked, opacity }) => ({ id, name, locked, opacity })), [
    { id: top, name: "Server-authorized", locked: true, opacity: 0.5 },
    { id: bottom, name: "Bottom", locked: false, opacity: 1 },
  ]);
  assert.equal(reader.sampleColor({ x: 0, y: 0 }), "#ff0000ff");

  const journal = await encodePenJournal(initial, journalOperations);
  const restored = await restorePenJournal(journal, initial.drawingId);
  assert.equal(restored.engine.getDocumentMeta().revision, journalOperations.length);
  assert.equal(restored.engine.sampleColor({ x: 0, y: 0 }), "#ff0000ff");
  assert.ok(restored.engine.undo().ok);
  assert.equal(restored.engine.getDocumentMeta().orderedLayers[0]?.name, "Blue");
  assert.ok(restored.engine.undo().ok);
  assert.equal(restored.engine.getDocumentMeta().orderedLayers[0]?.locked, false);
  assert.ok(restored.engine.redo().ok);
  assert.equal(restored.engine.getDocumentMeta().orderedLayers[0]?.locked, true);
  assert.ok(restored.engine.redo().ok);
  assert.equal(restored.engine.getDocumentMeta().orderedLayers[0]?.name, "Server-authorized");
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
