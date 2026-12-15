import { bindEditorDocument, type BindEditorDocumentOptions } from "./editor-document.ts";
import {
  bindEditorSurface,
  type BindEditorSurfaceOptions,
  type EditorSurfaceView,
} from "./editor-surface.ts";
import type { BindEditorHistoryOptions } from "./editor-history.ts";
import type { EditorDocumentOperation } from "./editor-document.ts";
import { bindEditorControls, type BindEditorControlsOptions } from "./editor-controls.ts";
import { bindEditorToolActions, type BindEditorToolActionsOptions } from "./tool-actions.ts";

export type BindEditorSessionOptions<T extends EditorDocumentOperation, View extends EditorSurfaceView> = {
  document: BindEditorDocumentOptions<T>;
  surface: Omit<BindEditorSurfaceOptions<View>, "history"> & {
    history: Omit<BindEditorHistoryOptions, "canUndo" | "canRedo">;
  };
  controls?: BindEditorControlsOptions;
  toolActions?(view: View): BindEditorToolActionsOptions;
};

// The host supplies the document port and canvas adapter. No document is copied.
export function bindEditorSession<T extends EditorDocumentOperation, View extends EditorSurfaceView>(
  options: BindEditorSessionOptions<T, View>,
) {
  const surface = bindEditorSurface(options.surface);
  const document = (() => {
    try {
      return bindEditorDocument({
        ...options.document,
        onHistoryChange(history, operation) {
          surface.setAvailability(history);
          options.document.onHistoryChange?.(history, operation);
        },
      });
    } catch (error) {
      surface.destroy();
      throw error;
    }
  })();
  surface.setAvailability(document.getHistory());
  let controls: ReturnType<typeof bindEditorControls> | undefined;
  let toolActions: ReturnType<typeof bindEditorToolActions> | undefined;
  try {
    controls = options.controls ? bindEditorControls(options.controls) : undefined;
    toolActions = options.toolActions ? bindEditorToolActions(options.toolActions(surface.view)) : undefined;
  } catch (error) {
    try {
      controls?.destroy();
    } finally {
      try {
        document.destroy();
      } finally {
        surface.destroy();
      }
    }
    throw error;
  }
  let destroyed = false;
  return {
    document,
    surface,
    controls,
    toolActions,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      try {
        toolActions?.destroy();
      } finally {
        try {
          controls?.destroy();
        } finally {
          try {
            document.destroy();
          } finally {
            surface.destroy();
          }
        }
      }
    },
  };
}
