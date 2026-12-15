import assert from "node:assert/strict";
import { test } from "node:test";
import { getMergePair, bindLayerMergeControls, type MergeState } from "../src/layer-merge-controls.ts";

const layer = (id: string) => ({ id, visible: true, locked: false, opacity: 1, blendMode: "normal" });
const state = (): MergeState => ({ supported: true, layers: [layer("bottom"), layer("top")], filters: [], activeId: "top" });

test("merge eligibility requires adjacent editable unfiltered normal layers", () => {
  assert.deepEqual(getMergePair(state()), { source: "top", destination: "bottom" });
  assert.equal(getMergePair({ ...state(), supported: false }), null);
  assert.equal(getMergePair({ ...state(), activeId: "bottom" }), null);
  assert.equal(getMergePair({ ...state(), activeId: "missing" }), null);
  assert.equal(getMergePair({ ...state(), filters: [{ target: "top" }] }), null);
  assert.ok(getMergePair({ ...state(), filters: [{ target: "composite" }] }));
  for (const patch of [{ visible: false }, { locked: true }, { opacity: 0.5 }, { blendMode: "multiply" }]) {
    for (const index of [0, 1]) {
      const layers = [layer("bottom"), layer("top")];
      layers[index] = { ...layer(index === 0 ? "bottom" : "top"), ...patch };
      assert.equal(getMergePair({ ...state(), layers }), null);
    }
  }
});

test("confirmation rechecks the pair and cancel and disposal do not merge", () => {
  function control() {
    const listeners = new Map<string, EventListener>();
    const node = {
      disabled: false, open: false, focus() {},
      showModal() { this.open = true; }, close() { this.open = false; },
      addEventListener(type: string, fn: EventListener) { listeners.set(type, fn); },
      removeEventListener(type: string) { listeners.delete(type); },
    };
    return { node, fire(type: string) { listeners.get(type)?.(new Event(type, { cancelable: true })); } };
  }
  const button = control(), dialog = control(), confirm = control(), cancel = control();
  let current = state();
  const commits: unknown[] = [];
  const binding = bindLayerMergeControls({
    button: button.node as unknown as HTMLButtonElement, dialog: dialog.node as unknown as HTMLDialogElement,
    confirm: confirm.node as unknown as HTMLButtonElement, cancel: cancel.node as unknown as HTMLButtonElement,
    getState: () => current, onMerge: (pair) => commits.push(pair),
  });
  button.fire("click"); assert.ok(dialog.node.open);
  cancel.fire("click"); assert.equal(dialog.node.open, false);
  button.fire("click"); current = { ...state(), activeId: "bottom" }; confirm.fire("click");
  assert.equal(commits.length, 0); assert.ok(button.node.disabled);
  current = state(); binding.refresh(); button.fire("click"); confirm.fire("click");
  assert.deepEqual(commits, [{ source: "top", destination: "bottom" }]);
  binding.destroy(); button.fire("click"); assert.equal(dialog.node.open, false);
});