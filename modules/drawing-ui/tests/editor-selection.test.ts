import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditorSelection, type EditorSelection } from "../src/editor-selection.ts";

function fixture() {
  const host = new EventTarget();
  const attributes = new Map<string, string>();
  const element = () => ({
    style: {}, setAttribute: (key: string, value: string) => attributes.set(key, value),
    append() {}, remove() {},
  });
  const document = { defaultView: host, createElementNS: element, body: { append() {} } };
  let capture: number | undefined;
  const canvas = Object.assign(new EventTarget(), {
    ownerDocument: document, width: 200, height: 100,
    focus() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 }),
    setPointerCapture(id: number) { capture = id; },
    hasPointerCapture(id: number) { return capture === id; },
    releasePointerCapture() { capture = undefined; },
  });
  let enabled = true;
  let last: EditorSelection | null = null;
  const binding = bindEditorSelection({
    canvas: canvas as unknown as HTMLCanvasElement, enabled: () => enabled,
    clientToDocument: (x, y) => x < 0 || y < 0 || x > 200 || y > 100 ? null : { x: x / 200, y: y / 100 },
    getViewport: () => ({ zoom: 1, x: 0, y: 0 }),
    onChange: (selection) => { last = selection; },
  });
  function pointer(type: string, x: number, y: number) {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y,
    });
    canvas.dispatchEvent(event);
    return event.defaultPrevented;
  }
  return { binding, pointer, attributes, last: () => last, enable: (value: boolean) => { enabled = value; }, capture: () => capture };
}

test("selection draws a dashed outline, moves and rotates without changing its source bounds", () => {
  const f = fixture();
  assert.equal(f.pointer("pointerdown", 20, 10), true);
  f.pointer("pointermove", 100, 60);
  f.pointer("pointerup", 100, 60);
  assert.equal(f.capture(), undefined);
  assert.equal(f.attributes.get("stroke-dasharray"), "4 3");
  const original = f.binding.getSelection();
  assert.ok(original);
  f.pointer("pointerdown", 50, 30);
  f.pointer("pointermove", 70, 40);
  f.pointer("pointerup", 70, 40);
  assert.ok(Math.abs((f.last()?.translation.x ?? 0) - 0.1) < 1e-9);
  assert.ok(Math.abs((f.last()?.translation.y ?? 0) - 0.1) < 1e-9);
  f.binding.setTransform({ translation: { x: 0, y: 0 }, degrees: 90 });
  assert.deepEqual(f.binding.getSelection()?.from, original.from);
  assert.equal(f.last()?.degrees, 90);
  f.binding.destroy();
});

test("cancel restores the previous selection and disabled input is untouched", () => {
  const f = fixture();
  f.pointer("pointerdown", 10, 10);
  f.pointer("pointerup", 60, 50);
  const before = f.binding.getSelection();
  f.pointer("pointerdown", 120, 70);
  f.pointer("pointercancel", 120, 70);
  assert.deepEqual(f.binding.getSelection(), before);
  f.enable(false);
  assert.equal(f.pointer("pointerdown", 30, 30), false);
  f.binding.setSelection(null);
  assert.equal(f.last(), null);
  f.binding.destroy();
});
