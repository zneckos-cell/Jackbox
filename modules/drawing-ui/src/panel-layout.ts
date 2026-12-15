import { setPanelVisibility, type PanelVisibility } from "./panel-preferences.ts";

export type LayoutPanel = {
  id: string;
  element: HTMLElement;
  toggle: HTMLElement;
  inSimpleToolbar?: boolean;
};

// The host owns mode, preferences, and any preview cancellation.
export function applyPanelLayout(options: {
  panels: readonly LayoutPanel[];
  order: readonly string[];
  visibility: PanelVisibility;
  mode: "simple" | "advanced";
  advanced: HTMLElement;
  toolbar: HTMLElement;
  toolbarBefore: HTMLElement;
}) {
  const { panels, order, visibility, mode, advanced, toolbar, toolbarBefore } = options;
  const byId = new Map(panels.map((panel) => [panel.id, panel]));
  if (byId.size !== panels.length) throw Error("duplicatePanel");
  const ordered = [...new Set([...order, ...panels.map(({ id }) => id)])]
    .map((id) => byId.get(id)).filter((panel): panel is LayoutPanel => Boolean(panel));
  for (const panel of ordered) {
    if (mode === "simple" && panel.inSimpleToolbar) toolbar.insertBefore(panel.element, toolbarBefore);
    else advanced.append(panel.element);
    setPanelVisibility(panel.element, (mode === "simple" && Boolean(panel.inSimpleToolbar)) || visibility[panel.id] !== false, panel.toggle);
  }
}
