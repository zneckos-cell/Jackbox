import assert from "node:assert/strict";
import { test } from "node:test";
import { bindPanelPreferences, setPanelVisibility } from "../src/panel-preferences.ts";

function control() {
  const events = new Map<string, EventListener>();
  const node = {
    checked: false,
    addEventListener(type: string, listener: EventListener) { events.set(type, listener); },
    removeEventListener(type: string, listener: EventListener) {
      if (events.get(type) === listener) events.delete(type);
    },
  };
  return { node, fire(type: string) { events.get(type)?.(new Event(type)); } };
}

test("restores only known boolean preferences and resets to defaults", () => {
  const toggle = control(), reset = control();
  const changes: Record<string, boolean>[] = [];
  const controller = bindPanelPreferences({
    panels: [{ id: "layers", toggle: toggle.node as unknown as HTMLInputElement }],
    reset: reset.node as unknown as HTMLButtonElement,
    initial: { layers: false, unknown: false }, onChange: (value) => changes.push(value),
  });
  assert.equal(toggle.node.checked, false);
  assert.deepEqual(controller.getVisibility(), { layers: false });
  reset.fire("click");
  assert.equal(toggle.node.checked, true);
  assert.deepEqual(changes, [{ layers: true }]);
  controller.destroy();
  reset.fire("click");
  assert.equal(changes.length, 1);
});

test("changes remain local and cleanup removes listeners", () => {
  const toggle = control(), reset = control();
  const controller = bindPanelPreferences({
    panels: [{ id: "layers", toggle: toggle.node as unknown as HTMLInputElement }],
    reset: reset.node as unknown as HTMLButtonElement, initial: { layers: "false" },
  });
  assert.equal(toggle.node.checked, true);
  toggle.node.checked = false;
  toggle.fire("change");
  assert.deepEqual(controller.getVisibility(), { layers: false });
  controller.destroy();
  toggle.node.checked = true;
  toggle.fire("change");
  assert.deepEqual(controller.getVisibility(), { layers: false });
});

test("duplicate panel ids are rejected", () => {
  const toggle = control();
  const entry = { id: "layers", toggle: toggle.node as unknown as HTMLInputElement };
  assert.throws(() => bindPanelPreferences({ panels: [entry, entry], reset: toggle.node as unknown as HTMLButtonElement }), /duplicatePanel/);
});

test("hiding a focused panel moves focus before hiding", () => {
  const child = {};
  const panel = { hidden: false, ownerDocument: { activeElement: child }, contains: (node: unknown) => node === child };
  let focused = false;
  const fallback = { focus() { assert.equal(panel.hidden, false); focused = true; } };
  setPanelVisibility(panel as unknown as HTMLElement, false, fallback as unknown as HTMLElement);
  assert.equal(focused, true);
  assert.equal(panel.hidden, true);
  setPanelVisibility(panel as unknown as HTMLElement, true, fallback as unknown as HTMLElement);
  assert.equal(panel.hidden, false);
});
