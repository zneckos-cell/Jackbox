import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditorTools } from "../src/editor-tools.ts";
import type { ShortcutTool } from "../src/editor-shortcuts.ts";

function selectStub(values: string[], value: string) {
  return Object.assign(new EventTarget(), {
    options: values.map((entry) => ({ value: entry, disabled: false })),
    value,
  }) as unknown as HTMLSelectElement;
}

test("D01 tool selection shares native and programmatic changes", () => {
  const select = selectStub(["pen", "brush", "fill"], "pen");
  const changes: ShortcutTool[] = [];
  const tools = bindEditorTools({ select, onChange: (tool) => changes.push(tool) });
  assert.equal(tools.getTool(), "pen");
  select.value = "brush";
  select.dispatchEvent(new Event("change"));
  assert.equal(tools.getTool(), "brush");
  assert.equal(tools.selectTool("fill"), true);
  assert.equal(select.value, "fill");
  assert.equal(tools.selectTool("fill"), true);
  assert.deepEqual(changes, ["brush", "fill"]);
  tools.destroy();
  select.value = "pen";
  select.dispatchEvent(new Event("change"));
  assert.deepEqual(changes, ["brush", "fill"]);
});

test("D01 invalid or unavailable tools preserve the previous selection", () => {
  const select = selectStub(["invalid", "pen", "brush"], "invalid");
  const changes: ShortcutTool[] = [];
  const tools = bindEditorTools({ select, onChange: (tool) => changes.push(tool) });
  assert.equal(select.value, "pen");
  assert.equal(tools.selectTool("fill"), false);
  select.value = "invalid";
  select.dispatchEvent(new Event("change"));
  assert.equal(select.value, "pen");
  assert.deepEqual(changes, []);
  tools.destroy();
  assert.throws(() => bindEditorTools({ select: selectStub(["invalid"], "invalid"), onChange() {} }), /noAvailableTool/);
});
