import assert from "node:assert/strict";
import { test } from "node:test";
import { bindFilterRemoval } from "../src/filter-removal.ts";

test("filter removal preserves global indices and returns focus after refresh", () => {
  let focused = "";
  const select = Object.assign(new EventTarget(), {
    value: "", disabled: false,
    ownerDocument: { createElement: () => ({ value: "", textContent: "" }) },
    replaceChildren(..._nodes: unknown[]) {},
    focus() { focused = "select"; },
  });
  const remove = Object.assign(new EventTarget(), { disabled: false });
  const fallback = { focus() { focused = "fallback"; } };
  const removed: number[] = [];
  const binding = bindFilterRemoval({
    select: select as unknown as HTMLSelectElement,
    remove: remove as unknown as HTMLButtonElement,
    focusFallback: fallback as HTMLElement,
    onRemove(index) {
      removed.push(index);
      binding.refresh([]);
    },
  });
  assert.equal(remove.disabled, true);
  binding.refresh([{ index: 4, label: "A" }, { index: 9, label: "B" }]);
  select.value = "9";
  select.dispatchEvent(new Event("change"));
  assert.equal(remove.disabled, false);
  remove.dispatchEvent(new Event("click"));
  assert.deepEqual(removed, [9]);
  assert.equal(focused, "fallback");
  assert.equal(remove.disabled, true);
  binding.refresh([{ index: 4, label: "Ny" }], false);
  assert.equal(select.disabled, true);
  remove.dispatchEvent(new Event("click"));
  assert.deepEqual(removed, [9]);
  binding.destroy();
});
