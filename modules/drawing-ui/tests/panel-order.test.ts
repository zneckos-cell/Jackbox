import assert from "node:assert/strict";
import { test } from "node:test";
import { bindPanelOrder } from "../src/panel-order.ts";

function button() {
  const events = new Map<string, () => void>();
  const node = {
    disabled: false, focused: false,
    focus() { this.focused = true; },
    addEventListener(type: string, listener: () => void) { events.set(type, listener); },
    removeEventListener(type: string, listener: () => void) {
      if (events.get(type) === listener) events.delete(type);
    },
  };
  return {
    node, element: node as unknown as HTMLButtonElement,
    click() { if (!node.disabled) events.get("click")?.(); },
    listening: () => events.size,
  };
}
function fixture(initial?: unknown) {
  const layers = { up: button(), down: button() };
  const filters = { up: button(), down: button() };
  const reset = button();
  const changes: string[][] = [];
  const binding = bindPanelOrder({
    panels: [
      { id: "layers", up: layers.up.element, down: layers.down.element },
      { id: "filters", up: filters.up.element, down: filters.down.element },
    ],
    reset: reset.element, initial, onChange: (order) => changes.push(order),
  });
  return { layers, filters, reset, changes, binding };
}
test("validates saved order and appends missing panels", () => {
  const { binding, layers, filters } = fixture(["filters", "filters", "unknown", 1]);
  assert.deepEqual(binding.getOrder(), ["filters", "layers"]);
  assert.equal(filters.up.node.disabled, true);
  assert.equal(layers.down.node.disabled, true);
  const copy = binding.getOrder();
  copy.reverse();
  assert.deepEqual(binding.getOrder(), ["filters", "layers"]);
  binding.destroy();
});
test("moves, restores focus at boundaries and resets", () => {
  const { binding, layers, filters, reset, changes } = fixture();
  layers.down.click();
  assert.deepEqual(binding.getOrder(), ["filters", "layers"]);
  assert.equal(layers.up.node.focused, true);
  filters.down.click();
  assert.deepEqual(binding.getOrder(), ["layers", "filters"]);
  assert.equal(filters.up.node.focused, true);
  reset.click();
  assert.deepEqual(changes, [["filters", "layers"], ["layers", "filters"], ["layers", "filters"]]);
  binding.destroy();
  assert.equal(reset.listening(), 0);
  assert.equal(layers.down.listening(), 0);
});
test("rejects duplicate panel ids", () => {
  const control = button();
  const panel = { id: "layers", up: control.element, down: control.element };
  assert.throws(() => bindPanelOrder({ panels: [panel, panel], reset: control.element, onChange() {} }), /duplicatePanel/);
});
