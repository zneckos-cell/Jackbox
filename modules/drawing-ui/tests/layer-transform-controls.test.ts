import assert from "node:assert/strict";
import { test } from "node:test";
import { bindLayerTransformControls, parseLayerTransform } from "../src/layer-transform-controls.ts";

test("layer transform validates normalized center and contract bounds", () => {
  const values = { x: "0", y: "1", degrees: "-360", scale: "0.01" };
  assert.deepEqual(parseLayerTransform(values), { center: { x: 0, y: 1 }, degrees: -360, scale: 0.01 });
  assert.ok(parseLayerTransform({ ...values, degrees: "360", scale: "10" }));
  for (const patch of [{ x: "" }, { y: "2" }, { degrees: "361" }, { scale: "0" }, { scale: "Infinity" }])
    assert.equal(parseLayerTransform({ ...values, ...patch }), null);
});

test("only valid confirmation commits and cancel and disposal do not commit", () => {
  function control() {
    const listeners = new Map<string, EventListener>();
    const node = {
      value: "", setAttribute() {}, removeAttribute() {}, focus() {},
      addEventListener(type: string, fn: EventListener) { listeners.set(type, fn); },
      removeEventListener(type: string) { listeners.delete(type); },
    };
    return { node, fire(type: string) { listeners.get(type)?.(new Event(type, { cancelable: true })); } };
  }
  const form = control(), x = control(), y = control(), degrees = control(), scale = control(), cancel = control();
  const commits: unknown[] = [];
  let cancelled = 0;
  const binding = bindLayerTransformControls({
    form: form.node as unknown as HTMLFormElement,
    x: x.node as unknown as HTMLInputElement, y: y.node as unknown as HTMLInputElement,
    degrees: degrees.node as unknown as HTMLInputElement, scale: scale.node as unknown as HTMLInputElement,
    cancel: cancel.node as unknown as HTMLButtonElement,
    onConfirm: (value) => commits.push(value), onCancel: () => { cancelled++; },
  });
  assert.equal(scale.node.value, "1");
  scale.node.value = "0";
  form.fire("submit");
  cancel.fire("click");
  assert.equal(commits.length, 0);
  assert.equal(cancelled, 1);
  scale.node.value = "2";
  form.fire("submit");
  assert.deepEqual(commits, [{ center: { x: 0.5, y: 0.5 }, degrees: 0, scale: 2 }]);
  binding.destroy();
  form.fire("submit");
  assert.equal(commits.length, 1);
});

test("layer translation validates paired offsets and preserves legacy input", () => {
  const values = { x: "0.5", y: "0.5", degrees: "90", scale: "2" };
  assert.deepEqual(parseLayerTransform(values), { center: { x: 0.5, y: 0.5 }, degrees: 90, scale: 2 });
  assert.deepEqual(parseLayerTransform({ ...values, offsetX: "-1", offsetY: "1" }), {
    center: { x: 0.5, y: 0.5 }, degrees: 90, scale: 2, offset: { x: -1, y: 1 },
  });
  for (const patch of [{ offsetX: "0" }, { offsetX: "", offsetY: "0" },
    { offsetX: "1.01", offsetY: "0" }, { offsetX: "0", offsetY: "-1.01" }])
    assert.equal(parseLayerTransform({ ...values, ...patch }), null);
});
