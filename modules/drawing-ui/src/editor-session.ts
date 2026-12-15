import { bindEditorDocument, type BindEditorDocumentOptions } from "./editor-document.ts";
import {
  bindEditorSurface,
  type BindEditorSurfaceOptions,
  type EditorSurfaceView,
} from "./editor-surface.ts";
import type { BindEditorHistoryOptions } from "./editor-history.ts";
import type { EditorDocumentOperation } from "./editor-document.ts";

export type BindEditorSessionOptions<T extends EditorDocumentOperation, View extends EditorSurfaceView> = {
  document: BindEditorDocumentOptions<T>;
  surface: Omit<BindEditorSurfaceOptions<View>, "history"> & {
    history: Omit<BindEditorHistoryOptions, "canUndo" | "canRedo">;
  };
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
  let destroyed = false;
  return {
    document,
    surface,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      try {
        document.destroy();
      } finally {
        surface.destroy();
      }
    },
  };
}
