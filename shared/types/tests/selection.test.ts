import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { DrawingOperation } from "../src/drawing.ts";

test("selection operations validate transforms and require a new layer for copies", () => {
  const point = { x: 0.1, y: 0.2, pressure: 1 };
  const operation = { formatVersion: 1, drawingId: randomUUID(), opId: randomUUID(), baseRevision: 0,
    kind: "selectionTransform", payload: { layerId: randomUUID(), from: point, to: { ...point, x: 0.8 },
      degrees: 90, translation: { x: 0, y: 0 }, mode: "move" } };
  assert.equal(DrawingOperation.safeParse(operation).success, true);
  assert.equal(DrawingOperation.safeParse({ ...operation, payload: { ...operation.payload, mode: "copy" } }).success, false);
  assert.equal(DrawingOperation.safeParse({ ...operation, payload: { ...operation.payload, mode: "copy",
    newLayerId: randomUUID(), name: "Copy" } }).success, true);
  assert.equal(DrawingOperation.safeParse({ ...operation, payload: { ...operation.payload, degrees: 361 } }).success, false);
  assert.equal(DrawingOperation.safeParse({ ...operation, payload: { ...operation.payload, newLayerId: randomUUID() } }).success, false);
});
