import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditorDocument, type EditorDocumentHistory } from "../src/editor-document.ts";

type Operation = { kind: string; payload?: { last?: boolean } };

function createPort() {
  const listeners = new Set<(operation: Operation) => void>();
  return {
    onCommittedOperation(listener: (operation: Operation) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    emit(operation: Operation) {
      for (const listener of listeners) listener(operation);
    },
  };
}

test("layer duplication and removal each create an undo unit", () => {
  const port = createPort();
  const document = bindEditorDocument({ port });
  port.emit({ kind: "layerDuplicate" });
  port.emit({ kind: "layerRemove" });
  assert.deepEqual(document.getHistory(), { applied: 2, reverted: 0, canUndo: true, canRedo: false });
  port.emit({ kind: "undo" });
  assert.deepEqual(document.getHistory(), { applied: 1, reverted: 1, canUndo: true, canRedo: true });
  port.emit({ kind: "redo" });
  assert.equal(document.getHistory().applied, 2);
  document.destroy();
});

test("filter removal and layer appearance operations track undo and redo", () => {
  const port = createPort();
  const document = bindEditorDocument({ port });
  for (const kind of ["filterRemove", "layerBlend", "layerTransform", "layerMerge"]) port.emit({ kind });
  assert.equal(document.getHistory().applied, 4);
  port.emit({ kind: "undo" });
  assert.deepEqual(document.getHistory(), { applied: 3, reverted: 1, canUndo: true, canRedo: true });
  port.emit({ kind: "redo" });
  assert.equal(document.getHistory().applied, 4);
  document.destroy();
});

test("journal initializes history and partial strokes are forwarded without adding undo units", () => {
  const port = createPort();
  const operations: Operation[] = [];
  const histories: EditorDocumentHistory[] = [];
  const document = bindEditorDocument({
    port,
    journal: [{ kind: "fill" }, { kind: "undo" }],
    onOperation: (operation) => operations.push(operation),
    onHistoryChange: (history) => histories.push(history),
  });
  assert.deepEqual(document.getHistory(), { applied: 0, reverted: 1, canUndo: false, canRedo: true });
  const partial = { kind: "stroke", payload: { last: false } };
  port.emit(partial);
  assert.deepEqual(operations, [partial]);
  assert.equal(histories.length, 0);
  port.emit({ kind: "stroke", payload: { last: true } });
  assert.deepEqual(document.getHistory(), { applied: 1, reverted: 0, canUndo: true, canRedo: false });
  port.emit({ kind: "undo" });
  assert.equal(histories.at(-1)?.canRedo, true);
  port.emit({ kind: "redo" });
  assert.equal(histories.at(-1)?.canUndo, true);
  document.destroy();
  document.destroy();
  port.emit({ kind: "text" });
  assert.equal(operations.length, 4);
});

test("a new binding can reuse the same port after disposal", () => {
  const port = createPort();
  let first = 0;
  const previous = bindEditorDocument({ port, onOperation: () => { first++; } });
  previous.destroy();
  const next = bindEditorDocument({ port, journal: [{ kind: "text" }] });
  port.emit({ kind: "shape" });
  assert.equal(first, 0);
  assert.equal(next.getHistory().applied, 2);
  next.destroy();
});
