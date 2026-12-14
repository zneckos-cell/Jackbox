import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";

const layerId = LayerId.parse(crypto.randomUUID());
const corner = { x: 1, y: 1, pressure: 1 };
const origin = { x: 0, y: 0, pressure: 1 };
function fixture(background = "#ffffffff", locked = false) {
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(),
    formatVersion: 1,
    engineVersion: "0.1.0",
    revision: 0,
    width: 5,
    height: 3,
    background,
    committedFilters: [],
    orderedLayers: [{ id: layerId, name: "1", locked, visible: true, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  const dot = () => {
    assert.ok(engine.setTool({ tool: "pen", layerId, sizePx: 1, color: "#ff000080" }).ok);
    for (const kind of ["down", "up"] as const)
      assert.ok(engine.input({ kind, pointerId: 1, point: corner }).ok);
  };
  const clear = DrawingOperation.parse({
    formatVersion: 1,
    drawingId: initial.drawingId,
    opId: crypto.randomUUID(),
    baseRevision: 0,
    kind: "clear",
    payload: { target: "composite" },
  });
  assert.ok(clear.kind === "clear");
  return { initial, engine, ops, dot, clear };
}

test("D01 picker reads composite RGBA at document coordinates without new events", () => {
  const { engine, ops, dot } = fixture();
  dot();
  assert.equal(engine.sampleColor(corner), "#ff7f7fff");
  assert.equal(engine.sampleColor({ x: 0.9, y: 0.8 }), "#ff7f7fff");
  assert.equal(engine.sampleColor(origin), "#ffffffff");
  for (const bad of [NaN, Infinity, -0.1, 1.1])
    assert.throws(() => engine.sampleColor({ x: bad, y: 0 }), RangeError);
  assert.equal(ops.length, 1);
  assert.equal(engine.getDocumentMeta().revision, 1);
  const transparent = fixture("#00000000");
  transparent.dot();
  assert.equal(transparent.engine.sampleColor(corner), "#ff000080");
  assert.equal(transparent.engine.sampleColor(origin), "#00000000");
});
test("D01 picker follows preview while clear rejects an active drag", () => {
  const { engine, ops } = fixture();
  engine.setTool({ tool: "rectangle", sizePx: 1, filled: true, color: "#001122ff", layerId });
  engine.input({ kind: "down", pointerId: 1, point: origin });
  engine.input({ kind: "move", pointerId: 1, point: corner });
  assert.equal(engine.sampleColor(corner), "#001122ff");
  assert.equal(engine.clear().ok, false);
  engine.input({ kind: "cancel", pointerId: 1, point: corner });
  assert.equal(engine.sampleColor(corner), "#ffffffff");
  assert.equal(ops.length, 0);
});
test("D03/D08 clear is one reversible mark through replay and recovery", async () => {
  const { engine, ops, dot, initial } = fixture("#01234567");
  dot();
  const before = engine.sampleColor(corner);
  assert.notEqual(before, initial.background);
  assert.ok(engine.clear().ok);
  assert.equal(ops.length, 2);
  assert.equal(ops[1]?.kind, "clear");
  assert.equal(engine.sampleColor(corner), initial.background);
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(corner), before);
  assert.ok(engine.redo().ok);
  const reader = createPenDocument(initial);
  for (const operation of ops)
    assert.ok(reader.replay({ operation, resultingRevision: operation.baseRevision + 1 }).ok);
  const { engine: recovered } = await restorePenJournal(
    await encodePenJournal(initial, ops),
    initial.drawingId,
  );
  for (const copy of [reader, recovered]) {
    assert.equal(copy.sampleColor(corner), initial.background);
    assert.ok(copy.undo().ok);
    assert.equal(copy.sampleColor(corner), before);
  }
});
test("D04 clear validates layer, honors lock and accepts authorized composite target", async () => {
  const { engine, clear, initial } = fixture();
  const foreign = { ...clear, payload: { target: LayerId.parse(crypto.randomUUID()) } };
  assert.equal(engine.applyOperation(foreign).ok, false);
  await assert.rejects(encodePenJournal(initial, [foreign]), /invalidJournal/);
  assert.ok(engine.applyOperation(clear).ok);
  const locked = fixture("#ffffffff", true);
  assert.deepEqual(locked.engine.clear(), { ok: false, code: "locked" });
  assert.deepEqual(locked.engine.applyOperation(locked.clear), { ok: false, code: "locked" });
  await assert.rejects(encodePenJournal(locked.initial, [locked.clear]), /invalidJournal/);
  assert.equal(locked.engine.getDocumentMeta().revision, 0);
});
