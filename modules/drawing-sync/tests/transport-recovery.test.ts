import assert from "node:assert/strict";
import { test } from "node:test";
import { createJournalSnapshot, createJournalViewer, createPenDocument } from "@jackbox/drawing-engine";
import { DrawingDocument, DrawingId, type DrawingOperation, type DrawingSnapshot } from "@jackbox/types/drawing";
import { createDrawingReceiver } from "../src/index.ts";

for (const lossPercent of [1, 3, 5]) {
  test(`S02 recovers pixels after ${lossPercent}% loss, reordering and a short outage`, async () => {
    const initial = DrawingDocument.parse({
      drawingId: DrawingId.parse(crypto.randomUUID()), width: 32, height: 18,
      formatVersion: 1, engineVersion: "0.14.0", revision: 0, background: "#ffffffff", committedFilters: [],
      orderedLayers: [{ id: crypto.randomUUID(), name: "Layer", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
    });
    const engine = createPenDocument(initial);
    const operations: DrawingOperation[] = [];
    engine.onCommittedOperation((op) => operations.push(op));
    const ref = () => crypto.randomUUID() as DrawingSnapshot["bytesRef"];
    const base = await createJournalSnapshot(initial, [], ref(), 0);
    for (let i = 0; i < 100; i++) {
      assert.ok(engine.setTool({ tool: "pen", layerId: engine.getActiveLayer(),
        color: i % 2 ? "#0055ffff" : "#ff3300ff", sizePx: 2 }).ok);
      const point = { x: (i % 16) / 16, y: (Math.floor(i / 16) + 1) / 8, pressure: 1 };
      assert.ok(engine.input({ kind: "down", pointerId: 1, point }).ok);
      assert.ok(engine.input({ kind: "up", pointerId: 1, point }).ok);
    }
    assert.equal(operations.length, 100);
    // Drop a deterministic percentage, delay two deliveries out of order and pause the link briefly.
    const dropped = new Set(Array.from({ length: lossPercent }, (_, i) => 10 + i * 17));
    const latest = await createJournalSnapshot(initial, operations, ref(), 0);
    const pixels = (source: Pick<ReturnType<typeof createJournalViewer>, "render">) => {
      const data = new Uint8ClampedArray(initial.width * initial.height * 4);
      source.render({ createImageData: () => ({ data }),
        putImageData(image: ImageData) { data.set(image.data); } } as unknown as CanvasRenderingContext2D);
      return data;
    };
    for (const fault of ["loss", "reorder", "outage", "combined"] as const) {
      const receiver = createDrawingReceiver({ drawingId: initial.drawingId, canRead: () => true, createViewer: createJournalViewer });
      assert.equal(await receiver.recover(base.snapshot, base.bytes), "recovered");
      const deliveries = operations.map((operation, index) => ({ operation, index })).filter(({ index }) =>
        !((fault === "loss" || fault === "combined") && dropped.has(index)) &&
        !((fault === "outage" || fault === "combined") && index >= 60 && index < 65));
      if (fault === "reorder" || fault === "combined") {
        const a = deliveries[3];
        const b = deliveries[4];
        assert.ok(a && b);
        deliveries[3] = b;
        deliveries[4] = a;
      }
      let gaps = 0;
      for (const { operation } of deliveries) {
        if (receiver.receive({ operation, resultingRevision: operation.baseRevision + 1 }) === "needsSnapshot") gaps++;
      }
      assert.ok(gaps > 0, fault);
      assert.equal(receiver.getViewer(), null);
      assert.equal(await receiver.recover(base.snapshot, base.bytes), "stale");
      assert.equal(await receiver.recover(latest.snapshot, latest.bytes), "recovered");
      const viewer = receiver.getViewer();
      assert.ok(viewer);
      assert.deepEqual(viewer.getDocumentMeta(), engine.getDocumentMeta());
      assert.deepEqual(pixels(viewer), pixels(engine));
    }
  });
}
