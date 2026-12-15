import assert from "node:assert/strict";
import { test } from "node:test";
import { createJournalSnapshot, createJournalViewer, createPenDocument } from "@jackbox/drawing-engine";
import { DrawingDocument, DrawingId, type DrawingOperation, type DrawingSnapshot } from "@jackbox/types/drawing";
import { createDrawingReceiver } from "../src/index.ts";

test("real journal viewer replays pixels and repairs gaps from a verified snapshot", async () => {
  const initial = DrawingDocument.parse({
    drawingId: DrawingId.parse(crypto.randomUUID()), width: 32, height: 18,
    formatVersion: 1, engineVersion: "0.14.0", revision: 0, background: "#ffffffff", committedFilters: [],
    orderedLayers: [{ id: crypto.randomUUID(), name: "Layer", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  const operations: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => operations.push(op));
  const draw = (x: number, color: string) => {
    assert.ok(engine.setTool({ tool: "pen", layerId: engine.getActiveLayer(), color, sizePx: 3 }).ok);
    const point = { x, y: 0.5, pressure: 1 };
    assert.ok(engine.input({ kind: "down", pointerId: 1, point }).ok);
    assert.ok(engine.input({ kind: "up", pointerId: 1, point }).ok);
  };
  const ref = () => crypto.randomUUID() as DrawingSnapshot["bytesRef"];
  const receiver = createDrawingReceiver({ drawingId: initial.drawingId, canRead: () => true, createViewer: createJournalViewer });
  const pixels = (source: Pick<ReturnType<typeof createJournalViewer>, "render">) => {
    const data = new Uint8ClampedArray(initial.width * initial.height * 4);
    source.render({
      createImageData: () => ({ data }),
      putImageData(image: ImageData) { data.set(image.data); },
    } as unknown as CanvasRenderingContext2D);
    return data;
  };
  draw(0.25, "#ff0000ff");
  const first = await createJournalSnapshot(initial, operations, ref(), 0);
  assert.equal(await receiver.recover(first.snapshot, first.bytes), "recovered");
  draw(0.75, "#0000ffff");
  const next = operations[1];
  assert.ok(next);
  assert.equal(receiver.receive({ operation: next, resultingRevision: next.baseRevision + 1 }), "applied");
  const view = receiver.getViewer();
  assert.ok(view);
  assert.deepEqual(view.getDocumentMeta(), engine.getDocumentMeta());
  assert.deepEqual(pixels(view), pixels(engine));
  draw(0.5, "#00ff00ff");
  draw(0.5, "#000000ff");
  const last = operations[3];
  assert.ok(last);
  assert.equal(receiver.receive({ operation: last, resultingRevision: last.baseRevision + 1 }), "needsSnapshot");
  const latest = await createJournalSnapshot(initial, operations, ref(), 0);
  const corrupt = latest.bytes.slice();
  corrupt[0] = (corrupt[0] ?? 0) ^ 1;
  assert.equal(await receiver.recover(latest.snapshot, corrupt), "invalid");
  assert.equal(await receiver.recover(latest.snapshot, latest.bytes), "recovered");
  const recovered = receiver.getViewer();
  assert.ok(recovered);
  assert.deepEqual(recovered.getDocumentMeta(), engine.getDocumentMeta());
  assert.deepEqual(pixels(recovered), pixels(engine));
});
