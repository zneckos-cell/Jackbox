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
