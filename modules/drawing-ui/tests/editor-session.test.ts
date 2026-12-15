import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditorSession } from "../src/editor-session.ts";

type Operation = { kind: string; payload?: { last: boolean } };

function fixture() {
  const listeners = new Set<(operation: Operation) => void>();
  const port = {
    onCommittedOperation(listener: (operation: Operation) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
  const button = () => Object.assign(new EventTarget(), { disabled: false });
  const undo = button();
  const redo = button();
  let disposed = 0;
  const view = {
    getViewport: () => ({ zoom: 1, x: 0, y: 0 }),
    setViewport() {},
    refresh() {},
    dispose() { disposed++; },
  };
  return {
    port, undo, redo, view, listeners,
    disposed: () => disposed,
    emit(operation: Operation) { for (const listener of listeners) listener(operation); },
    history: {
      undoButton: undo as unknown as HTMLButtonElement,
      redoButton: redo as unknown as HTMLButtonElement,
      undo() {}, redo() {},
    },
  };
}

test("session restores history and updates controls for committed operations", () => {
  const f = fixture();
  const operations: Operation[] = [];
  let changes = 0;
  const session = bindEditorSession({
    document: {
      port: f.port, journal: [{ kind: "fill" }, { kind: "undo" }] as Operation[],
      onOperation: (operation) => operations.push(operation),
      onHistoryChange: () => { changes++; },
    },
    surface: { createView: () => f.view, history: f.history },
  });
  assert.equal(f.undo.disabled, true);
  assert.equal(f.redo.disabled, false);
  f.emit({ kind: "stroke", payload: { last: false } });
  assert.equal(changes, 0);
  f.emit({ kind: "stroke", payload: { last: true } });
  assert.equal(f.undo.disabled, false);
  assert.equal(f.redo.disabled, true);
  assert.equal(changes, 1);
  assert.equal(operations.length, 2);
  session.destroy();
  session.destroy();
  assert.equal(f.listeners.size, 0);
  assert.equal(f.disposed(), 1);
});

test("session disposes the surface when document subscription fails", () => {
  const f = fixture();
  assert.throws(() => bindEditorSession({
    document: { port: { onCommittedOperation() { throw Error("subscribe"); } } },
    surface: { createView: () => f.view, history: f.history },
  }), /subscribe/);
  assert.equal(f.disposed(), 1);
});

test("session owns optional controls and tool actions", () => {
  const f = fixture();
  const input = (value: string) => Object.assign(new EventTarget(), {
    value, valueAsNumber: Number(value), disabled: false, checked: false,
    setAttribute() {}, removeAttribute() {},
  });
  const select = Object.assign(input("pen"), {
    options: ["pen", "picker"].map((value) => ({ value, disabled: false })),
  });
  const color = input("#123456");
  const output = { value: "" } as HTMLOutputElement;
  const canvas = new EventTarget();
  let changes = 0, picks = 0;
  const session = bindEditorSession({
    document: { port: f.port },
    surface: { createView: () => f.view, history: f.history },
    controls: {
      tools: { select: select as unknown as HTMLSelectElement },
      color: {
        color: color as unknown as HTMLInputElement,
        hex: input("") as unknown as HTMLInputElement,
        alpha: input("100") as unknown as HTMLInputElement,
        alphaOutput: output,
        palette: Object.assign(input(""), { options: [] }) as unknown as HTMLSelectElement,
      },
      settings: {
        size: input("16") as unknown as HTMLInputElement, sizeOutput: output,
        tolerance: input("0") as unknown as HTMLInputElement, toleranceOutput: output,
        filled: input("0") as unknown as HTMLInputElement,
        textSize: input("72") as unknown as HTMLInputElement, textSizeOutput: output,
      },
      onChange: () => { changes++; },
    },
    toolActions: () => ({
      canvas: canvas as HTMLCanvasElement,
      getAction: () => "picker",
      clientToDocument: () => ({ x: 0.5, y: 0.5 }),
      onPick: () => { picks++; }, onText: () => true,
    }),
  });
  assert.equal(session.controls?.getState().color, "#123456ff");
  session.controls?.selectTool("picker");
  assert.equal(changes, 1);
  const pointer = () => canvas.dispatchEvent(Object.assign(new Event("pointerdown"), {
    isPrimary: true, button: 0, clientX: 1, clientY: 1,
  }));
  pointer();
  assert.equal(picks, 1);
  session.destroy();
  color.value = "#abcdef";
  color.dispatchEvent(new Event("input"));
  pointer();
  assert.equal(changes, 1);
  assert.equal(picks, 1);
  assert.equal(f.disposed(), 1);
});

test("session cleans up when optional tool action factory fails", () => {
  const f = fixture();
  assert.throws(() => bindEditorSession({
    document: { port: f.port },
    surface: { createView: () => f.view, history: f.history },
    toolActions() { throw Error("actions"); },
  }), /actions/);
  assert.equal(f.listeners.size, 0);
  assert.equal(f.disposed(), 1);
});
