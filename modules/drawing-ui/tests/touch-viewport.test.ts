import assert from "node:assert/strict";
import test from "node:test";
import { bindTouchViewport, pinchViewport } from "../src/touch-viewport.ts";

const rect = { left: 0, top: 0, width: 100, height: 100 };
test("pinch anchors the midpoint, pans and clamps zoom", () => {
  assert.deepEqual(pinchViewport({ zoom: 2, x: 0.25, y: 0.25 }, [{ x: 40, y: 50 }, { x: 60, y: 50 }], [{ x: 30, y: 50 }, { x: 70, y: 50 }], rect), { zoom: 4, x: 0.375, y: 0.375 });
  assert.deepEqual(pinchViewport({ zoom: 1, x: 0, y: 0 }, [{ x: 20, y: 50 }, { x: 80, y: 50 }], [{ x: 40, y: 50 }, { x: 60, y: 50 }], rect), { zoom: 1, x: 0, y: 0 });
});

test("touch gesture cancels stroke and drains remaining pointers", () => {
  const wrapper = new EventTarget();
  const captures = new Set<number>();
  Object.assign(wrapper, {
    setPointerCapture: (id: number) => captures.add(id),
    hasPointerCapture: (id: number) => captures.has(id),
    releasePointerCapture: (id: number) => captures.delete(id),
  });
  const canvas = { getBoundingClientRect: () => rect };
  let view = { zoom: 1, x: 0, y: 0 };
  let cancelled = 0;
  let changes = 0;
  const controller = bindTouchViewport({
    wrapper: wrapper as unknown as HTMLElement, canvas: canvas as unknown as HTMLCanvasElement,
    viewport: { getViewport: () => view, setViewport: (next) => { view = next; } },
    cancelStroke: () => { cancelled++; }, onChange: () => { changes++; },
  });
  function fire(type: string, id: number, x: number) {
    const event = new Event(type, { cancelable: true });
    Object.defineProperties(event, {
      target: { value: canvas }, pointerType: { value: "touch" }, pointerId: { value: id },
      clientX: { value: x }, clientY: { value: 50 },
    });
    wrapper.dispatchEvent(event);
    return event.defaultPrevented;
  }
  assert.equal(fire("pointerdown", 1, 40), false);
  assert.equal(fire("pointerdown", 2, 60), true);
  assert.equal(cancelled, 1);
  assert.equal(fire("pointermove", 2, 80), true);
  assert.equal(view.zoom, 2);
  assert.equal(changes, 1);
  assert.equal(fire("pointercancel", 2, 80), true);
  assert.equal(fire("pointermove", 1, 45), true);
  assert.equal(fire("pointerup", 1, 45), true);
  assert.equal(captures.size, 0);
  assert.equal(fire("pointerdown", 3, 50), false);
  controller.destroy();
  assert.equal(fire("pointerdown", 4, 60), false);
});
