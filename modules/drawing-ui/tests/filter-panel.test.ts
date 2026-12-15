import assert from "node:assert/strict";
import { test } from "node:test";
import { bindFilterPanel } from "../src/filter-panel.ts";

test("filter panel renders availability and forwards events until disposed", () => {
  const control = () => Object.assign(new EventTarget(), {
    value: "", valueAsNumber: 0, textContent: "", disabled: false, focus() {},
  });
  const preset = control();
  preset.value = "grayscale";
  const intensity = control();
  intensity.value = "25";
  intensity.valueAsNumber = 25;
  const intensityOutput = control();
  const preview = control();
  const original = control();
  const apply = control();
  const status = control();
  const events: string[] = [];
  const binding = bindFilterPanel({
    preset: preset as unknown as HTMLSelectElement,
    intensity: intensity as unknown as HTMLInputElement,
    intensityOutput: intensityOutput as unknown as HTMLOutputElement,
    preview: preview as unknown as HTMLButtonElement,
    original: original as unknown as HTMLButtonElement,
    apply: apply as unknown as HTMLButtonElement,
    status: status as unknown as HTMLElement,
    onPresetChange: () => events.push("preset"),
    onIntensityChange: () => events.push("intensity"),
    onPreview: () => events.push("preview"),
    onOriginal: () => events.push("original"),
    onApply: () => events.push("apply"),
  });
  assert.equal(binding.getPreset(), "grayscale");
  for (const value of ["invert", "grayscale", "sepia", "contrast", "vivid", "pixelate", "blur", "neon"] as const) {
    preset.value = value;
    assert.equal(binding.getPreset(), value);
  }
  preset.value = "unknown";
  assert.equal(binding.getPreset(), "invert");
  assert.equal(binding.getIntensity(), 0.25);
  assert.equal(intensityOutput.value, "25%");
  binding.render({ available: false, previewActive: false, statusText: "Locked" });
  assert.ok([intensity, preview, original, apply].every((item) => item.disabled));
  assert.equal(status.textContent, "Locked");
  binding.render({ available: true, previewActive: true, statusText: "Preview" });
  assert.ok([intensity, preview, original, apply].every((item) => !item.disabled));
  intensity.value = "50";
  intensity.dispatchEvent(new Event("input"));
  assert.equal(intensityOutput.textContent, "50%");
  preset.dispatchEvent(new Event("change"));
  for (const button of [preview, original, apply]) button.dispatchEvent(new Event("click"));
  assert.deepEqual(events, ["intensity", "preset", "preview", "original", "apply"]);
  binding.destroy();
  preview.dispatchEvent(new Event("click"));
  assert.equal(events.length, 5);
});
