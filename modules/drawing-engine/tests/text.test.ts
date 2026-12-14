import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";
import { glyph } from "../src/tools/text/font.ts";

const layerId = LayerId.parse(crypto.randomUUID());
const initial = DrawingDocument.parse({
  drawingId: crypto.randomUUID(),
  formatVersion: 1,
  engineVersion: "0.1.0",
  revision: 0,
  width: 128,
  height: 32,
  background: "#00000000",
  committedFilters: [],
  orderedLayers: [{ id: layerId, name: "1", locked: false, visible: true, opacity: 1, blendMode: "normal" }],
});
function mark(text: string, sizePx = 10, x = 0, y = 0) {
  const op = DrawingOperation.parse({
    formatVersion: 1,
    drawingId: initial.drawingId,
    opId: crypto.randomUUID(),
    baseRevision: 0,
    kind: "text",
    payload: { text, layerId, at: { x, y, pressure: 1 }, sizePx, color: "#98143280", font: "default" },
  });
  assert.ok(op.kind === "text");
  return op;
}
function pixels(engine: ReturnType<typeof createPenDocument>) {
  const data = new Uint8ClampedArray(initial.width * initial.height * 4);
  engine.render({
    createImageData: () => ({ data }),
    putImageData(image: ImageData) {
      data.set(image.data);
    },
  } as unknown as CanvasRenderingContext2D);
  return data;
}
function picture(text: string, size = 10, x = 0, y = 0) {
  const engine = createPenDocument(initial);
  assert.ok(engine.applyOperation(mark(text, size, x, y)).ok);
  return pixels(engine);
}
test("D01 printable ASCII and Swedish glyphs use their own bitmaps", () => {
  const chars = `${Array.from({ length: 95 }, (_, i) => String.fromCodePoint(i + 32)).join("")}ÅÄÖåäö`;
  for (const character of chars) {
    const pattern = glyph(character);
    assert.match(pattern, /^[0-9a-v]{10}$/);
    assert.notEqual(pattern, glyph("🪴"));
  }
  assert.equal(new Set([...chars].map(glyph)).size, chars.length);
  assert.deepEqual(picture("ÅÄÖåäö"), picture("A\u030aA\u0308O\u0308a\u030aa\u0308o\u0308"));
  assert.deepEqual(picture("🪴"), picture("猫"));
  assert.notDeepEqual(picture("🪴"), pixels(createPenDocument(initial)));
});
test("D01 text color, accent rows, exact doubling and clipping", () => {
  const data = picture("Å");
  const pixel = (x: number, y: number) => [...data.slice((y * 128 + x) * 4, (y * 128 + x + 1) * 4)];
  assert.deepEqual(pixel(2, 0), [152, 20, 50, 128]);
  assert.deepEqual(pixel(0, 0), [0, 0, 0, 0]);
  assert.deepEqual(pixel(1, 1), [152, 20, 50, 128]);
  const large = picture("Å", 20);
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < 10; x++) {
      const i = (y * 128 + x) * 4;
      assert.deepEqual([...large.slice(i, i + 4)], pixel(Math.floor(x / 2), Math.floor(y / 2)));
    }
  const clipped = picture("ÄA", 10, 126 / 127, 1);
  assert.equal(clipped.filter((v) => v !== 0).length, 4);
  assert.deepEqual([...clipped.slice(-4)], [152, 20, 50, 128]);
});
test("D03/D08 a whole text is one reversible mark through replay and journal", async () => {
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  const blank = pixels(engine);
  assert.ok(engine.applyOperation(mark("Åsa & Östen!", 18)).ok);
  const expected = pixels(engine);
  assert.notDeepEqual(expected, blank);
  assert.equal(ops.length, 1);
  assert.ok(engine.undo().ok);
  assert.deepEqual(pixels(engine), blank);
  assert.ok(engine.redo().ok);
  assert.deepEqual(pixels(engine), expected);
  const reader = createPenDocument(initial);
  for (const operation of ops)
    assert.ok(reader.replay({ operation, resultingRevision: operation.baseRevision + 1 }).ok);
  assert.deepEqual(pixels(reader), expected);
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.deepEqual(pixels(restored.engine), expected);
  assert.ok(restored.engine.undo().ok);
  assert.deepEqual(pixels(restored.engine), blank);
});
test("D04 invalid layer and malformed text cannot enter the document", () => {
  const engine = createPenDocument(initial);
  const op = mark("A");
  for (const patch of [
    { layerId: LayerId.parse(crypto.randomUUID()) },
    { text: "<svg>" },
    { text: "" },
    { sizePx: 257 },
  ]) {
    assert.equal(engine.applyOperation({ ...op, payload: { ...op.payload, ...patch } }).ok, false);
  }
  assert.equal(engine.getDocumentMeta().revision, 0);
});
