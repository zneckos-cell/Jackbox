import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditorControls, type EditorControlState } from "../src/editor-controls.ts";

test("composed controls preserve the previous tool when returning from the picker", () => {
  function input(value: string) {
    return Object.assign(new EventTarget(), {
      value, valueAsNumber: Number(value), checked: false, disabled: false,
      setAttribute() {}, removeAttribute() {},
    });
  }
  const select = Object.assign(input("pen"), {
    options: ["pen", "brush", "eraser", "picker"].map((value) => ({ value, disabled: false })),
  });
  const color = input("#123456");
  const hex = input("");
  const alpha = input("100");
  const palette = Object.assign(input(""), { options: [] });
  const size = input("16");
  const output = { value: "" } as HTMLOutputElement;
  const changes: EditorControlState[] = [];
  const binding = bindEditorControls({
    tools: { select: select as unknown as HTMLSelectElement },
    color: {
      color: color as unknown as HTMLInputElement, hex: hex as unknown as HTMLInputElement,
      alpha: alpha as unknown as HTMLInputElement, alphaOutput: output,
      palette: palette as unknown as HTMLSelectElement,
    },
    settings: {
      size: size as unknown as HTMLInputElement, sizeOutput: output,
      tolerance: input("0") as unknown as HTMLInputElement, toleranceOutput: output,
      filled: input("0") as unknown as HTMLInputElement,
      textSize: input("72") as unknown as HTMLInputElement, textSizeOutput: output,
    },
    onChange: (state) => changes.push(state),
  });
  assert.ok(binding.selectTool("brush"));
  assert.ok(binding.selectTool("picker"));
  assert.ok(binding.setColor("#abcdef80"));
  assert.ok(binding.returnFromPicker());
  assert.equal(binding.getState().tool, "brush");
  assert.equal(binding.getState().color, "#abcdef80");
  assert.ok(binding.selectTool("eraser"));
  assert.equal(color.disabled, true);
  binding.selectTool("picker");
  binding.returnFromPicker();
  assert.equal(binding.getState().tool, "pen");
  assert.equal(color.disabled, false);
  assert.equal(binding.returnFromPicker(), false);
  const count = changes.length;
  binding.destroy();
  size.dispatchEvent(new Event("input"));
  assert.equal(changes.length, count);
});
