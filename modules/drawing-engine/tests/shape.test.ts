import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingOperation } from "@jackbox/types/drawing";
import { Raster } from "../src/raster.ts";
import { renderShape } from "../src/tools/shapes/render.ts";

function draw(
  shape: "line" | "rectangle" | "ellipse",
  filled: boolean,
  sizePx = 1,
  reverse = false,
  extent = [0, 0, 6, 6],
) {
  const point = (x = 0, y = 0) => ({ x: x / 6, y: y / 6, pressure: 1 });
  const a = point(extent[0], extent[1]),
    b = point(extent[2], extent[3]);
  const op = DrawingOperation.parse({
    drawingId: crypto.randomUUID(),
    opId: crypto.randomUUID(),
    formatVersion: 1,
    baseRevision: 0,
    kind: "shape",
    payload: {
      layerId: crypto.randomUUID(),
      shape,
      filled,
      sizePx,
      color: "#ff004480",
      start: reverse ? b : a,
      end: reverse ? a : b,
    },
  });
  assert.ok(op.kind === "shape");
  const raster = new Raster(7, 7, "#ffffffff");
  renderShape(raster, op.payload, new Uint8Array(49).fill(255));
  return Array.from({ length: 7 }, (_, y) =>
    Array.from({ length: 7 }, (_, x) => {
      const offset = (y * 7 + x) * 4;
      if (!raster.bytes[offset + 3]) return ".";
      assert.deepEqual([...raster.bytes.slice(offset, offset + 4)], [255, 0, 68, 128]);
      return "#";
    }).join(""),
  );
}
test("D01 line covers both endpoints and diagonal", () => {
  const line = draw("line", false);
  assert.deepEqual(
    line,
    Array.from({ length: 7 }, (_, i) => `${".".repeat(i)}#${".".repeat(6 - i)}`),
  );
  assert.deepEqual(draw("line", false, 1, true), line);
});
test("D01 rectangle outline, thickness, fill and reverse drag", () => {
  const outline = draw("rectangle", false, 2);
  assert.deepEqual(outline, ["#######", "#######", "##...##", "##...##", "##...##", "#######", "#######"]);
  assert.deepEqual(draw("rectangle", false, 2, true), outline);
  assert.deepEqual(draw("rectangle", true, 1, false, [1, 2, 5, 4]), [
    ".......",
    ".......",
    ".#####.",
    ".#####.",
    ".#####.",
    ".......",
    ".......",
  ]);
});
test("D01 ellipse symmetry, fill, hollow center and thick border", () => {
  const full = draw("ellipse", true);
  assert.deepEqual(full, ["..###..", ".#####.", "#######", "#######", "#######", ".#####.", "..###.."]);
  assert.deepEqual(draw("ellipse", false, 4, true), full);
  const hollow = draw("ellipse", false);
  assert.deepEqual(hollow, ["..###..", ".#...#.", "#.....#", "#.....#", "#.....#", ".#...#.", "..###.."]);
  assert.deepEqual(draw("ellipse", false, 1, true), hollow);
  assert.deepEqual(draw("ellipse", true, 1, false, [0, 2, 6, 4]).slice(2, 5), [
    ".#####.",
    "#######",
    ".#####.",
  ]);
});
test("D01 degenerate shapes retain the selected pixel or row", () => {
  for (const shape of ["line", "rectangle", "ellipse"] as const) {
    assert.equal(draw(shape, false, 1, false, [3, 3, 3, 3])[3], "...#...");
    assert.equal(draw(shape, true, 1, false, [0, 1, 6, 1])[1], "#######");
  }
});
test("D01 a narrow ellipse reaches its tips", () => {
  assert.equal(draw("ellipse", true, 1, false, [2, 0, 3, 6])[0], "..##...");
});
