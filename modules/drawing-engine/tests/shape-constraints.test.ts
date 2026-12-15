import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, type DrawingOperation } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";

for (const tool of ["rectangle", "ellipse"] as const) {
  for (const [name, start, end] of [
    ["interior", { x: 0.1, y: 0.1 }, { x: 0.3, y: 0.3 }],
    ["edge", { x: 0.8, y: 0.8 }, { x: 0.99, y: 0.99 }],
  ] as const) {
    test(`D01 Shift ${tool} preserves pixel proportions at ${name}`, () => {
      const doc = DrawingDocument.parse({
        drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: "0.1.0", revision: 0,
        width: 32, height: 16, background: "#ffffffff", committedFilters: [],
        orderedLayers: [{ id: crypto.randomUUID(), name: "Layer", locked: false, visible: true, opacity: 1, blendMode: "normal" }],
      });
      const engine = createPenDocument(doc);
      const operations: DrawingOperation[] = [];
      engine.onCommittedOperation((op) => operations.push(op));
      const layer = doc.orderedLayers[0];
      assert.ok(layer);
      assert.ok(engine.setTool({ layerId: layer.id, tool, sizePx: 1, color: "#b03040ff", filled: false }).ok);
      const pixels = () => {
        const data = new Uint8ClampedArray(32 * 16 * 4);
        engine.render({ createImageData: () => ({ data }), putImageData() {} } as unknown as CanvasRenderingContext2D);
        return data;
      };
      const before = pixels();
      assert.ok(engine.input({ kind: "down", pointerId: 1, point: { ...start, pressure: 1 } }).ok);
      assert.ok(engine.input({ kind: "up", pointerId: 1, point: { ...end, pressure: 1 }, shiftKey: true }).ok);
      const op = operations.at(-1);
      assert.ok(op?.kind === "shape");
      const { start: a, end: b } = op.payload;
      assert.ok(b.x >= 0 && b.x <= 1 && b.y >= 0 && b.y <= 1);
      assert.ok(Math.abs((b.x - a.x) * 31 - (b.y - a.y) * 15) < 1e-9);
      if (name === "edge") assert.ok(Math.abs(b.y - 1) < 1e-9);
      const after = pixels();
      assert.notDeepEqual(after, before);
      assert.ok(engine.undo().ok);
      assert.deepEqual(pixels(), before);
      assert.ok(engine.redo().ok);
      assert.deepEqual(pixels(), after);
    });
  }
}
