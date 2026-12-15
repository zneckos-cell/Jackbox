import assert from "node:assert/strict";
import { test } from "node:test";
import { canDuplicatePanelLayer, canMovePanelLayer, canRemovePanelLayer, getPanelDragMove, type PanelLayer } from "../src/layer-panel.ts";
import { MAX_DRAWING_LAYERS } from "@jackbox/types/drawing";

test("layer duplication and removal respect locks and layer limits", () => {
  const layers: PanelLayer[] = [false, true].map((locked, i) => ({ id: String(i), name: String(i), visible: true, opacity: 1, locked }));
  assert.equal(canDuplicatePanelLayer(layers, "0"), true);
  assert.equal(canDuplicatePanelLayer(layers, "1"), false);
  assert.equal(canRemovePanelLayer(layers, "0"), true);
  assert.equal(canRemovePanelLayer(layers, "1"), false);
  assert.equal(canRemovePanelLayer(layers.slice(0, 1), "0"), false);
  assert.equal(canDuplicatePanelLayer(Array.from({ length: MAX_DRAWING_LAYERS }, (_, i) => ({ ...layers[0], id: String(i), name: String(i), visible: true, opacity: 1, locked: false })), "0"), false);
  assert.equal(canRemovePanelLayer(layers, "missing"), false);
});

test("layer moves respect bounds and locked layers along the path", () => {
  const layers: PanelLayer[] = [false, true, false, false].map((locked, index) => ({
    id: String(index), name: String(index), visible: true, opacity: 1, locked,
  }));
  assert.equal(canMovePanelLayer(layers, 2, 3), true);
  assert.equal(canMovePanelLayer(layers, 3, 0), false);
  assert.equal(canMovePanelLayer(layers, 1, 2), false);
  assert.equal(canMovePanelLayer(layers, 0, -1), false);
  assert.equal(canMovePanelLayer(layers, 3, 4), false);
  assert.equal(canMovePanelLayer(layers, 2, 2), false);
});

test("drag moves require two distinct layers in the same unlocked range", () => {
  const layers: PanelLayer[] = [false, true, false, false].map((locked, i) => ({
    id: String(i), name: String(i), visible: true, opacity: 1, locked,
  }));
  assert.deepEqual(getPanelDragMove(layers, "3", "2"), { layerId: "3", index: 2 });
  for (const [source, target] of [[null, "2"], ["missing", "2"], ["3", "missing"], ["3", "3"], ["3", "0"], ["1", "2"]] as const)
    assert.equal(getPanelDragMove(layers, source, target), null);
});
