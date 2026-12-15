import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, DrawingId, type DrawingOperation } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";

const initial = DrawingDocument.parse({
  drawingId: crypto.randomUUID(),
  formatVersion: 1,
  engineVersion: "0.1.0",
  revision: 0,
  width: 32,
  height: 16,
  background: "#ffffffff",
  committedFilters: [],
  orderedLayers: [
    { id: crypto.randomUUID(), name: "1", locked: false, visible: true, opacity: 1, blendMode: "normal" },
  ],
});

test("D08 live stroke drafts are detached and do not change history", async () => {
  const engine = createPenDocument(initial);
  const operations: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => operations.push(op));
  for (let i = 0; i <= 512; i++) assert.ok(engine.input({
    kind: i === 0 ? "down" : "move", pointerId: 1, point: { x: i / 512, y: 0.5, pressure: 1 },
  }).ok);
  const draft = engine.getLocalStrokeDraft();
  assert.ok(draft);
  assert.equal(draft.length, 2);
  assert.equal(engine.getDocumentMeta().revision, 0);
  assert.equal(operations.length, 0);
  const restored = await restorePenJournal(await encodePenJournal(initial, draft), initial.drawingId);
  assert.equal(restored.budget, "normal");
  assert.equal(restored.operations.length, 2);
  assert.ok(restored.engine.undo().ok);
  assert.ok(engine.input({ kind: "cancel", pointerId: 1, point: { x: 1, y: 0.5, pressure: 1 } }).ok);
  assert.equal(engine.getLocalStrokeDraft(), null);
});
function fixture() {
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  for (const n of [1, 512]) {
    for (let i = 0; i <= n; i++)
      assert.ok(
        engine.input({
          kind: i === 0 ? "down" : i === n ? "up" : "move",
          pointerId: 1,
          point: { x: i / n, y: n === 1 ? 0 : 1, pressure: 1 },
        }).ok,
      );
  }
  return { engine, ops };
}
function pixels(engine: ReturnType<typeof createPenDocument>) {
  const data = new Uint8ClampedArray(32 * 16 * 4);
  engine.render({
    createImageData: () => ({ data }),
    putImageData(image: ImageData) {
      data.set(image.data);
    },
  } as unknown as CanvasRenderingContext2D);
  return data;
}

test("D08 restore pixels after long stroke, undo, redo and undo again", async () => {
  const { engine, ops } = fixture();
  const complete = pixels(engine);
  assert.equal(ops.length, 3);
  engine.undo();
  engine.redo();
  engine.undo();
  const recovered = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.deepEqual(pixels(recovered.engine), pixels(engine));
  assert.equal(recovered.engine.getDocumentMeta().revision, 6);
  assert.ok(recovered.engine.redo().ok);
  assert.deepEqual(pixels(recovered.engine), complete);
});

test("D08 discard incomplete tail atomically, maintain writable history", async () => {
  const { ops } = fixture();
  const recovered = await restorePenJournal(
    await encodePenJournal(initial, ops.slice(0, 2)),
    initial.drawingId,
  );
  assert.deepEqual(recovered.operations, ops.slice(0, 1));
  assert.equal(recovered.engine.getDocumentMeta().revision, 1);
  assert.ok(recovered.engine.undo().ok);
});

test("D08 recover a mixed brush and eraser journal", async () => {
  const { engine, ops } = fixture();
  const layer = initial.orderedLayers[0];
  assert.ok(layer);
  for (const tool of ["brush", "eraser"] as const) {
    assert.ok(engine.setTool({ tool, layerId: layer.id, sizePx: 5, color: "#b03040ff" }).ok);
    const point = { x: tool === "brush" ? 0.4 : 0.5, y: 0.5, pressure: 1 };
    assert.ok(engine.input({ kind: "down", pointerId: 1, point }).ok);
    assert.ok(engine.input({ kind: "up", pointerId: 1, point: { ...point, x: point.x + 0.2 } }).ok);
  }
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.deepEqual(pixels(restored.engine), pixels(engine));
  assert.deepEqual(restored.operations, ops);
});

