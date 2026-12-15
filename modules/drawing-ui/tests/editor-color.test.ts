import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditorColor } from "../src/editor-color.ts";

function fixture(withRgb = false) {
  function input(value: string) {
    const attributes = new Map<string, string>();
    return Object.assign(new EventTarget(), {
      value, disabled: false, valueAsNumber: 0,
      setAttribute: (key: string, val: string) => attributes.set(key, val),
      removeAttribute: (key: string) => attributes.delete(key),
      getAttribute: (key: string) => attributes.get(key) ?? null,
    });
  }
  const color = input("#123456");
  const hex = input("");
  const alpha = input("100");
  const rgb = { red: input(""), green: input(""), blue: input("") };
  const palette = Object.assign(input(""), { options: [{ value: "" }, { value: "#FF0000ff" }] });
  const output = { value: "" };
  const changes: string[] = [];
  const binding = bindEditorColor({
    color: color as unknown as HTMLInputElement,
    hex: hex as unknown as HTMLInputElement,
    alpha: alpha as unknown as HTMLInputElement,
    alphaOutput: output as HTMLOutputElement,
    palette: palette as unknown as HTMLSelectElement,
    ...(withRgb ? { rgb: rgb as unknown as { red: HTMLInputElement; green: HTMLInputElement; blue: HTMLInputElement } } : {}),
    onChange: (value) => changes.push(value),
  });
  return { color, hex, alpha, rgb, palette, output, changes, binding };
}

test("D01 RGB channels validate on input and preserve alpha on commit", () => {
  const { rgb, binding, hex, changes, palette } = fixture(true);
  assert.deepEqual(Object.values(rgb).map((input) => input.value), ["18", "52", "86"]);
  binding.setColor("#1234567f");
  rgb.red.value = "256";
  rgb.red.dispatchEvent(new Event("input"));
  rgb.red.dispatchEvent(new Event("change"));
  assert.equal(rgb.red.getAttribute("aria-invalid"), "true");
  assert.equal(binding.getColor(), "#1234567f");
  rgb.red.value = "255";
  rgb.green.value = "0";
  rgb.blue.value = "32";
  rgb.red.dispatchEvent(new Event("input"));
  assert.equal(binding.getColor(), "#1234567f");
  rgb.red.dispatchEvent(new Event("change"));
  assert.equal(binding.getColor(), "#ff00207f");
  assert.equal(hex.value, "#ff00207f");
  binding.setColor("#abcdef80");
  assert.deepEqual(Object.values(rgb).map((input) => input.value), ["171", "205", "239"]);
  palette.value = "#FF0000ff";
  palette.dispatchEvent(new Event("change"));
  assert.deepEqual(Object.values(rgb).map((input) => input.value), ["255", "0", "0"]);
  binding.setDisabled(true);
  assert.ok(Object.values(rgb).every((input) => input.disabled));
  binding.destroy();
  rgb.red.value = "12";
  rgb.red.dispatchEvent(new Event("change"));
  assert.equal(changes.at(-1), "#ff0000ff");
});

test("D01 color controls preserve alpha and validate hex on commit", () => {
  const { color, hex, alpha, output, changes, binding } = fixture();
  assert.equal(binding.getColor(), "#123456ff");
  assert.ok(binding.setColor("#1234567F"));
  assert.equal(binding.getColor(), "#1234567f");
  assert.equal(output.value, "50%");
  color.value = "#abcdef";
  color.dispatchEvent(new Event("input"));
  assert.equal(binding.getColor(), "#abcdef7f");
  hex.value = "#bad";
  hex.dispatchEvent(new Event("input"));
  hex.dispatchEvent(new Event("change"));
  assert.equal(hex.getAttribute("aria-invalid"), "true");
  assert.equal(binding.getColor(), "#abcdef7f");
  hex.value = "#112233";
  hex.dispatchEvent(new Event("input"));
  hex.dispatchEvent(new Event("change"));
  assert.equal(binding.getColor(), "#1122337f");
  assert.equal(hex.getAttribute("aria-invalid"), null);
  alpha.valueAsNumber = 25;
  alpha.dispatchEvent(new Event("input"));
  assert.equal(binding.getColor(), "#11223340");
  assert.deepEqual(changes, ["#1234567f", "#abcdef7f", "#1122337f", "#11223340"]);
});

test("D01 palette, disabled state and disposal", () => {
  const { color, hex, alpha, palette, changes, binding } = fixture();
  palette.value = "#FF0000ff";
  palette.dispatchEvent(new Event("change"));
  assert.equal(binding.getColor(), "#ff0000ff");
  assert.equal(palette.value, "#FF0000ff");
  assert.equal(binding.setColor("invalid"), false);
  binding.setDisabled(true);
  assert.ok([color, hex, alpha, palette].every((input) => input.disabled));
  binding.setDisabled(false);
  assert.ok([color, hex, alpha, palette].every((input) => !input.disabled));
  binding.destroy();
  color.value = "#000000";
  color.dispatchEvent(new Event("input"));
  assert.deepEqual(changes, ["#ff0000ff"]);
});
