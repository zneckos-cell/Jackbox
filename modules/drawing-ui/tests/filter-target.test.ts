import assert from "node:assert/strict";
import { test } from "node:test";
import { bindFilterTarget, filterTargetAvailability, type FilterTargetState } from "../src/filter-target.ts";

test("filter targets respect visibility, locks and version support", () => {
  const layers = [{ id: "a", visible: true, locked: false }, { id: "b", visible: true, locked: true }];
  assert.deepEqual(filterTargetAvailability({ supported: true, activeId: "a", layers }), { layer: true, composite: false });
  assert.deepEqual(filterTargetAvailability({ supported: true, activeId: "b", layers }), { layer: false, composite: false });
  layers[1] = { id: "b", visible: false, locked: true };
  assert.deepEqual(filterTargetAvailability({ supported: true, activeId: "a", layers }), { layer: true, composite: true });
  assert.deepEqual(filterTargetAvailability({ supported: false, activeId: "a", layers }), { layer: true, composite: false });
});

test("filter target selection falls back on lock and removes listeners", () => {
  const select = Object.assign(new EventTarget(), { value: "", disabled: false });
  const layerOption = { disabled: false };
  const compositeOption = { disabled: false };
  let state: FilterTargetState = { supported: true, activeId: "a", layers: [{ id: "a", visible: true, locked: false }] };
  const events: string[] = [];
  const binding = bindFilterTarget({
    select: select as unknown as HTMLSelectElement,
    layerOption: layerOption as HTMLOptionElement,
    compositeOption: compositeOption as HTMLOptionElement,
    getState: () => state,
    onChange: (target) => events.push(target),
  });
  assert.equal(select.value, "layer");
  select.value = "composite";
  select.dispatchEvent(new Event("change"));
  assert.equal(binding.getTarget(), "composite");
  state = { ...state, layers: [{ id: "a", visible: true, locked: true }] };
  binding.refresh();
  assert.equal(binding.getTarget(), "layer");
  assert.equal(select.disabled, true);
  assert.deepEqual(events, ["composite", "layer"]);
  binding.destroy();
  select.value = "composite";
  select.dispatchEvent(new Event("change"));
  assert.deepEqual(events, ["composite", "layer"]);
});
