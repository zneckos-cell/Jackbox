import { bindEditorColor, type BindEditorColorOptions } from "./editor-color.ts";
import { bindEditorTools, type BindEditorToolsOptions } from "./editor-tools.ts";
import { bindEditorToolSettings, type BindEditorToolSettingsOptions, type EditorToolSettings } from "./tool-settings.ts";
import type { ShortcutTool } from "./editor-shortcuts.ts";

export type EditorControlState = {
  tool: ShortcutTool;
  color: string;
  settings: EditorToolSettings;
};

export type BindEditorControlsOptions = {
  tools: Omit<BindEditorToolsOptions, "onChange">;
  color: Omit<BindEditorColorOptions, "onChange">;
  settings: Omit<BindEditorToolSettingsOptions, "onChange">;
  onChange(state: EditorControlState): void;
};

export function bindEditorControls(options: BindEditorControlsOptions) {
  let previousTool: ShortcutTool = "pen";
  const tools = bindEditorTools({ ...options.tools, onChange: () => notify() });
  const color = bindEditorColor({ ...options.color, onChange: () => notify() });
  const settings = bindEditorToolSettings({ ...options.settings, onChange: () => notify() });
  function getState(): EditorControlState {
    return { tool: tools.getTool(), color: color.getColor(), settings: settings.getSettings() };
  }
  function updateToolState() {
    const tool = tools.getTool();
    color.setDisabled(tool === "eraser");
    if (tool !== "picker") previousTool = tool === "eraser" ? "pen" : tool;
  }
  function notify() {
    updateToolState();
    options.onChange(getState());
  }
  updateToolState();
  return {
    getState,
    selectTool: tools.selectTool,
    setColor: color.setColor,
    returnFromPicker() {
      return tools.getTool() === "picker" && tools.selectTool(previousTool);
    },
    destroy() {
      tools.destroy();
      color.destroy();
      settings.destroy();
    },
  };
}
