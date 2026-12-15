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
  let history: ReturnType<typeof bindEditorHistory> | undefined;
  let mode: ReturnType<typeof bindEditorMode> | undefined;
  let viewport: ReturnType<typeof bindEditorViewport> | undefined;
  try {
    history = bindEditorHistory(options.history);
    mode = options.mode ? bindEditorMode(options.mode) : undefined;
    viewport = options.viewport ? bindEditorViewport({ ...options.viewport, viewport: view }) : undefined;
  } catch (error) {
    try {
      viewport?.destroy();
    } finally {
      try {
        mode?.destroy();
      } finally {
        try {
          history?.destroy();
        } finally {
          view.dispose();
        }
      }
    }
    throw error;
  }
  const boundHistory = history;
  let disposed = false;
  return {
    view,
    history: boundHistory,
    mode,
    viewport,
    setAvailability(availability: HistoryAvailability) {
      if (!disposed) boundHistory.setAvailability(availability);
    },
    refresh() {
      if (disposed) return;
      view.refresh();
      viewport?.refresh();
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      try {
        viewport?.destroy();
      } finally {
        try {
          mode?.destroy();
        } finally {
          try {
            boundHistory.destroy();
          } finally {
            view.dispose();
          }
        }
      }
    },
  };
}
