import assert from "node:assert/strict";
import { test } from "node:test";
import { bindPanelSize, parsePanelSize, panelSizes } from "../src/panel-size.ts";

function control() {
  const listeners = new Map<string, EventListener>();
  const node = {
    value: "",
    addEventListener(type: string, listener: EventListener) { listeners.set(type, listener); },
    removeEventListener(type: string, listener: EventListener) {
      if (listeners.get(type) === listener) listeners.delete(type);
    },
  };
  return { node, fire(type: string) { listeners.get(type)?.(new Event(type)); } };
}

test("panel size accepts only known values", () => {
  for (const size of panelSizes) assert.equal(parsePanelSize(size), size);
  for (const value of [undefined, null, 1, {}, "1000px", "WIDE"])
    assert.equal(parsePanelSize(value), "normal");
});

test("native selection, reset and disposal notify only on changes", () => {
  const select = control(), reset = control();
  const changes: string[] = [];
  const binding = bindPanelSize({
    select: select.node as unknown as HTMLSelectElement,
    reset: reset.node as unknown as HTMLButtonElement,
    initial: "wide", onChange: (size) => changes.push(size),
  });
  assert.equal(select.node.value, "wide");
  select.node.value = "compact";
  select.fire("change");
  select.fire("change");
  assert.equal(binding.getSize(), "compact");
  reset.fire("click");
  assert.equal(select.node.value, "normal");
  binding.setSize("invalid");
  assert.deepEqual(changes, ["compact", "normal"]);
  binding.destroy();
  select.node.value = "wide";
  select.fire("change");
  assert.equal(binding.getSize(), "normal");
});
