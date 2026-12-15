import { bindPenCanvas, createPenDocument } from "@jackbox/drawing-engine";
import { bindEditorSession, type BindEditorSessionOptions } from "@jackbox/drawing-ui/session";
import {
  DRAWING_ENGINE_VERSION,
  DrawingDocument,
  DrawingId,
  LayerId,
  type DrawingOperation,
} from "@jackbox/types/drawing";

export { encodeStudioProject, forkStudioProject, restoreStudioProject } from "./project-format.ts";
export { createStudioProjectStore, type StudioProjectInfo } from "./project-store.ts";

export type StudioSize = { width: number; height: number };
export type StudioOptions = StudioSize & { layerName: string };
export type StudioDocument = {
  initial: DrawingDocument;
  engine: ReturnType<typeof createPenDocument>;
  exportPNG: ReturnType<typeof createPenDocument>["exportPNG"];
};

// The existing drawing schema validates dimensions before allocating raster buffers.
export function createStudioDocument({ width, height, layerName }: StudioOptions): StudioDocument {
  const initial = DrawingDocument.parse({
    drawingId: DrawingId.parse(crypto.randomUUID()),
    width,
    height,
    formatVersion: 1,
    engineVersion: DRAWING_ENGINE_VERSION,
    revision: 0,
    background: "#ffffffff",
    orderedLayers: [{
      id: LayerId.parse(crypto.randomUUID()),
      name: layerName,
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: "normal",
    }],
    committedFilters: [],
  });
  const engine = createPenDocument(initial);
  return { initial, engine, exportPNG: () => engine.exportPNG() };
}

type StudioView = ReturnType<typeof bindPenCanvas>;
type SessionOptions = BindEditorSessionOptions<DrawingOperation, StudioView>;
export type StudioEditorOptions = Omit<SessionOptions, "document" | "surface"> & {
  document?: Omit<SessionOptions["document"], "port">;
  surface: Omit<SessionOptions["surface"], "createView">;
};

// The host supplies controls and callbacks; the session owns the canvas adapter.
export function bindStudioEditor(
  canvas: HTMLCanvasElement,
  studio: ReturnType<typeof createStudioDocument>,
  options: StudioEditorOptions,
) {
  return bindEditorSession({
    ...options,
    document: { ...options.document, port: studio.engine },
    surface: { ...options.surface, createView: () => bindPenCanvas(canvas, studio.engine) },
  });
}