test("D08 recover a filled outline and its undo history", async () => {
  const { engine, ops } = fixture();
  const layer = initial.orderedLayers[0];
  assert.ok(layer);
  const style = { layerId: layer.id, color: "#b03040ff" };
  assert.ok(engine.setTool({ ...style, tool: "rectangle", sizePx: 1, filled: false }).ok);
  assert.ok(engine.input({ kind: "down", pointerId: 1, point: { x: 0.2, y: 0.2, pressure: 1 } }).ok);
  const before = pixels(engine);
  assert.ok(engine.input({ kind: "move", pointerId: 1, point: { x: 0.8, y: 0.8, pressure: 1 } }).ok);
  assert.notDeepEqual(pixels(engine), before);
  assert.ok(engine.input({ kind: "up", pointerId: 1, point: { x: 0.8, y: 0.8, pressure: 1 } }).ok);
  assert.ok(engine.setTool({ ...style, tool: "fill", color: "#002080ff", tolerance: 0 }).ok);
  const point = { x: 0.5, y: 0.5, pressure: 1 };
  assert.ok(engine.input({ kind: "down", pointerId: 1, point }).ok);
  assert.ok(engine.input({ kind: "up", pointerId: 1, point }).ok);
  const filled = pixels(engine);
  assert.deepEqual([...filled.slice((8 * 32 + 16) * 4, (8 * 32 + 16) * 4 + 4)], [0, 32, 128, 255]);
  assert.ok(engine.undo().ok);
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.deepEqual(pixels(restored.engine), pixels(engine));
  assert.ok(restored.engine.redo().ok);
  assert.deepEqual(pixels(restored.engine), filled);
});

test("D01 a cancelled shape leaves no history and Shift snaps a line", () => {
  const { engine, ops } = fixture();
  const layer = initial.orderedLayers[0];
  assert.ok(layer);
  assert.ok(
    engine.setTool({ layerId: layer.id, tool: "line", sizePx: 1, color: "#b03040ff", filled: false }).ok,
  );
  const start = { x: 0.1, y: 0.5, pressure: 1 };
  const end = { x: 0.8, y: 0.55, pressure: 1 };
  const before = pixels(engine);
  const count = ops.length;
  assert.ok(engine.input({ kind: "down", pointerId: 1, point: start }).ok);
  assert.ok(engine.input({ kind: "move", pointerId: 1, point: end, shiftKey: true }).ok);
  assert.notDeepEqual(pixels(engine), before);
  assert.ok(engine.input({ kind: "cancel", pointerId: 1, point: end }).ok);
  assert.deepEqual(pixels(engine), before);
  assert.equal(ops.length, count);
  assert.ok(engine.input({ kind: "down", pointerId: 1, point: start }).ok);
  assert.ok(engine.input({ kind: "up", pointerId: 1, point: end, shiftKey: true }).ok);
  const line = ops.at(-1);
  assert.ok(line?.kind === "shape");
  assert.equal(line.payload.end.y, start.y);
});

test("D08 invalid hash, length, identity, version, revision and history are rejected", async () => {
  const { ops } = fixture();
  const good = await encodePenJournal(initial, ops);
  await assert.rejects(restorePenJournal(good, DrawingId.parse(crypto.randomUUID())));
  await assert.rejects(restorePenJournal(good.slice(0, 30), initial.drawingId), /invalidLength/);
  const corrupt = good.slice();
  corrupt[0] = 255 - (corrupt[0] ?? 0);
  await assert.rejects(restorePenJournal(corrupt, initial.drawingId), /invalidHash/);
  await assert.rejects(encodePenJournal(initial, ops.slice(1)));
  const first = ops[0];
  assert.ok(first);
  await assert.rejects(
    encodePenJournal(initial, [{ ...first, kind: "undo", payload: { targetOpId: first.opId } }]),
    /invalidHistory/,
  );
  const body = good.slice(32);
  body[1] = 50;
  const changed = good.slice();
  changed.set(body, 32);
  changed.set(new Uint8Array(await crypto.subtle.digest("SHA-256", body)));
  await assert.rejects(restorePenJournal(changed, initial.drawingId), /invalidVersion/);
});
test("D08 stroke tool cannot change between operation chunks", async () => {
  const { ops } = fixture();
  const last = ops.at(-1);
  assert.ok(last?.kind === "stroke");
  await assert.rejects(
    encodePenJournal(initial, [...ops.slice(0, 2), { ...last, payload: { ...last.payload, tool: "brush" } }]),
    /invalidGroup/,
  );
});
