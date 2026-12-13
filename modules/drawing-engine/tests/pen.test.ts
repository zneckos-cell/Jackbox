import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, type DrawingOperation, LayerId, OperationId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";

const initial = DrawingDocument.parse({
  drawingId: crypto.randomUUID(),
  formatVersion: 1,
  engineVersion: "0.1.0",
  revision: 0,
  width: 9,
  height: 9,
  background: "#00000000",
  committedFilters: [],
  orderedLayers: [
    { id: crypto.randomUUID(), name: "1", locked: false, visible: true, opacity: 1, blendMode: "normal" },
  ],
});
const [layer] = initial.orderedLayers;
assert.ok(layer);
const pen = { tool: "pen", sizePx: 1, color: "#ef230080", layerId: layer.id } as const;
function fixture() {
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  assert.ok(engine.setTool(pen).ok);
  function input(kind: "down" | "move" | "up" | "cancel", x: number, y: number, pointerId = 1) {
    return engine.input({ kind, pointerId, point: { x, y, pressure: 1 } });
  }
  return { engine, input, ops };
}
function pixels(engine: ReturnType<typeof createPenDocument>) {
  const data = new Uint8ClampedArray(9 * 9 * 4);
  engine.render({
    createImageData: () => ({ data }),
    putImageData(image: ImageData) {
      data.set(image.data);
    },
  } as unknown as CanvasRenderingContext2D);
  return data;
}
test("D01 preview, edge coordinates, cancel and translucent overlap", () => {
  const { engine, input, ops } = fixture();
  const blank = pixels(engine);
  assert.ok(input("down", 0, 0).ok);
  assert.deepEqual([...pixels(engine).slice(0, 4)], [239, 35, 0, 128]);
  assert.equal(input("move", 1, 1, 2).ok, false);
  assert.ok(input("cancel", 0, 0).ok);
  assert.deepEqual(pixels(engine), blank);
  assert.equal(ops.length, 0);
  input("down", 0, 1);
  input("move", 1, 0);
  input("up", 0, 1);
  const expected = blank.slice();
  for (let x = 0; x < 9; x++) expected.set([239, 35, 0, 128], (x + (8 - x) * 9) * 4);
  assert.deepEqual(pixels(engine), expected);
  assert.equal(ops.length, 1);
});
test("D03 long strokes remain one undo unit, including during replay", () => {
  const { engine, input, ops } = fixture();
  const blank = pixels(engine);
  engine.onCommittedOperation((op) => {
    if (op.kind === "stroke" && !op.payload.last)
      assert.equal(engine.setTool({ ...pen, sizePx: 5 }).ok, false);
  });
  input("down", 0, 0.5);
  for (let i = 0; i < 511; i++) input("move", 0.25, 0.5);
  input("up", 1, 0.5);
  const painted = pixels(engine);
  for (let i = 36; i < 45; i++) assert.equal(painted[i * 4 + 3], 128);
  assert.equal(ops.length, 2);
  assert.ok(engine.undo().ok);
  assert.deepEqual(pixels(engine), blank);
  assert.ok(engine.redo().ok);
  assert.deepEqual(pixels(engine), painted);
  const reader = fixture();
  for (const operation of ops)
    assert.ok(reader.engine.replay({ operation, resultingRevision: operation.baseRevision + 1 }).ok);
  assert.deepEqual(pixels(reader.engine), painted);
  assert.deepEqual(reader.ops, []);
  assert.equal(reader.engine.getDocumentMeta().revision, 4);
});
test("D03 100 undo, 100 redo and branch invalidation", () => {
  const { engine, input } = fixture();
  const blank = pixels(engine);
  for (let i = 0; i < 100; i++) {
    input("down", 0, (i % 9) / 8);
    input("up", 1, (i % 9) / 8);
  }
  const painted = pixels(engine);
  assert.notDeepEqual(painted, blank);
  for (let i = 0; i < 100; i++) assert.ok(engine.undo().ok);
  assert.deepEqual(pixels(engine), blank);
  for (let i = 0; i < 100; i++) assert.ok(engine.redo().ok);
  assert.deepEqual(pixels(engine), painted);
  engine.undo();
  input("down", 0.5, 0.5);
  input("up", 0.5, 0.5);
  assert.equal(engine.redo().ok, false);
});
test("D04/S02 invalid layer, revision gap, duplicate and lock preserve pixels", () => {
  const { engine, input, ops } = fixture();
  input("down", 0, 0);
  input("up", 1, 1);
  const [op] = ops;
  assert.ok(op && op.kind === "stroke");
  const copy = fixture().engine;
  assert.equal(copy.applyOperation({ ...op, baseRevision: 1 }).ok, false);
  assert.equal(copy.applyOperation({ ...op, payload: { ...op.payload, sizePx: 0 } }).ok, false);
  assert.equal(
    copy.applyOperation({ ...op, payload: { ...op.payload, layerId: LayerId.parse(crypto.randomUUID()) } })
      .ok,
    false,
  );
  assert.ok(copy.applyOperation(op).ok);
  assert.equal(copy.applyOperation({ ...op, baseRevision: 1 }).ok, false);
  assert.equal(
    copy.applyOperation({ ...op, baseRevision: 1, opId: OperationId.parse(crypto.randomUUID()) }).ok,
    false,
  );
  assert.deepEqual(pixels(copy), pixels(engine));
  const locked = createPenDocument({
    ...initial,
    orderedLayers: initial.orderedLayers.map((l) => ({ ...l, locked: true })),
  });
  assert.deepEqual(locked.applyOperation(op), { ok: false, code: "locked" });
  assert.equal(locked.getDocumentMeta().revision, 0);
});

test("D01 two pixel horizontal pen spans two rows", () => {
  const { engine, input } = fixture();
  engine.setTool({ ...pen, sizePx: 2 });
  input("down", 0, 0.5);
  input("up", 1, 0.5);
  const bytes = pixels(engine);
  const rows = Array.from({ length: 9 }, (_, y) => bytes[(y * 9 + 4) * 4 + 3]);
  assert.deepEqual(rows, [0, 0, 0, 0, 128, 128, 0, 0, 0]);
});
