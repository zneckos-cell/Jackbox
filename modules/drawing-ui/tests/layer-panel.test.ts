import assert from "node:assert/strict";
import { test } from "node:test";
import { canMovePanelLayer, type PanelLayer } from "../src/layer-panel.ts";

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
