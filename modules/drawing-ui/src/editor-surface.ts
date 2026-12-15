import { bindEditorHistory, type BindEditorHistoryOptions, type HistoryAvailability } from "./editor-history.ts";
import { bindEditorMode, type BindEditorModeOptions } from "./editor-mode.ts";
import { bindEditorViewport, type BindEditorViewportOptions, type EditorViewportPort } from "./editor-viewport.ts";

export type EditorSurfaceView = EditorViewportPort & {
  refresh(): void;
  dispose(): void;
};

export type BindEditorSurfaceOptions<View extends EditorSurfaceView> = {
  createView(): View;
  history: BindEditorHistoryOptions;
  mode?: BindEditorModeOptions;
  viewport?: Omit<BindEditorViewportOptions, "viewport">;
};

// The host supplies the canvas adapter and owns the document and its operations.
export function bindEditorSurface<View extends EditorSurfaceView>(options: BindEditorSurfaceOptions<View>) {
  const view = options.createView();
  const history = bindEditorHistory(options.history);
  const mode = options.mode ? bindEditorMode(options.mode) : undefined;
  const viewport = options.viewport ? bindEditorViewport({ ...options.viewport, viewport: view }) : undefined;
  let disposed = false;
  return {
    view,
    history,
    mode,
    viewport,
    setAvailability(availability: HistoryAvailability) {
      if (!disposed) history.setAvailability(availability);
    },
    refresh() {
      if (disposed) return;
      view.refresh();
      viewport?.refresh();
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      viewport?.destroy();
      mode?.destroy();
      history.destroy();
      view.dispose();
    },
  };
}
