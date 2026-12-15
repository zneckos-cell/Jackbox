import assert from "node:assert/strict";
import { test } from "node:test";
import { bindCanvasPan } from "../src/canvas-pan.ts";

function fixture() {
  const host = new EventTarget();
  const canvas = Object.assign(new EventTarget(), {
    ownerDocument: { defaultView: host },
    getBoundingClientRect: () => ({ width: 200, height: 100 }),
  });
  let captured: number | undefined;
  const wrapper = Object.assign(new EventTarget(), {
    setPointerCapture(id: number) { captured = id; },
    hasPointerCapture(id: number) { return captured === id; },
    releasePointerCapture() { captured = undefined; },
  });
  let state = { zoom: 2, x: 0.25, y: 0.25 };
  let changes = 0;
  const binding = bindCanvasPan({
    canvas: canvas as unknown as HTMLCanvasElement,
    wrapper: wrapper as unknown as HTMLElement,
    viewport: { getViewport: () => ({ ...state }), setViewport: (next) => { state = next; } },
    onChange: () => { changes++; },
  });
  function key(type: string, code: string, extra = {}) {
    const event = Object.assign(new Event(type, { cancelable: true }), { code, ...extra });
    canvas.dispatchEvent(event);
    return event.defaultPrevented;
  }
  function pointer(type: string, extra = {}) {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      pointerId: 1, isPrimary: true, button: 0, clientX: 100, clientY: 50, ...extra,
    });
    Object.defineProperty(event, "target", { value: canvas });
    wrapper.dispatchEvent(event);
    return event.defaultPrevented;
  }
  return { host, canvas, wrapper, binding, key, pointer, state: () => state, captured: () => captured, changes: () => changes };
}

test("Space drag pans within bounds and leaves ordinary input alone", () => {
  const f = fixture();
  assert.equal(f.pointer("pointerdown"), false);
  assert.equal(f.key("keydown", "Space", { ctrlKey: true }), false);
  assert.equal(f.key("keydown", "Space"), true);
  assert.equal(f.pointer("pointerdown", { isPrimary: false }), false);
  assert.equal(f.pointer("pointerdown"), true);
  assert.equal(f.captured(), 1);
  f.pointer("pointermove", { clientX: 140, clientY: 70 });
  assert.deepEqual(f.state(), { zoom: 2, x: 0.15, y: 0.15 });
  f.pointer("pointermove", { clientX: 1000, clientY: 1000 });
  assert.deepEqual(f.state(), { zoom: 2, x: 0, y: 0 });
  f.pointer("pointerup");
  assert.equal(f.captured(), undefined);
  f.key("keyup", "Space");
  assert.equal(f.pointer("pointerdown"), false);
  assert.equal(f.changes(), 2);
  f.binding.destroy();
});

test("blur, cancel, Escape and disposal release capture", () => {
  const f = fixture();
  for (const stop of [
    () => f.host.dispatchEvent(new Event("blur")),
    () => f.canvas.dispatchEvent(new Event("blur")),
    () => f.pointer("pointercancel"),
    () => f.pointer("lostpointercapture"),
    () => f.key("keydown", "Escape"),
    () => f.binding.destroy(),
  ]) {
    f.key("keydown", "Space");
    f.pointer("pointerdown");
    assert.equal(f.captured(), 1);
    stop();
    assert.equal(f.captured(), undefined);
  }
  assert.equal(f.key("keydown", "Space"), false);
});
