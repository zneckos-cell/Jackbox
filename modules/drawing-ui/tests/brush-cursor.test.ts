import assert from "node:assert/strict";
import test from "node:test";
import { bindBrushCursor, brushCursorSize } from "../src/brush-cursor.ts";

const state = { documentWidth: 1000, documentHeight: 500, sizePx: 20, zoom: 2, enabled: true };
test("brush cursor follows document scale and zoom", () => {
  assert.deepEqual(brushCursorSize(state, { width: 500, height: 250 }), { width: 20, height: 20 });
  assert.deepEqual(brushCursorSize(state, { width: 500, height: 500 }), { width: 20, height: 40 });
  assert.equal(brushCursorSize({ ...state, enabled: false }, { width: 500, height: 250 }), null);
  assert.equal(brushCursorSize({ ...state, zoom: NaN }, { width: 500, height: 250 }), null);
});
test("brush cursor hides on leave and touch and removes listeners on disposal", () => {
  const overlay = { style: {} as Record<string, string>, setAttribute() {}, remove() {} };
  const host = new EventTarget();
  const canvas = Object.assign(new EventTarget(), {
    style: { cursor: "" },
    ownerDocument: { createElement: () => overlay, body: { append() {} }, defaultView: host },
    getBoundingClientRect: () => ({ left: 10, top: 10, right: 510, bottom: 260, width: 500, height: 250 }),
  });
  const binding = bindBrushCursor(canvas as unknown as HTMLCanvasElement, () => state);
  function move(type: string, pointerType: string) {
    const event = new Event(type);
    Object.defineProperties(event, { pointerType: { value: pointerType }, clientX: { value: 30 }, clientY: { value: 40 } });
    canvas.dispatchEvent(event);
  }
  move("pointermove", "mouse");
  assert.equal(overlay.style.display, "block");
  assert.equal(overlay.style.width, "20px");
  move("pointerleave", "mouse");
  assert.equal(overlay.style.display, "none");
  move("pointermove", "pen");
  move("pointermove", "touch");
  assert.equal(overlay.style.display, "none");
  binding.destroy();
  move("pointermove", "mouse");
  assert.equal(overlay.style.display, "none");
});
