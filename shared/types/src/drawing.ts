import { z } from "zod";
import { DrawingId, id, LayerId, OperationId, plainText, Revision, Timestamp } from "./primitives.ts";

export { DrawingId, LayerId, OperationId };
export const FORMAT_VERSION = 1;
export const DRAWING_ENGINE_VERSION = "0.16.0";
export const MAX_OPERATION_BYTES = 64 * 1024;
export const MAX_DRAWING_LAYERS = 10;
const formatVersion = z.literal(FORMAT_VERSION);
const color = z.string().regex(/^#[0-9a-f]{8}$/i);
const unit = z.number().min(0).max(1);
const dimension = z.int().min(1).max(4096);
const blendMode = z.enum(["normal", "multiply", "screen", "overlay"]);
const preset = z.enum(["grayscale", "sepia", "invert", "blur", "vivid", "contrast", "neon", "pixelate"]);
const target = z.union([LayerId, z.literal("composite")]);
const filter = z.strictObject({ target, preset, intensity: unit });

export const LayerMeta = z.strictObject({
  id: LayerId,
  name: plainText(64),
  visible: z.boolean(),
  locked: z.boolean(),
  opacity: unit,
  blendMode,
  ownerContributionId: id<"ContributionId">().optional(),
});
export type LayerMeta = z.infer<typeof LayerMeta>;

export const DrawingDocument = z
  .strictObject({
    drawingId: DrawingId,
    formatVersion,
    engineVersion: z.enum(["0.1.0", "0.2.0", "0.3.0", "0.4.0", "0.5.0", "0.6.0", "0.7.0", "0.8.0", "0.9.0", "0.10.0", "0.11.0", "0.12.0", "0.13.0", "0.14.0", "0.15.0", DRAWING_ENGINE_VERSION]),
    width: dimension,
    height: dimension,
    background: color,
    revision: Revision,
    orderedLayers: z.array(LayerMeta).min(1).max(MAX_DRAWING_LAYERS),
    committedFilters: z.array(filter).max(64),
  })
  .refine((doc) => {
    const ids = new Set(doc.orderedLayers.map((layer) => layer.id));
    return (
      doc.width * doc.height <= 4096 * 2160 &&
      ids.size === doc.orderedLayers.length &&
      (doc.engineVersion === "0.6.0" || doc.engineVersion === "0.7.0" || doc.engineVersion === "0.8.0" || doc.engineVersion === "0.9.0" || doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION || doc.orderedLayers.every((layer) => layer.blendMode === "normal")) &&
      doc.committedFilters.every((f) => (f.target === "composite" ? doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION : ids.has(f.target)) &&
        (f.preset !== "sepia" || doc.engineVersion === "0.3.0" || doc.engineVersion === "0.4.0" || doc.engineVersion === "0.5.0" || doc.engineVersion === "0.6.0" || doc.engineVersion === "0.7.0" || doc.engineVersion === "0.8.0" || doc.engineVersion === "0.9.0" || doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION) &&
        (f.preset !== "contrast" || doc.engineVersion === "0.4.0" || doc.engineVersion === "0.5.0" || doc.engineVersion === "0.6.0" || doc.engineVersion === "0.7.0" || doc.engineVersion === "0.8.0" || doc.engineVersion === "0.9.0" || doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION) &&
        (f.preset !== "vivid" || doc.engineVersion === "0.7.0" || doc.engineVersion === "0.8.0" || doc.engineVersion === "0.9.0" || doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION) &&
        (f.preset !== "pixelate" || doc.engineVersion === "0.8.0" || doc.engineVersion === "0.9.0" || doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION) &&
        (f.preset !== "blur" || doc.engineVersion === "0.9.0" || doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION) &&
        (f.preset !== "neon" || doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION))
    );
  });
export type DrawingDocument = z.infer<typeof DrawingDocument>;

const point = z.strictObject({ x: unit, y: unit, pressure: unit });
const brush = z.strictObject({
  layerId: LayerId,
  tool: z.enum(["pen", "brush", "eraser"]),
  color,
  sizePx: z.int().min(1).max(100),
});
const points = z.array(point).min(1).max(512);
const op = { formatVersion, drawingId: DrawingId, opId: OperationId, baseRevision: Revision };
const layer = { layerId: LayerId };

// A transient segment never changes the committed document revision.
export const PreviewSegment = z.strictObject({
  ...op,
  sequence: Revision,
  ...brush.shape,
  points: points.max(64),
});
export type PreviewSegment = z.infer<typeof PreviewSegment>;

const change = <K extends string, P extends z.ZodRawShape>(kind: K, fields: P) =>
  z.strictObject({ ...op, kind: z.literal(kind), payload: z.strictObject(fields) });

export const DrawingOperation = z
  .discriminatedUnion("kind", [
    change("stroke", { ...brush.shape, points, strokeId: OperationId, last: z.boolean() }),
    change("fill", { ...layer, at: point, color, tolerance: unit }),
    change("shape", {
      ...layer,
      shape: z.enum(["line", "rectangle", "ellipse"]),
      start: point,
      end: point,
      color,
      sizePx: brush.shape.sizePx,
      filled: z.boolean(),
    }),
    change("text", {
      ...layer,
      at: point,
      text: plainText(256),
      sizePx: z.int().min(1).max(256),
      color,
      font: z.literal("default"),
    }),
    change("layerCreate", { id: LayerId, name: plainText(64) }),
    change("layerRemove", layer),
    change("layerDuplicate", { ...layer, newLayerId: LayerId }),
    change("layerReorder", { ...layer, index: z.int().min(0).max(MAX_DRAWING_LAYERS - 1) }),
    change("layerRename", { ...layer, name: plainText(64) }),
    change("layerVisibility", { ...layer, visible: z.boolean() }),
    change("layerLock", { ...layer, locked: z.boolean() }),
    change("layerOpacity", { ...layer, opacity: unit }),
    change("layerMerge", { ...layer, into: LayerId }),
    change("layerFlatten", { id: LayerId, name: plainText(64) }),
    change("layerBlend", { ...layer, blendMode }),
    change("layerTransform", {
      ...layer,
      center: point,
      degrees: z.number().min(-360).max(360),
      scale: z.number().min(0.01).max(10),
      translation: z.strictObject({ x: z.number().min(-1).max(1), y: z.number().min(-1).max(1) }).optional(),
    }),
    change("filterApply", filter.shape),
    change("filterRemove", { index: z.int().min(0).max(63) }),
    change("undo", { targetOpId: OperationId }),
    change("redo", { targetOpId: OperationId }),
    change("clear", { target }),
    change("selectionTransform", {
      ...layer, from: point, to: point,
      degrees: z.number().min(-360).max(360),
      translation: z.strictObject({ x: z.number().min(-1).max(1), y: z.number().min(-1).max(1) }),
      mode: z.enum(["move", "delete", "copy"]),
      newLayerId: LayerId.optional(), name: plainText(64).optional(),
    }),
    change("pasteInternalPatch", { ...layer, sourceLayerId: LayerId, from: point, to: point, at: point }),
  ])
  .refine((op) => op.kind !== "selectionTransform" || (op.payload.mode === "copy"
    ? op.payload.newLayerId !== undefined && op.payload.name !== undefined
    : op.payload.newLayerId === undefined && op.payload.name === undefined))
  .refine((value) => new TextEncoder().encode(JSON.stringify(value)).length <= MAX_OPERATION_BYTES);
export type DrawingOperation = z.infer<typeof DrawingOperation>;

// Reject oversized bytes before decoding and before allocating a JSON tree.
export function parseOperation(bytes: Uint8Array): DrawingOperation {
  if (bytes.byteLength > MAX_OPERATION_BYTES) throw new RangeError("operationTooLarge");
  const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  return DrawingOperation.parse(JSON.parse(json));
}

export const CommittedOperation = z
  .strictObject({
    operation: DrawingOperation,
    resultingRevision: Revision,
  })
  .refine((entry) => entry.resultingRevision === entry.operation.baseRevision + 1);
export type CommittedOperation = z.infer<typeof CommittedOperation>;

export const DrawingSnapshot = z.strictObject({
  drawingId: DrawingId,
  documentVersion: formatVersion,
  revision: Revision,
  contentHash: z.string().regex(/^[a-f0-9]{64}$/),
  bytesRef: id<"BytesRef">(),
  byteLength: z
    .int()
    .min(1)
    .max(64 * 1024 * 1024),
  createdAt: Timestamp,
});
export type DrawingSnapshot = z.infer<typeof DrawingSnapshot>;

export const FrozenDrawingRef = z.strictObject({
  drawingId: DrawingId,
  revision: Revision,
  finalImageRef: id<"ImageRef">(),
  documentRef: id<"BytesRef">().optional(),
  status: z.literal("frozen"),
});
export type FrozenDrawingRef = z.infer<typeof FrozenDrawingRef>;

export type DrawingResult<T = void> =
  | { ok: true; value: T }
  | { ok: false; code: "locked" | "invalidOperation" | "revisionGap" | "quota" | "unsupportedVersion" };
export type Unsubscribe = () => void;
export interface DrawingViewer {
  getDocumentMeta(): DrawingDocument;
  loadDocument(snapshot: DrawingSnapshot, bytes: Uint8Array): Promise<DrawingResult>;
  replay(entry: CommittedOperation): DrawingResult;
  showPreview(segment: PreviewSegment): void;
  setViewport(view: { zoom: number; x: number; y: number }): void;
  resizeViewport(width: number, height: number, pixelRatio: number): void;
  render(target: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D): void;
}
export interface DrawingEngine extends DrawingViewer {
  createDocument(options: {
    drawingId: DrawingId;
    width: number;
    height: number;
    background: string;
  }): DrawingResult;
  setTool(
    tool: z.infer<typeof brush> | { tool: "fill" | "line" | "rectangle" | "ellipse" | "text" | "eyedropper" },
  ): DrawingResult;
  input(event: {
    kind: "down" | "move" | "up" | "cancel";
    pointerId: number;
    point: z.infer<typeof point>;
  }): DrawingResult;
  applyOperation(operation: DrawingOperation): DrawingResult;
  undo(): DrawingResult;
  redo(): DrawingResult;
  exportPNG(): Promise<DrawingResult<Uint8Array>>;
  exportProject(): Promise<DrawingResult<Uint8Array>>;
  createSnapshot(): Promise<DrawingResult<{ snapshot: DrawingSnapshot; bytes: Uint8Array }>>;
  onCommittedOperation(listener: (op: DrawingOperation) => void): Unsubscribe;
  onPreviewSegment(listener: (segment: PreviewSegment) => void): Unsubscribe;
}
