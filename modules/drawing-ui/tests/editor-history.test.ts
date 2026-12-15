import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditorHistory } from "../src/editor-history.ts";

function button() {
  return Object.assign(new EventTarget(), { disabled: false }) as unknown as HTMLButtonElement;
}

test("D03 history buttons follow availability and invoke only enabled actions", () => {
  const undoButton = button();
  const redoButton = button();
  const calls: string[] = [];
  const history = bindEditorHistory({
    undoButton,
    redoButton,
    undo: () => calls.push("undo"),
    redo: () => calls.push("redo"),
  });
  assert.equal(undoButton.disabled, true);
  assert.equal(redoButton.disabled, true);
  undoButton.dispatchEvent(new Event("click"));
  redoButton.dispatchEvent(new Event("click"));
  assert.deepEqual(calls, []);

  history.setAvailability({ canUndo: true, canRedo: false });
  assert.equal(undoButton.disabled, false);
  assert.equal(redoButton.disabled, true);
  undoButton.dispatchEvent(new Event("click"));
  redoButton.dispatchEvent(new Event("click"));
  history.setAvailability({ canUndo: false, canRedo: true });
  redoButton.dispatchEvent(new Event("click"));
  assert.deepEqual(calls, ["undo", "redo"]);
  history.destroy();
  redoButton.dispatchEvent(new Event("click"));
  assert.deepEqual(calls, ["undo", "redo"]);
});

test("D03 initial history availability is applied to both buttons", () => {
  const undoButton = button();
  const redoButton = button();
  const history = bindEditorHistory({ undoButton, redoButton, undo() {}, redo() {}, canUndo: true, canRedo: true });
  assert.equal(undoButton.disabled, false);
  assert.equal(redoButton.disabled, false);
  history.destroy();
});
