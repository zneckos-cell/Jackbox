import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPanelLayout, type LayoutPanel } from "../src/panel-layout.ts";

test("panel layout moves adaptive groups, preserves simple access and restores focus", () => {
  const document = { activeElement: null as unknown };
  const make = (id: string) => ({
    id, hidden: false, ownerDocument: document,
    contains(target: unknown) { return target === this; },
    focus() { document.activeElement = this; },
  });
  const layer = make("layer"), tools = make("tools"), history = make("history"), marker = make("marker");
  const toggles = [make("lt"), make("tt"), make("ht")];
  const advancedOrder: unknown[] = [], toolbarOrder: unknown[] = [];
  const advanced = { append(node: unknown) { advancedOrder.push(node); } };
  const toolbar = { insertBefore(node: unknown, before: unknown) { assert.equal(before, marker); toolbarOrder.push(node); } };
  const panels = [
    { id: "layer", element: layer, toggle: toggles[0] },
    { id: "tools", element: tools, toggle: toggles[1], inSimpleToolbar: true },
    { id: "history", element: history, toggle: toggles[2], inSimpleToolbar: true },
  ] as unknown as LayoutPanel[];
  const options = { panels, order: ["history", "layer", "tools"], visibility: { tools: false, layer: false },
    advanced: advanced as unknown as HTMLElement, toolbar: toolbar as unknown as HTMLElement, toolbarBefore: marker as unknown as HTMLElement };
  document.activeElement = tools;
  applyPanelLayout({ ...options, mode: "simple" });
  assert.deepEqual(toolbarOrder, [history, tools]);
  assert.deepEqual(advancedOrder, [layer]);
  assert.equal(tools.hidden, false);
  assert.equal(layer.hidden, true);
  document.activeElement = tools;
  advancedOrder.length = 0;
  applyPanelLayout({ ...options, mode: "advanced" });
  assert.deepEqual(advancedOrder, [history, layer, tools]);
  assert.equal(tools.hidden, true);
  assert.equal(document.activeElement, toggles[1]);
});

test("panel layout rejects duplicate panel IDs", () => {
  const panel = { id: "same" } as LayoutPanel;
  assert.throws(() => applyPanelLayout({ panels: [panel, panel], order: [], visibility: {}, mode: "simple",
    advanced: {} as HTMLElement, toolbar: {} as HTMLElement, toolbarBefore: {} as HTMLElement }), /duplicatePanel/);
});
