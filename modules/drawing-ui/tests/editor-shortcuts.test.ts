import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditorShortcuts, type ShortcutTool } from "../src/editor-shortcuts.ts";

type TestKey = Partial<KeyboardEvent> & { key: string; target?: EventTarget | null; prevented?: boolean };

function targetStub() {
  let listener: EventListener | undefined;
  const target = {
    addEventListener(type: string, value: EventListener) {
      assert.equal(type, "keydown");
      listener = value;
    },
    removeEventListener(type: string, value: EventListener) {
      assert.equal(type, "keydown");
      if (listener === value) listener = undefined;
    },
  } as unknown as Pick<Window, "addEventListener" | "removeEventListener">;
  return {
    target,
    dispatch(event: TestKey) {
      event.preventDefault = () => { event.prevented = true; };
      listener?.(event as unknown as Event);
      return event;
    },
  };
}

test("D01 editor shortcuts select each documented drawing tool", () => {
  const keyboard = targetStub();
  const selected: ShortcutTool[] = [];
  const controller = bindEditorShortcuts({
    target: keyboard.target,
    selectTool: (tool) => selected.push(tool),
    undo() {},
    redo() {},
  });
  const expected: [string, ShortcutTool][] = [
    ["p", "pen"], ["b", "brush"], ["e", "eraser"], ["g", "fill"], ["i", "picker"],
    ["l", "line"], ["r", "rectangle"], ["o", "ellipse"], ["t", "text"],
  ];
  for (const [key, tool] of expected) {
    const event = keyboard.dispatch({ key });
    assert.equal(event.prevented, true);
    assert.equal(selected.at(-1), tool);
  }
  assert.equal(selected.length, expected.length);
  controller.destroy();
  keyboard.dispatch({ key: "p" });
  assert.equal(selected.length, expected.length);
});

test("D01 undo and redo shortcuts support Control and Command without stealing editable input", () => {
  const keyboard = targetStub();
  let undos = 0, redos = 0, selected = 0;
  const controller = bindEditorShortcuts({ target: keyboard.target, selectTool: () => selected++, undo: () => undos++, redo: () => redos++ });
  for (const metaKey of [false, true]) {
    assert.equal(keyboard.dispatch({ key: "z", ctrlKey: !metaKey, metaKey }).prevented, true);
    assert.equal(keyboard.dispatch({ key: "z", ctrlKey: !metaKey, metaKey, shiftKey: true }).prevented, true);
    assert.equal(keyboard.dispatch({ key: "y", ctrlKey: !metaKey, metaKey }).prevented, true);
  }
  assert.equal(undos, 2);
  assert.equal(redos, 4);

  for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
    const event = keyboard.dispatch({ key: "z", ctrlKey: true, target: { tagName } as unknown as EventTarget });
    assert.equal(event.prevented, undefined);
  }
  const editable = keyboard.dispatch({ key: "p", target: { isContentEditable: true } as unknown as EventTarget });
  assert.equal(editable.prevented, undefined);
  assert.equal(selected, 0);
  controller.destroy();
});
