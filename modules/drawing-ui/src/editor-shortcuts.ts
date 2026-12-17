export type ShortcutTool = "pen" | "brush" | "eraser" | "fill" | "picker" | "line" | "rectangle" | "ellipse" | "text";
export type ShortcutAction = "selection" | "zoom" | "layers";
export const paintShortcutKeys = {
  pen: "P", brush: "B", eraser: "E", fill: "G", picker: "I", line: "L", rectangle: "R",
  ellipse: "O", text: "T", selection: "M", zoom: "Z", layers: "F7",
} as const satisfies Record<ShortcutTool | ShortcutAction, string>;

export function paintShortcutTitle(label: string, key: keyof typeof paintShortcutKeys) {
  return `${label} (${paintShortcutKeys[key]})`;
}

export type BindEditorShortcutsOptions = {
  target: Pick<Window, "addEventListener" | "removeEventListener">;
  selectTool(tool: ShortcutTool): void;
  action?(action: ShortcutAction): void;
  action?(action: ShortcutAction): void;
  undo(): void;
  redo(): void;
  adjustSize?(direction: -1 | 1): void;
  shouldIgnore?(event: KeyboardEvent): boolean;
};

export type EditorShortcutsController = { destroy(): void };

const actionKeys = new Set<string>(["selection", "zoom", "layers"]);
const keyByShortcut = new Map(Object.entries(paintShortcutKeys).map(([name, key]) => [key.toLowerCase(), name as ShortcutTool | ShortcutAction]));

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

export function bindEditorShortcuts({ target, selectTool, action, undo, redo, adjustSize, shouldIgnore }: BindEditorShortcutsOptions): EditorShortcutsController {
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
    const tool = keyByShortcut.get(key);
    if (!tool) return;
    if (actionKeys.has(tool)) {
      if (!action || event.repeat) return;
      event.preventDefault();
      action(tool as ShortcutAction);
      return;
    }
    event.preventDefault();
    selectTool(tool as ShortcutTool);
  };

  target.addEventListener("keydown", onKeyDown);
  return { destroy: () => target.removeEventListener("keydown", onKeyDown) };
}
