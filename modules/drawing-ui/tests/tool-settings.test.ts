import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditorToolSettings, type EditorToolSettings } from "../src/tool-settings.ts";

test("tool settings update outputs and report normalized values until disposed", () => {
  const input = (value: string) => Object.assign(new EventTarget(), { value, valueAsNumber: Number(value), checked: false });
  const size = input("16");
  const tolerance = input("25");
  const filled = input("0");
  const textSize = input("72");
  const sizeOutput = { value: "" };
  const toleranceOutput = { value: "" };
  const textSizeOutput = { value: "" };
  const changes: EditorToolSettings[] = [];
  const binding = bindEditorToolSettings({
    size: size as unknown as HTMLInputElement,
    tolerance: tolerance as unknown as HTMLInputElement,
    filled: filled as unknown as HTMLInputElement,
    textSize: textSize as unknown as HTMLInputElement,
    sizeOutput: sizeOutput as HTMLOutputElement,
    toleranceOutput: toleranceOutput as HTMLOutputElement,
    textSizeOutput: textSizeOutput as HTMLOutputElement,
    onChange: (settings) => changes.push(settings),
  });
  assert.deepEqual(binding.getSettings(), { sizePx: 16, tolerance: 0.25, filled: false, textSizePx: 72 });
  assert.deepEqual([sizeOutput.value, toleranceOutput.value, textSizeOutput.value], ["16", "25%", "72"]);
  tolerance.value = "50";
  tolerance.valueAsNumber = 50;
  tolerance.dispatchEvent(new Event("input"));
  assert.equal(toleranceOutput.value, "50%");
  assert.equal(changes[0]?.tolerance, 0.5);
  filled.checked = true;
  filled.dispatchEvent(new Event("input"));
  assert.equal(changes[1]?.filled, true);
  binding.destroy();
  size.dispatchEvent(new Event("input"));
  assert.equal(changes.length, 2);
});
