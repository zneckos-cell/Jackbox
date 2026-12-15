export type ShortcutTool = "pen" | "brush" | "eraser" | "fill" | "picker" | "line" | "rectangle" | "ellipse" | "text";

export type BindEditorShortcutsOptions = {
  target: Pick<Window, "addEventListener" | "removeEventListener">;
  selectTool(tool: ShortcutTool): void;
  undo(): void;
  redo(): void;
  adjustSize?(direction: -1 | 1): void;
  shouldIgnore?(event: KeyboardEvent): boolean;
};

export type EditorShortcutsController = { destroy(): void };

const toolByKey: Readonly<Record<string, ShortcutTool>> = {
  p: "pen",
  b: "brush",
  e: "eraser",
  g: "fill",
  i: "picker",
  l: "line",
  r: "rectangle",
  o: "ellipse",
  t: "text",
};

function editingTarget(target: EventTarget | null) {
  if (!target || typeof target !== "object") return false;
  const element = target as {
    tagName?: string;
    isContentEditable?: boolean;
    closest?: (selectors: string) => unknown;
  };
  if (["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName?.toUpperCase() ?? "")) return true;
  if (element.isContentEditable) return true;
  return Boolean(element.closest?.('[contenteditable]:not([contenteditable="false"]), [role="textbox"]'));
}

export function bindEditorShortcuts({ target, selectTool, undo, redo, adjustSize, shouldIgnore }: BindEditorShortcutsOptions): EditorShortcutsController {
  const onKeyDown: EventListener = (rawEvent) => {
    const event = rawEvent as KeyboardEvent;
    if (event.defaultPrevented || event.isComposing || editingTarget(event.target) || shouldIgnore?.(event)) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      if (key !== "z" && key !== "y") return;
      event.preventDefault();
      if (key === "y" || event.shiftKey) redo();
      else undo();
      return;
    }
    if (!event.ctrlKey && !event.metaKey && !event.altKey && adjustSize) {
      const direction = key === "+" ? 1 : (key === "-" || key === "−") && !event.shiftKey ? -1 : null;
      if (direction !== null) {
        event.preventDefault();
        adjustSize(direction);
        return;
      }
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const tool = toolByKey[key];
    if (!tool) return;
    event.preventDefault();
    selectTool(tool);
  };

  target.addEventListener("keydown", onKeyDown);
  return { destroy: () => target.removeEventListener("keydown", onKeyDown) };
}
