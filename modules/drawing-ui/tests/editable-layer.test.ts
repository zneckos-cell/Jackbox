import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditableLayer, getEditableLayerState } from "../src/editable-layer.ts";

test("only visible unlocked layers can be selected and ten layers block creation", () => {
  const layers = [
    { id: "a", visible: true, locked: false },
    { id: "b", visible: false, locked: false },
    { id: "c", visible: true, locked: true },
  ];
  assert.deepEqual(getEditableLayerState(layers, "a"), { kind: "ready" });
  assert.deepEqual(getEditableLayerState(layers, "b"), { kind: "select", layerId: "a" });
  assert.deepEqual(getEditableLayerState(layers.slice(1), "b"), { kind: "create" });
  const full = Array.from({ length: 10 }, (_, i) => ({ id: String(i), visible: false, locked: true }));
  assert.deepEqual(getEditableLayerState(full, "0"), { kind: "blocked" });
});

test("refresh is read only and actions recheck current layers", () => {
  const listeners = new Map<string, () => void>();
  const action = {
    hidden: false, disabled: false, textContent: "",
    addEventListener(type: string, fn: () => void) { listeners.set(type, fn); },
    removeEventListener(type: string) { listeners.delete(type); },
  };
  const container = { hidden: false }, status = { textContent: "" };
  let layers = [{ id: "a", visible: false, locked: true }];
  let active = "a", created = 0;
  const controller = bindEditableLayer({
    container: container as HTMLElement, status: status as HTMLElement, action: action as unknown as HTMLButtonElement,
    labels: { select: "select", create: "create", blocked: "blocked", selectAction: "choose", createAction: "new" },
    getLayers: () => layers, getActiveId: () => active,
    onSelect(id) { active = id; }, onCreate() { created++; },
  });
  assert.equal(status.textContent, "create");
  controller.refresh();
  assert.equal(created, 0);
  layers = [...layers, { id: "b", visible: true, locked: false }];
  listeners.get("click")?.();
  assert.equal(active, "b");
  assert.equal(created, 0);
  assert.equal(container.hidden, true);
  layers = [];
  controller.refresh();
  listeners.get("click")?.();
  assert.equal(created, 1);
  controller.destroy();
  assert.equal(listeners.size, 0);
});
