import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditorSurface } from "../src/editor-surface.ts";

test("surface releases earlier bindings and view when viewport initialization fails", () => {
  const control = () => Object.assign(new EventTarget(), {
    value: "100", valueAsNumber: 100, disabled: false, hidden: false, textContent: "",
  });
  const undo = control(), redo = control(), modeButton = control(), panel = control();
  let disposals = 0, undos = 0;
  const button = () => control() as unknown as HTMLButtonElement;
  assert.throws(() => bindEditorSurface({
    createView: () => ({
      getViewport() { throw Error("viewport"); },
      setViewport() {}, refresh() {}, dispose() { disposals++; },
    }),
    history: {
      undoButton: undo as unknown as HTMLButtonElement,
      redoButton: redo as unknown as HTMLButtonElement,
      canUndo: true, undo() { undos++; }, redo() {},
    },
    mode: {
      button: modeButton as unknown as HTMLButtonElement,
      status: control() as unknown as HTMLElement,
      advancedPanels: [panel as unknown as HTMLElement],
      labels: { switchToSimple: "Simple", switchToAdvanced: "Advanced", simpleActive: "Simple", advancedActive: "Advanced" },
    },
    viewport: {
      zoom: control() as unknown as HTMLInputElement,
      output: control() as unknown as HTMLOutputElement,
      zoomIn: button(), zoomOut: button(), panUp: button(), panDown: button(),
      panLeft: button(), panRight: button(), reset: button(),
    },
  }), /viewport/);
  undo.dispatchEvent(new Event("click"));
  modeButton.dispatchEvent(new Event("click"));
  assert.equal(undos, 0);
  assert.equal(panel.hidden, true);
  assert.equal(disposals, 1);
});

test("surface shares viewport history and mode and disposes once", () => {
  const control = () => Object.assign(new EventTarget(), {
    value: "100", valueAsNumber: 100, disabled: false, hidden: false, textContent: "",
  });
  const button = () => control() as unknown as HTMLButtonElement;
  const undo = control();
  const redo = control();
  const modeButton = control();
  const panel = control();
  const zoom = control();
  const output = control();
  let undos = 0, renders = 0, disposals = 0;
  let current = { zoom: 1, x: 0, y: 0 };
  const surface = bindEditorSurface({
    createView: () => ({
      getViewport: () => current,
      setViewport: (next) => { current = next; },
      refresh: () => { renders++; },
      dispose: () => { disposals++; },
    }),
    history: {
      undoButton: undo as unknown as HTMLButtonElement,
      redoButton: redo as unknown as HTMLButtonElement,
      undo: () => { undos++; }, redo: () => {},
    },
    mode: {
      button: modeButton as unknown as HTMLButtonElement,
      status: control() as unknown as HTMLElement,
      advancedPanels: [panel as unknown as HTMLElement],
      labels: { switchToSimple: "Simple", switchToAdvanced: "Advanced", simpleActive: "Simple", advancedActive: "Advanced" },
    },
    viewport: {
      zoom: zoom as unknown as HTMLInputElement,
      output: output as unknown as HTMLOutputElement,
      zoomIn: button(), zoomOut: button(), panUp: button(), panDown: button(),
      panLeft: button(), panRight: button(), reset: button(),
    },
  });
  assert.equal(undo.disabled, true);
  surface.setAvailability({ canUndo: true, canRedo: false });
  undo.dispatchEvent(new Event("click"));
  assert.equal(undos, 1);
  modeButton.dispatchEvent(new Event("click"));
  assert.equal(surface.mode?.getMode(), "advanced");
  assert.equal(panel.hidden, false);
  current = { zoom: 2, x: 0, y: 0 };
  surface.refresh();
  assert.equal(output.value, "200%");
  assert.equal(renders, 1);
  surface.destroy();
  surface.destroy();
  undo.dispatchEvent(new Event("click"));
  surface.refresh();
  assert.equal(undos, 1);
  assert.equal(renders, 1);
  assert.equal(disposals, 1);
});
