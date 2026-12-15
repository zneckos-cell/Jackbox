import type { ShortcutTool } from "./editor-shortcuts.ts";

const tools: Record<ShortcutTool, true> = {
  pen: true, brush: true, eraser: true, fill: true, picker: true,
  line: true, rectangle: true, ellipse: true, text: true,
};

export type BindEditorToolsOptions = {
  select: HTMLSelectElement;
  onChange(tool: ShortcutTool): void;
};

export function bindEditorTools({ select, onChange }: BindEditorToolsOptions) {
  function available(value: string): value is ShortcutTool {
    return Object.hasOwn(tools, value) && Array.from(select.options).some(
      (option) => option.value === value && !option.disabled,
    );
  }
  const first = Array.from(select.options).find((option) => available(option.value));
  if (!first) throw new RangeError("noAvailableTool");
  let selected: ShortcutTool = available(select.value) ? select.value : first.value as ShortcutTool;
  select.value = selected;

  function selectTool(tool: ShortcutTool) {
    if (!available(tool)) return false;
    select.value = tool;
    if (selected !== tool) {
      selected = tool;
      onChange(tool);
    }
    return true;
  }
  const changed: EventListener = () => {
    if (available(select.value)) selectTool(select.value);
    else select.value = selected;
  };
  select.addEventListener("change", changed);
  return {
    getTool: () => selected,
    selectTool,
    destroy: () => select.removeEventListener("change", changed),
  };
}
