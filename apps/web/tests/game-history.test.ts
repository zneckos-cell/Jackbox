import assert from "node:assert/strict";
import test from "node:test";
import type { DrawingOperation } from "@jackbox/types/drawing";
import { createGameHistory } from "../src/local-game-drawing.ts";

test("game history starts empty and groups segmented strokes by their first operation", () => {
  const history = createGameHistory();
  const record = (operation: object) => history.record(operation as DrawingOperation);
  assert.equal(history.canUndo, false);
  record({ kind: "stroke", opId: "first", payload: { last: false } });
  assert.equal(history.canUndo, false);
  record({ kind: "stroke", opId: "last", payload: { last: true } });
  assert.equal(history.canUndo, true);
  record({ kind: "undo", payload: { targetOpId: "first" } });
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, true);
  record({ kind: "redo", payload: { targetOpId: "first" } });
  assert.equal(history.canUndo, true);
  assert.equal(history.canRedo, false);
});

test("game history permits supported edits and stops at unsupported structural operations", () => {
  const history = createGameHistory();
  const record = (kind: string, opId: string) => history.record({ kind, opId } as DrawingOperation);
  record("layerCreate", "layer");
  record("filterApply", "filter");
  record("clear", "clear");
  assert.equal(history.canUndo, true);
  record("layerLock", "lock");
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
  record("shape", "shape");
  assert.equal(history.canUndo, true);
});
