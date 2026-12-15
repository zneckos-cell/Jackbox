import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditorMode, type EditorModeLabels } from "../src/editor-mode.ts";

const english: EditorModeLabels = {
  switchToSimple: "Simple mode",
  switchToAdvanced: "Advanced mode",
  simpleActive: "Simple mode is active.",
  advancedActive: "Advanced mode is active.",
};

function buttonStub() {
  let click: EventListener | undefined;
  const element = {
    textContent: "",
    addEventListener(type: string, listener: EventListener) {
      assert.equal(type, "click");
      click = listener;
    },
    removeEventListener(type: string, listener: EventListener) {
      assert.equal(type, "click");
      if (click === listener) click = undefined;
    },
  } as unknown as HTMLButtonElement;
  return {
    element,
    activate() {
      click?.(new Event("click"));
    },
  };
}

test("D02 starts simple, toggles advanced panels and refreshes localized labels", () => {
  const button = buttonStub();
  const status = { textContent: "" } as HTMLElement;
  const layerPanel = { hidden: false } as HTMLElement;
  const filterPanel = { hidden: false } as HTMLElement;
  const controller = bindEditorMode({
    button: button.element,
    status,
    advancedPanels: [layerPanel, filterPanel],
    labels: english,
  });

  assert.equal(controller.getMode(), "simple");
  assert.equal(button.element.textContent, "Advanced mode");
  assert.equal(status.textContent, "Simple mode is active.");
  assert.equal(layerPanel.hidden, true);
  assert.equal(filterPanel.hidden, true);

  button.activate();
  assert.equal(controller.getMode(), "advanced");
  assert.equal(button.element.textContent, "Simple mode");
  assert.equal(status.textContent, "Advanced mode is active.");
  assert.equal(layerPanel.hidden, false);
  assert.equal(filterPanel.hidden, false);

  controller.setLabels({
    switchToSimple: "Enkelt läge",
    switchToAdvanced: "Avancerat läge",
    simpleActive: "Enkelt läge är aktivt.",
    advancedActive: "Avancerat läge är aktivt.",
  });
  assert.equal(button.element.textContent, "Enkelt läge");
  assert.equal(status.textContent, "Avancerat läge är aktivt.");

  controller.setMode("simple");
  assert.equal(controller.getMode(), "simple");
  assert.equal(layerPanel.hidden, true);
  assert.equal(filterPanel.hidden, true);
  controller.destroy();
  button.activate();
  assert.equal(controller.getMode(), "simple");
});
