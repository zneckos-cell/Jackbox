import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditorToolActions, type EditorActionPoint } from "../src/tool-actions.ts";

test("special tools intercept primary pointers and leave normal drawing alone", () => {
  const canvas = new EventTarget();
  let action: "text" | "picker" | null = null;
  const picks: EditorActionPoint[] = [];
  const texts: EditorActionPoint[] = [];
  let valid = false;
  const binding = bindEditorToolActions({
    canvas: canvas as HTMLCanvasElement,
    getAction: () => action,
    clientToDocument: (x, y) => x < 0 ? null : { x: x / 100, y: y / 100 },
    onPick: (point) => picks.push(point),
    onText: (point) => { texts.push(point); return valid; },
  });
  let drawingEvents = 0;
  canvas.addEventListener("pointerdown", () => { drawingEvents++; });
  function pointer(isPrimary = true, button = 0, clientX = 25) {
    const event = Object.assign(new Event("pointerdown", { cancelable: true }), {
      isPrimary, button, clientX, clientY: 50,
    });
    canvas.dispatchEvent(event);
    return event;
  }
  pointer();
  assert.equal(drawingEvents, 1);
  assert.equal(picks.length + texts.length, 0);
  action = "picker";
  pointer(false);
  pointer(true, 1);
  pointer(true, 0, -1);
  assert.equal(picks.length, 0);
  pointer();
  assert.deepEqual(picks, [{ x: 0.25, y: 0.5, pressure: 1 }]);
  action = "text";
  assert.equal(pointer().defaultPrevented, true);
  valid = true;
  assert.equal(pointer().defaultPrevented, false);
  assert.equal(texts.length, 2);
  assert.equal(drawingEvents, 1);
  binding.destroy();
  pointer();
  assert.equal(texts.length, 2);
  assert.equal(drawingEvents, 2);
});
