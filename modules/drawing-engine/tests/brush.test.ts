import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, type DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { Raster, type Stroke } from "../src/raster.ts";

const layerId = LayerId.parse(crypto.randomUUID());
const initial = DrawingDocument.parse({
  drawingId: crypto.randomUUID(),
  formatVersion: 1,
  engineVersion: "0.1.0",
  revision: 0,
  width: 9,
  height: 9,
  background: "#00000000",
  committedFilters: [],
  orderedLayers: [{ id: layerId, name: "1", locked: false, visible: true, opacity: 1, blendMode: "normal" }],
});
const brush = { layerId, tool: "brush", color: "#cc112280", sizePx: 5 } as const;
const eraser = { layerId, tool: "eraser", color: "#deadbe00", sizePx: 1 } as const;

function fixture(background = initial.background) {
  const engine = createPenDocument({ ...initial, background });
  const journal: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => journal.push(op));
  function input(kind: "down" | "move" | "up" | "cancel", x = 4, y = 4) {
    assert.ok(engine.input({ kind, pointerId: 7, point: { x: x / 8, y: y / 8, pressure: 1 } }).ok);
  }
  function pixels() {
    const data = new Uint8ClampedArray(9 * 9 * 4);
    engine.render({
      createImageData: () => ({ data }),
      putImageData: (image: ImageData) => data.set(image.data),
    } as unknown as CanvasRenderingContext2D);
    return data;
  }
  function dot(style: Pick<Stroke, "layerId" | "tool" | "color" | "sizePx">) {
    assert.ok(engine.setTool(style).ok);
    input("down");
    input("up");
  }
  return { engine, journal, pixels, input, dot };
}
const center = (pixels: Uint8ClampedArray) => [...pixels.slice(160, 164)];

test("D01 brush has a soft edge and translucent center independent of segment overlap", () => {
  const { engine, input, pixels } = fixture();
  assert.ok(engine.setTool(brush).ok);
  input("down", 2);
  assert.equal(center(pixels())[3], 43);
  input("move", 6);
  input("up", 2);
  const bytes = pixels();
  assert.deepEqual(center(bytes), [204, 17, 34, 128]);
  assert.deepEqual(
    Array.from({ length: 9 }, (_, y) => bytes[4 * (9 * y + 4) + 3]),
    [0, 0, 43, 85, 128, 85, 43, 0, 0],
  );
});

test("D01 eraser clears the actual layer even with an opaque background", () => {
  const raster = new Raster(1, 1, "#112233ff");
  const point = { x: 0, y: 0, pressure: 1 };
  raster.draw(brush, point, point, new Uint8Array(1));
  assert.deepEqual([...raster.bytes], [204, 17, 34, 128]);
  raster.draw(eraser, point, point, new Uint8Array(1));
  assert.deepEqual([...raster.bytes], [0, 0, 0, 0]);
});

test("D01/D03/S02 erasing restores background, cancel and history replay are byte exact", () => {
  for (const background of ["#00000000", "#f0ca42ff", "#97521280"]) {
    const { engine, journal, pixels, input, dot } = fixture(background);
    const blank = pixels();
    dot({ ...brush, tool: "pen", color: "#ff0000ff" });
    dot(brush);
    const painted = pixels();
    assert.deepEqual(center(painted), [229, 9, 17, 255]);
    assert.ok(engine.setTool(eraser).ok);
    input("down");
    assert.deepEqual(center(pixels()), center(blank));
    input("cancel");
    assert.deepEqual(pixels(), painted);
    dot(eraser);
    const erased = painted.slice();
    erased.set(center(blank), 160);
    assert.deepEqual(pixels(), erased);
    assert.ok(engine.undo().ok);
    assert.deepEqual(pixels(), painted);
    assert.ok(engine.redo().ok);
    assert.deepEqual(pixels(), erased);
    assert.equal(journal.length, 5);
    const reader = fixture(background);
    for (const operation of journal)
      assert.ok(reader.engine.replay({ operation, resultingRevision: operation.baseRevision + 1 }).ok);
    assert.deepEqual(reader.pixels(), erased);
    assert.equal(reader.engine.getDocumentMeta().background, background);
    assert.equal(reader.journal.length, 0);
  }
});

test("D03/S02 multipart brush rejects a tool switch and replays as one undo unit", () => {
  const { engine, journal, pixels, input } = fixture();
  const blank = pixels();
  assert.ok(engine.setTool(brush).ok);
  input("down", 2);
  for (let n = 0; n < 511; n++) input("move", 2);
  assert.equal(engine.setTool(eraser).ok, false);
  input("up", 6);
  const [first, second] = journal;
  assert.ok(first && second && second.kind === "stroke");
  const reader = fixture();
  assert.ok(reader.engine.applyOperation(first).ok);
  const partial = reader.pixels();
  assert.equal(
    reader.engine.applyOperation({ ...second, payload: { ...second.payload, tool: "eraser" } }).ok,
    false,
  );
  assert.deepEqual(reader.pixels(), partial);
  assert.ok(reader.engine.applyOperation(second).ok);
  assert.deepEqual(reader.pixels(), pixels());
  assert.ok(reader.engine.undo().ok);
  assert.deepEqual(reader.pixels(), blank);
  assert.ok(reader.engine.redo().ok);
  assert.deepEqual(reader.pixels(), pixels());
});
