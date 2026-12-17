import {
  CommittedOperation,
  DRAWING_ENGINE_VERSION,
  MAX_DRAWING_LAYERS,
  DrawingDocument,
  DrawingOperation,
  type LayerId,
  OperationId,
  PreviewSegment,
  type DrawingEngine,
  type DrawingResult,
} from "@jackbox/types/drawing";
import { Raster, type Stroke, type Point, type RasterBounds } from "./raster.ts";
import { channelTable, type FilterOperation } from "./filters/invert.ts";
import { UniformBlend } from "./filters/uniform-blend.ts";
import { renderText } from "./tools/text/render.ts";
export { supportsText } from "./tools/text/font.ts";
export { createJournalSnapshot, createJournalViewer } from "./storage/viewer.ts";
import { renderShape } from "./tools/shapes/render.ts";

type PenDocument = Pick<
  DrawingEngine,
  "getDocumentMeta" | "render" | "applyOperation" | "onCommittedOperation" | "replay" | "undo" | "redo" | "exportPNG"
  | "onPreviewSegment" | "showPreview"
> & {
  previewFilter(payload: FilterOperation["payload"]): DrawingResult;
  cancelFilterPreview(): void;
  previewSelection(payload: Pick<Extract<DrawingOperation, { kind: "selectionTransform" }>["payload"], "layerId" | "from" | "to" | "degrees" | "translation">): DrawingResult;
  cancelSelectionPreview(): void;
  clearPreviews(): void;
  applyTrustedOperation(op: DrawingOperation): DrawingResult;
  commitFilter(): DrawingResult;
  getActiveLayer(): LayerId;
  getLocalStrokeDraft(): DrawingOperation[] | null;
  getLocalInputDraft(): DrawingOperation[] | null;
  selectLayer(layerId: LayerId): DrawingResult;
  sampleColor(point: { x: number; y: number; pressure?: number }, source?: "composite" | "activeLayer"): string;
  clear(): DrawingResult;
  input(event: Parameters<DrawingEngine["input"]>[0] & { shiftKey?: boolean }): DrawingResult;
  setTool(tool: Style | Parameters<DrawingEngine["setTool"]>[0]): DrawingResult;
};
type Mark = Extract<DrawingOperation, { kind: "shape" | "fill" | "text" | "clear" }>;
type Shape = Extract<Mark, { kind: "shape" }>["payload"];
type Fill = Extract<Mark, { kind: "fill" }>["payload"];
type LayerOperation = Extract<
  DrawingOperation,
  { kind: "pasteInternalPatch" | "selectionTransform" | "layerFlatten" | "layerMerge" | "layerTransform" | "layerCreate" | "layerDuplicate" | "layerRemove" | "layerVisibility" | "layerLock" | "layerOpacity" | "layerBlend" | "layerReorder" | "layerRename" }
>;
type Group = { id: OperationId; stroke: Stroke } | { id: OperationId; mark: Mark } | { id: OperationId; operation: LayerOperation | FilterOperation | Extract<DrawingOperation, { kind: "filterRemove" }> };
type StrokeStyle = Pick<Stroke, "tool" | "color" | "sizePx" | "layerId">;
type ShapeStyle = Pick<Shape, "layerId" | "color" | "sizePx" | "filled"> & { tool: Shape["shape"] };
type FillStyle = Pick<Fill, "layerId" | "color" | "tolerance"> & { tool: "fill" };
type Style = StrokeStyle | ShapeStyle | FillStyle;
type Drag = { pointerId: number; start: Point; points: Point[]; preview?: Shape; previewId?: OperationId; sequence?: number };
const invalid: DrawingResult = { ok: false, code: "invalidOperation" };
const ok: DrawingResult = { ok: true, value: undefined };
const nextId = () => OperationId.parse(crypto.randomUUID());

function constrainEnd(start: Point, end: Point, tool: Shape["shape"], width: number, height: number) {
  const w = Math.max(1, width - 1);
  const h = Math.max(1, height - 1);
  let dx = (end.x - start.x) * w;
  let dy = (end.y - start.y) * h;
  if (tool === "line") {
    const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    const length = Math.hypot(dx, dy);
    dx = length * Math.cos(angle);
    dy = length * Math.sin(angle);
  } else {
    const length = Math.max(Math.abs(dx), Math.abs(dy));
    dx = dx < 0 ? -length : length;
    dy = dy < 0 ? -length : length;
  }
  const x = dx / w;
  const y = dy / h;
  const limit = (at: number, delta: number) => (delta > 0 ? (1 - at) / delta : delta < 0 ? -at / delta : 1);
  const scale = Math.min(1, limit(start.x, x), limit(start.y, y));
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  return { ...end, x: clamp(start.x + scale * x), y: clamp(start.y + scale * y) };
}

export function createPenDocument(initial: DrawingDocument): PenDocument {
  const doc = DrawingDocument.parse(initial);
  const [layer] = doc.orderedLayers;
  if (
    !layer ||
    doc.revision !== 0 ||
    doc.orderedLayers.length < 1 ||
    doc.committedFilters.length ||
    doc.orderedLayers.some((entry) => entry.opacity !== 1 || entry.blendMode !== "normal")
  )
    throw new Error("invalidOperation");
  const initialLayers = structuredClone(doc.orderedLayers);
  const initialBackground = doc.background;
  const rasters = new Map<LayerId, Raster>();
  const compositeRaster = new Raster(doc.width, doc.height, doc.background);
  if (doc.orderedLayers.length === 1) {
    const onlyLayer = doc.orderedLayers[0];
    if (onlyLayer) rasters.set(onlyLayer.id, new Raster(doc.width, doc.height, doc.background));
  }
  const covered = new Uint8Array(doc.width * doc.height);
  let previewRaster: Raster | undefined;
  let selectionPreview: { layerId: LayerId; raster: Raster; composite: Raster } | undefined;
  let previewCoverage: Uint8Array | undefined;
  let filterPreview: FilterOperation | undefined;
  let renderedFilterTarget: Raster | undefined;
  let opaqueBase: boolean | undefined;
  let preparedBase: { revision: number; top: Raster } | undefined;
  const uniformBlend = new UniformBlend();
  // undefined needs validation, null means mixed alpha for this preview.
  let blend: Uint8ClampedArray | null | undefined;
  function resetPreviewCache() {
    renderedFilterTarget = undefined;
    opaqueBase = undefined;
    blend = undefined;
  }
  function cancelFilterPreview() {
    if (!filterPreview) return;
    filterPreview = undefined;
    resetPreviewCache();
    compositeDirty = true;
  }
  function cancelSelectionPreview() { selectionPreview = undefined; }
  let compositeDirty = true;
  const done: Group[] = [],
    undone: Group[] = [];
  const seen = new Set<OperationId>();
  const strokeIds = new Set<OperationId>();
  const listeners = new Set<(op: DrawingOperation) => void>();
  const previewListeners = new Set<(segment: PreviewSegment) => void>();
  const remotePreviews = new Map<OperationId, PreviewSegment>();
  let remoteRaster: Raster | undefined;
  function clearPreviews() { remotePreviews.clear(); remoteRaster = undefined; }
  function emitPreview() {
    if (!drag?.previewId || !("sizePx" in style) || "filled" in style || !drag.points.length) return;
    const points = drag.points.length <= 64 ? drag.points : Array.from({ length: 64 }, (_, i) =>
      drag?.points[Math.round(i * (drag.points.length - 1) / 63)]).filter((p): p is Point => p !== undefined);
    const segment = PreviewSegment.parse({ formatVersion: 1, drawingId: doc.drawingId, opId: drag.previewId,
      baseRevision: doc.revision, sequence: drag.sequence ?? 0, ...style, points });
    drag.sequence = (drag.sequence ?? 0) + 1;
    for (const listener of previewListeners) listener(structuredClone(segment));
  }
  let drag: Drag | undefined;
  let activeLayerId = [...doc.orderedLayers].reverse().find((entry) => entry.visible && !entry.locked)?.id ?? layer.id;
  let style: Style = { tool: "pen", color: "#000000ff", sizePx: 1, layerId: layer.id };
  // Bounded in-memory checkpoints accelerate history without changing the journal.
  type Checkpoint = { count: number; last: Group; background: string; layers: DrawingDocument["orderedLayers"];
    filters: DrawingDocument["committedFilters"]; rasters: Map<LayerId, Raster>; bytes: number };
  const checkpoints: Checkpoint[] = [];
  const checkpointBudget = 96 * 1024 * 1024;
  function saveCheckpoint() {
    const last = done.at(-1);
    if (!last || done.length % 4 !== 0 || unfinishedStroke()) return;
    const bytes = Math.max(1, rasters.size) * doc.width * doc.height * 8;
    if (bytes > checkpointBudget) return;
    for (let i = checkpoints.length - 1; i >= 0; i--) {
      const point = checkpoints[i];
      if (point && (point.count >= done.length || done[point.count - 1] !== point.last)) checkpoints.splice(i, 1);
    }
    while (checkpoints.length && (checkpoints.length >= 8 || checkpoints.reduce((sum, point) => sum + point.bytes, bytes) > checkpointBudget)) checkpoints.shift();
    checkpoints.push({ count: done.length, last, bytes, background: doc.background,
      layers: structuredClone(doc.orderedLayers), filters: structuredClone(doc.committedFilters),
      rasters: new Map(Array.from(rasters, ([id, raster]) => [id, raster.clone()])) });
  }

  function rasterFor(layerId: LayerId) {
    let raster = rasters.get(layerId);
    if (!raster) {
      raster = new Raster(doc.width, doc.height, "#00000000");
      rasters.set(layerId, raster);
    }
    return raster;
  }

  function paint(stroke: Stroke, previous?: Point) {
    const canvas = rasterFor(stroke.layerId);
    if (!previous) covered.fill(0);
    for (const p of stroke.points) {
      canvas.draw(stroke, previous ?? p, p, covered);
      previous = p;
    }
  }
  function restore() {
    const point = checkpoints.findLast((entry) => entry.count <= done.length && done[entry.count - 1] === entry.last);
    doc.background = point?.background ?? initialBackground;
    doc.orderedLayers.splice(0, doc.orderedLayers.length, ...structuredClone(point?.layers ?? initialLayers));
    doc.committedFilters = structuredClone(point?.filters ?? []);
    preparedBase = undefined;
    rasters.clear();
    if (point) for (const [id, raster] of point.rasters) rasters.set(id, raster.clone());
    else if (initialLayers.length === 1) {
      const onlyLayer = initialLayers[0];
      if (onlyLayer) rasters.set(onlyLayer.id, new Raster(doc.width, doc.height, doc.background));
    }
    for (const entry of done.slice(point?.count ?? 0)) applyGroup(entry);
    if (!doc.orderedLayers.some((entry) => entry.id === activeLayerId && !entry.locked)) {
      activeLayerId =
        [...doc.orderedLayers].reverse().find((entry) => entry.visible && !entry.locked)?.id ??
        [...doc.orderedLayers].reverse().find((entry) => !entry.locked)?.id ??
        doc.orderedLayers[0]?.id ??
        activeLayerId;
      style = { ...style, layerId: activeLayerId };
    }
    compositeDirty = true;
  }
  function paintMark(mark: Mark) {
    if (mark.kind === "clear") {
      if (mark.payload.target === "composite") {
        if (doc.orderedLayers.length !== 1) throw new Error("invalidOperation");
        const onlyLayer = doc.orderedLayers[0];
        if (!onlyLayer) throw new Error("invalidOperation");
        rasterFor(onlyLayer.id).clear();
      } else rasterFor(mark.payload.target).clear();
      return;
    }
    const canvas = rasterFor(mark.payload.layerId);
    if (mark.kind === "shape") renderShape(canvas, mark.payload, covered);
    else if (mark.kind === "text") renderText(canvas, mark.payload, covered);
    else canvas.fill(mark.payload);
  }
  function applyGroup(entry: Group) {
    if ("stroke" in entry) paint(entry.stroke);
    else if ("mark" in entry) paintMark(entry.mark);
    else {
      const { operation } = entry;
      if (operation.kind === "filterApply") {
        doc.committedFilters.push(operation.payload);
        compositeDirty = true;
      } else if (operation.kind === "filterRemove") {
        doc.committedFilters.splice(operation.payload.index, 1);
        compositeDirty = true;
      } else if (operation.kind === "layerFlatten") {
        const visible = committedRaster();
        const baked = new Raster(doc.width, doc.height, "#00000000");
        baked.bakeFrom(visible);
        rasters.clear();
        rasters.set(operation.payload.id, baked);
        doc.background = "#00000000";
        doc.orderedLayers.splice(0, doc.orderedLayers.length, {
          id: operation.payload.id, name: operation.payload.name, locked: false, visible: true, opacity: 1, blendMode: "normal",
        });
        doc.committedFilters.length = 0;
        compositeDirty = true;
      } else if (operation.kind === "pasteInternalPatch") {
        const { layerId, sourceLayerId, from, to, at } = operation.payload;
        const patch = new Raster(doc.width, doc.height, "#00000000");
        patch.copyFrom(rasterFor(sourceLayerId));
        patch.selectionTransform(from, to, 0, {
          x: at.x - Math.min(from.x, to.x), y: at.y - Math.min(from.y, to.y),
        }, "copy");
        rasterFor(layerId).over(patch);
        compositeDirty = true;
      } else if (operation.kind === "selectionTransform") {
        const { layerId, from, to, degrees, translation, mode, newLayerId, name } = operation.payload;
        if (mode === "copy" && newLayerId && name) {
          const copy = new Raster(doc.width, doc.height, "#00000000");
          copy.copyFrom(rasterFor(layerId));
          copy.selectionTransform(from, to, degrees, translation, mode);
          const index = doc.orderedLayers.findIndex((layer) => layer.id === layerId);
          const source = doc.orderedLayers[index];
          if (!source) return;
          doc.orderedLayers.splice(index + 1, 0, { ...source, id: newLayerId, name, locked: false });
          const filters = doc.committedFilters.filter((filter) => filter.target === layerId);
          doc.committedFilters.push(...filters.map((filter) => ({ ...filter, target: newLayerId })));
          rasters.set(newLayerId, copy);
        } else rasterFor(layerId).selectionTransform(from, to, degrees, translation, mode);
        compositeDirty = true;
      } else if (operation.kind === "layerCreate") {
        doc.orderedLayers.push({ id: operation.payload.id, name: operation.payload.name, locked: false, visible: true, opacity: 1, blendMode: "normal" });
      } else {
        const target = doc.orderedLayers.find((candidate) => candidate.id === operation.payload.layerId);
        if (!target) return;
        if (operation.kind === "layerDuplicate") {
          const copy = new Raster(doc.width, doc.height, "#00000000");
          copy.copyFrom(rasterFor(target.id));
          rasters.set(operation.payload.newLayerId, copy);
          doc.orderedLayers.splice(doc.orderedLayers.indexOf(target) + 1, 0, { ...target, id: operation.payload.newLayerId });
          const filters = doc.committedFilters.filter((filter) => filter.target === target.id);
          doc.committedFilters.push(...filters.map((filter) => ({ ...filter, target: operation.payload.newLayerId })));
          compositeDirty = true;
        } else if (operation.kind === "layerMerge") {
          const destination = rasterFor(operation.payload.into);
          destination.over(rasterFor(target.id));
          doc.orderedLayers.splice(doc.orderedLayers.indexOf(target), 1);
          rasters.delete(target.id);
          compositeDirty = true;
        } else if (operation.kind === "layerTransform") {
          const { center, degrees, scale, translation } = operation.payload;
          rasterFor(target.id).transform(center, degrees, scale, translation);
          compositeDirty = true;
        } else if (operation.kind === "layerRemove") {
          doc.orderedLayers.splice(doc.orderedLayers.indexOf(target), 1);
          rasters.delete(target.id);
          doc.committedFilters = doc.committedFilters.filter((filter) => filter.target !== target.id);
          compositeDirty = true;
        } else if (operation.kind === "layerVisibility") {
          target.visible = operation.payload.visible;
          compositeDirty = true;
        } else if (operation.kind === "layerLock") target.locked = operation.payload.locked;
        else if (operation.kind === "layerOpacity") {
          target.opacity = operation.payload.opacity;
          compositeDirty = true;
        } else if (operation.kind === "layerBlend") {
          target.blendMode = operation.payload.blendMode;
          compositeDirty = true;
        } else if (operation.kind === "layerRename") target.name = operation.payload.name;
        else if (operation.kind === "layerReorder") {
          const currentIndex = doc.orderedLayers.indexOf(target);
          doc.orderedLayers.splice(currentIndex, 1);
          doc.orderedLayers.splice(operation.payload.index, 0, target);
          compositeDirty = true;
        }
      }
    }
  }
  function unfinishedStroke() {
    const tail = done.at(-1);
    return tail && "stroke" in tail && !tail.stroke.last ? tail : undefined;
  }
  function validateFilter(payload: FilterOperation["payload"], trustedReplay: boolean): DrawingResult {
    if (
      !(payload.preset === "invert" ||
        (payload.preset === "grayscale" && (doc.engineVersion === "0.2.0" || doc.engineVersion === "0.3.0" || doc.engineVersion === "0.4.0" || doc.engineVersion === "0.5.0" || doc.engineVersion === "0.6.0" || doc.engineVersion === "0.7.0" || doc.engineVersion === "0.8.0" || doc.engineVersion === "0.9.0" || doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION)) ||
        (payload.preset === "sepia" && (doc.engineVersion === "0.3.0" || doc.engineVersion === "0.4.0" || doc.engineVersion === "0.5.0" || doc.engineVersion === "0.6.0" || doc.engineVersion === "0.7.0" || doc.engineVersion === "0.8.0" || doc.engineVersion === "0.9.0" || doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION)) ||
        (payload.preset === "vivid" && (doc.engineVersion === "0.7.0" || doc.engineVersion === "0.8.0" || doc.engineVersion === "0.9.0" || doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION)) ||
        (payload.preset === "pixelate" && (doc.engineVersion === "0.8.0" || doc.engineVersion === "0.9.0" || doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION)) ||
        (payload.preset === "blur" && (doc.engineVersion === "0.9.0" || doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION)) ||
        (payload.preset === "neon" && (doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION)) ||
        (payload.preset === "contrast" && (doc.engineVersion === "0.4.0" || doc.engineVersion === "0.5.0" || doc.engineVersion === "0.6.0" || doc.engineVersion === "0.7.0" || doc.engineVersion === "0.8.0" || doc.engineVersion === "0.9.0" || doc.engineVersion === "0.10.0" || doc.engineVersion === "0.11.0" || doc.engineVersion === "0.12.0" || doc.engineVersion === "0.13.0" || doc.engineVersion === "0.14.0" || doc.engineVersion === "0.15.0" || doc.engineVersion === DRAWING_ENGINE_VERSION))) ||
      unfinishedStroke() ||
      drag
    )
      return invalid;
    if (payload.target === "composite") {
      if (doc.engineVersion !== "0.13.0" && doc.engineVersion !== "0.14.0" && doc.engineVersion !== "0.15.0" && doc.engineVersion !== DRAWING_ENGINE_VERSION || !doc.orderedLayers.some((layer) => layer.visible)) return invalid;
      if (!trustedReplay && doc.orderedLayers.some((layer) => layer.visible && layer.locked)) return { ok: false, code: "locked" };
      return doc.committedFilters.length >= 64 ? { ok: false, code: "quota" } : ok;
    }
    const target = doc.orderedLayers.find((entry) => entry.id === payload.target);
    if (!target) return invalid;
    if (target.locked && !trustedReplay) return { ok: false, code: "locked" };
    if (doc.committedFilters.length >= 64) return { ok: false, code: "quota" };
    return ok;
  }
  function apply(raw: DrawingOperation, emit: boolean, alreadyPainted = false, trustedReplay = false): DrawingResult {
    const result = DrawingOperation.safeParse(raw);
    if (!result.success || drag) return invalid;
    const op = result.data;
    if (op.drawingId !== doc.drawingId || seen.has(op.opId)) return invalid;
    if (op.baseRevision !== doc.revision) return { ok: false, code: "revisionGap" };
    const open = unfinishedStroke();
    if (op.kind === "stroke") {
      const s = op.payload;
      const target = doc.orderedLayers.find((candidate) => candidate.id === s.layerId);
      if (!target) return invalid;
      if (target.locked) return { ok: false, code: "locked" };
      if (open) {
        const first = open.stroke;
        if (
          s.strokeId !== first.strokeId ||
          s.tool !== first.tool ||
          s.color !== first.color ||
          s.sizePx !== first.sizePx
        )
          return invalid;
        if (!alreadyPainted) paint(s, first.points.at(-1));
        first.points.push(...s.points);
        first.last = s.last;
      } else {
        if (strokeIds.has(s.strokeId)) return invalid;
        strokeIds.add(s.strokeId);
        if (!alreadyPainted) paint(s);
        done.push({ id: op.opId, stroke: structuredClone(s) });
        undone.length = 0;
      }
    } else if (op.kind === "shape" || op.kind === "fill" || op.kind === "text" || op.kind === "clear") {
      const targetId = op.kind === "clear" ? op.payload.target : op.payload.layerId;
      const target = targetId === "composite" ? undefined : doc.orderedLayers.find((candidate) => candidate.id === targetId);
      if (open || (targetId === "composite" ? doc.orderedLayers.length !== 1 : !target)) return invalid;
      if (targetId === "composite" && doc.orderedLayers.some((entry) => entry.locked)) return { ok: false, code: "locked" };
      if (target?.locked) return { ok: false, code: "locked" };
      paintMark(op);
      done.push({ id: op.opId, mark: op });
      undone.length = 0;
    } else if (op.kind === "pasteInternalPatch") {
      const { layerId, sourceLayerId } = op.payload;
      const target = doc.orderedLayers.find((entry) => entry.id === layerId);
      const source = doc.orderedLayers.find((entry) => entry.id === sourceLayerId);
      if (doc.engineVersion !== DRAWING_ENGINE_VERSION || open || !target || !source || !target.visible || !source.visible) return invalid;
      if (!trustedReplay && (target.locked || source.locked)) return { ok: false, code: "locked" };
      const group = { id: op.opId, operation: op };
      applyGroup(group);
      done.push(group);
      undone.length = 0;
    } else if (op.kind === "selectionTransform") {
      const { layerId, mode, newLayerId, name } = op.payload;
      const target = doc.orderedLayers.find((entry) => entry.id === layerId);
      if (doc.engineVersion !== DRAWING_ENGINE_VERSION || open || !target || !target.visible) return invalid;
      if (target.locked && !trustedReplay) return { ok: false, code: "locked" };
      if (mode === "copy") {
        if (!newLayerId || !name || doc.orderedLayers.some((entry) => entry.id === newLayerId)) return invalid;
        if (doc.orderedLayers.length >= MAX_DRAWING_LAYERS ||
          doc.committedFilters.length + doc.committedFilters.filter((filter) => filter.target === layerId).length > 64) return { ok: false, code: "quota" };
      } else if (newLayerId !== undefined || name !== undefined) return invalid;
      const group = { id: op.opId, operation: op };
      applyGroup(group);
      if (mode === "copy" && newLayerId) {
        activeLayerId = newLayerId;
        style = { ...style, layerId: activeLayerId };
      }
      done.push(group);
      undone.length = 0;
    } else if (op.kind === "layerFlatten") {
      if (!trustedReplay || (doc.engineVersion !== "0.15.0" && doc.engineVersion !== DRAWING_ENGINE_VERSION) || open ||
        doc.orderedLayers.some((entry) => entry.id === op.payload.id)) return invalid;
      applyGroup({ id: op.opId, operation: op });
      activeLayerId = op.payload.id;
      style = { ...style, layerId: activeLayerId };
      done.push({ id: op.opId, operation: op });
      undone.length = 0;
    } else if (
      op.kind === "layerMerge" ||
      op.kind === "layerTransform" ||
      op.kind === "layerCreate" ||
      op.kind === "layerDuplicate" ||
      op.kind === "layerRemove" ||
      op.kind === "layerVisibility" ||
      op.kind === "layerLock" ||
      op.kind === "layerOpacity" ||
      op.kind === "layerBlend" ||
      op.kind === "layerReorder" ||
      op.kind === "layerRename"
    ) {
      if (op.kind === "layerTransform" && doc.engineVersion !== "0.11.0" && doc.engineVersion !== "0.12.0" && doc.engineVersion !== "0.13.0" && doc.engineVersion !== "0.14.0" && doc.engineVersion !== "0.15.0" && doc.engineVersion !== DRAWING_ENGINE_VERSION) return invalid;
      if (op.kind === "layerTransform" && op.payload.translation && doc.engineVersion !== "0.14.0" && doc.engineVersion !== "0.15.0" && doc.engineVersion !== DRAWING_ENGINE_VERSION) return invalid;
      if (op.kind === "layerMerge" && doc.engineVersion !== "0.12.0" && doc.engineVersion !== "0.13.0" && doc.engineVersion !== "0.14.0" && doc.engineVersion !== "0.15.0" && doc.engineVersion !== DRAWING_ENGINE_VERSION) return invalid;
      if (op.kind === "layerBlend" && doc.engineVersion !== "0.6.0" && doc.engineVersion !== "0.7.0" && doc.engineVersion !== "0.8.0" && doc.engineVersion !== "0.9.0" && doc.engineVersion !== "0.10.0" && doc.engineVersion !== "0.11.0" && doc.engineVersion !== "0.12.0" && doc.engineVersion !== "0.13.0" && doc.engineVersion !== "0.14.0" && doc.engineVersion !== "0.15.0" && doc.engineVersion !== DRAWING_ENGINE_VERSION) return invalid;
      if (open || (op.kind === "layerCreate" && doc.orderedLayers.length >= MAX_DRAWING_LAYERS)) return invalid;
      if (op.kind === "layerDuplicate" && (doc.orderedLayers.length >= MAX_DRAWING_LAYERS || doc.orderedLayers.some((entry) => entry.id === op.payload.newLayerId))) return invalid;
      if (op.kind === "layerRemove" && doc.orderedLayers.length <= 1) return invalid;
      let target: DrawingDocument["orderedLayers"][number] | undefined;
      if (op.kind === "layerCreate") {
        if (doc.orderedLayers.some((entry) => entry.id === op.payload.id)) return invalid;
      } else {
        target = doc.orderedLayers.find((entry) => entry.id === op.payload.layerId);
        if (!target) return invalid;
        if (op.kind === "layerMerge") {
          const destination = doc.orderedLayers.find((entry) => entry.id === op.payload.into);
          if (!destination || destination === target || doc.orderedLayers.indexOf(target) !== doc.orderedLayers.indexOf(destination) + 1) return invalid;
          if (!trustedReplay && destination.locked) return { ok: false, code: "locked" };
          if (![target, destination].every((layer) => layer.visible && layer.opacity === 1 && layer.blendMode === "normal") ||
            doc.committedFilters.some((filter) => filter.target === target?.id || filter.target === destination.id)) return invalid;
        }
        if (op.kind === "layerReorder" && op.payload.index >= doc.orderedLayers.length) return invalid;
        if (op.kind !== "layerLock" && target.locked && !trustedReplay) return { ok: false, code: "locked" };
        if (op.kind === "layerDuplicate" && doc.committedFilters.length + doc.committedFilters.filter((filter) => filter.target === target?.id).length > 64)
          return { ok: false, code: "quota" };
        if (op.kind === "layerReorder") {
          const currentIndex = doc.orderedLayers.indexOf(target);
          const from = Math.min(currentIndex, op.payload.index);
          const to = Math.max(currentIndex, op.payload.index);
          if (!trustedReplay && doc.orderedLayers.slice(from, to + 1).some((entry) => entry.locked))
            return { ok: false, code: "locked" };
        }
      }
      applyGroup({ id: op.opId, operation: op });
      if (op.kind === "layerCreate") {
        activeLayerId = op.payload.id;
        style = { ...style, layerId: activeLayerId };
      }
      if (op.kind === "layerDuplicate") {
        activeLayerId = op.payload.newLayerId;
        style = { ...style, layerId: activeLayerId };
      }
      if (op.kind === "layerMerge" && op.payload.layerId === activeLayerId) {
        activeLayerId = op.payload.into;
        style = { ...style, layerId: activeLayerId };
      }
      if (op.kind === "layerRemove" && op.payload.layerId === activeLayerId) {
        activeLayerId = [...doc.orderedLayers].reverse().find((entry) => entry.visible && !entry.locked)?.id ??
          [...doc.orderedLayers].reverse().find((entry) => !entry.locked)?.id ?? doc.orderedLayers[0]?.id ?? activeLayerId;
        style = { ...style, layerId: activeLayerId };
      }
      if (op.kind === "layerLock" && op.payload.locked && op.payload.layerId === activeLayerId) {
        activeLayerId =
          [...doc.orderedLayers].reverse().find((entry) => entry.visible && !entry.locked)?.id ??
          [...doc.orderedLayers].reverse().find((entry) => !entry.locked)?.id ??
          activeLayerId;
        style = { ...style, layerId: activeLayerId };
      }
      if (op.kind === "layerVisibility" && !op.payload.visible && op.payload.layerId === activeLayerId) {
        activeLayerId = [...doc.orderedLayers].reverse().find((entry) => entry.visible && !entry.locked)?.id ?? activeLayerId;
        style = { ...style, layerId: activeLayerId };
      }
      done.push({ id: op.opId, operation: op });
      undone.length = 0;
    } else if (op.kind === "filterApply") {
      const result = validateFilter(op.payload, trustedReplay);
      if (!result.ok) return result;
      const group = { id: op.opId, operation: op };
      applyGroup(group);
      done.push(group);
      undone.length = 0;
    } else if (op.kind === "filterRemove") {
      if ((doc.engineVersion !== "0.5.0" && doc.engineVersion !== "0.6.0" && doc.engineVersion !== "0.7.0" && doc.engineVersion !== "0.8.0" && doc.engineVersion !== "0.9.0" && doc.engineVersion !== "0.10.0" && doc.engineVersion !== "0.11.0" && doc.engineVersion !== "0.12.0" && doc.engineVersion !== "0.13.0" && doc.engineVersion !== "0.14.0" && doc.engineVersion !== "0.15.0" && doc.engineVersion !== DRAWING_ENGINE_VERSION) || open) return invalid;
      const filter = doc.committedFilters[op.payload.index];
      if (!filter) return invalid;
      const target = doc.orderedLayers.find((entry) => entry.id === filter.target);
      if (filter.target === "composite") {
        if (!trustedReplay && doc.orderedLayers.some((layer) => layer.visible && layer.locked)) return { ok: false, code: "locked" };
      } else {
        if (!target) return invalid;
        if (target.locked && !trustedReplay) return { ok: false, code: "locked" };
      }
      const group = { id: op.opId, operation: op };
      applyGroup(group);
      done.push(group);
      undone.length = 0;
    } else if (op.kind === "undo" || op.kind === "redo") {
      const [source, target] = op.kind === "undo" ? [done, undone] : [undone, done];
      const entry = source.at(-1);
      if (open || !entry || entry.id !== op.payload.targetOpId) return invalid;
      source.pop();
      target.push(entry);
      restore();
    } else return invalid;
    cancelFilterPreview();
    cancelSelectionPreview();
    preparedBase = undefined;
    seen.add(op.opId);
    doc.revision++;
    clearPreviews();
    if (op.kind !== "undo" && op.kind !== "redo" && op.kind !== "stroke" ||
      (op.kind === "stroke" && op.payload.last)) saveCheckpoint();
    if (emit) for (const listener of listeners) listener(structuredClone(op));
    return ok;
  }
  function envelope() {
    return {
      formatVersion: doc.formatVersion,
      drawingId: doc.drawingId,
      opId: nextId(),
      baseRevision: doc.revision,
    };
  }
  function history(kind: "undo" | "redo", entry?: Group) {
    return entry ? apply({ ...envelope(), kind, payload: { targetOpId: entry.id } }, true) : invalid;
  }
  const spatialCache = new Map<LayerId, { source: Raster; preview: FilterOperation | undefined; result: Raster }>();
  let spatialRevision = -1;
  let spatialPreview: FilterOperation | undefined;
  function layerSource(raster: Raster, id: LayerId, preview = true) {
    const filters = doc.committedFilters.filter((filter) => filter.target === id);
    if (preview && filterPreview?.payload.target === id) filters.push(filterPreview.payload);
    if (filters.some((filter) => filter.preset === "pixelate" || filter.preset === "blur" || filter.preset === "neon")) {
      const currentPreview = preview ? filterPreview : undefined;
      const cached = spatialCache.get(id);
      if (preview && cached?.source === raster && cached.preview === currentPreview) {
        spatialCache.delete(id);
        spatialCache.set(id, cached);
        return { raster: cached.result, table: undefined };
      }
      const result = raster.filtered(filters);
      if (preview) {
        const capacity = Math.floor((64 * 1024 * 1024) / (doc.width * doc.height * 4));
        spatialCache.delete(id);
        while (spatialCache.size >= capacity && spatialCache.size > 0) {
          const oldest = spatialCache.keys().next().value;
          if (oldest === undefined) break;
          spatialCache.delete(oldest);
        }
        if (capacity > 0) spatialCache.set(id, { source: raster, preview: currentPreview, result });
      }
      return { raster: result, table: undefined };
    }
    return { raster, table: channelTable(id, doc.committedFilters, preview ? filterPreview?.payload : undefined) };
  }
  function hasSpatialFilter() {
    return doc.committedFilters.some((filter) => filter.preset === "pixelate" || filter.preset === "blur" || filter.preset === "neon") ||
      filterPreview?.payload.preset === "pixelate" || filterPreview?.payload.preset === "blur" || filterPreview?.payload.preset === "neon";
  }
  function committedRaster() {
    const composed = new Raster(doc.width, doc.height, doc.background);
    const layers = doc.orderedLayers.flatMap((meta) => {
      const raster = rasters.get(meta.id);
      return meta.visible && raster ? [{ ...layerSource(raster, meta.id, false), opacity: meta.opacity, blendMode: meta.blendMode }] : [];
    });
    composed.recompose(layers);
    const filters = doc.committedFilters.filter((filter) => filter.target === "composite");
    return filters.length ? composed.filteredComposite(filters) : composed;
  }
  function baseVisibleRaster() {
    if (remotePreviews.size) {
      if (remoteRaster) return remoteRaster;
      const layers = new Map<LayerId, Raster>();
      for (const segment of remotePreviews.values()) {
        let layer = layers.get(segment.layerId);
        if (!layer) {
          layer = new Raster(doc.width, doc.height, "#00000000");
          const original = rasters.get(segment.layerId);
          if (original) layer.copyFrom(original);
          layers.set(segment.layerId, layer);
        }
        const coverage = new Uint8Array(doc.width * doc.height);
        let previous: Point | undefined;
        for (const point of segment.points) {
          layer.draw(segment, previous ?? point, point, coverage);
          previous = point;
        }
      }
      const composed = new Raster(doc.width, doc.height, doc.background);
      composed.recompose(doc.orderedLayers.flatMap((meta) => {
        const raster = layers.get(meta.id) ?? rasters.get(meta.id);
        return meta.visible && raster ? [{ ...layerSource(raster, meta.id, false), opacity: meta.opacity, blendMode: meta.blendMode }] : [];
      }));
      remoteRaster = composed;
      return composed;
    }
    let spatialChanged = false;
    if (hasSpatialFilter()) {
      spatialChanged = spatialRevision !== doc.revision || spatialPreview !== filterPreview || compositeDirty;
      if (spatialChanged) spatialCache.clear();
      spatialRevision = doc.revision;
      spatialPreview = filterPreview;
      for (const raster of rasters.values()) {
        if (raster.consumeDirtyBounds()) {
          spatialCache.clear();
          spatialChanged = true;
        }
      }
    } else {
      spatialCache.clear();
      spatialRevision = -1;
      spatialPreview = undefined;
    }
    if (hasSpatialFilter() && !spatialChanged && !drag?.preview) return compositeRaster;
    const previewLayerId = drag?.preview ? style.layerId : undefined;
    const isSingleLayer = doc.orderedLayers.length === 1;
    const onlyLayer = doc.orderedLayers[0];
    const onlyRaster = onlyLayer ? rasters.get(onlyLayer.id) : undefined;
    if (isSingleLayer && onlyLayer?.blendMode === "normal" && !filterPreview && !doc.committedFilters.length && !previewLayerId && onlyLayer?.visible && onlyLayer.opacity === 1 && onlyRaster?.hasBackground(doc.background)) return onlyRaster;
    const layers = doc.orderedLayers.flatMap((meta) => {
      const raster = rasters.get(meta.id);
      return meta.visible && raster ? [{ ...layerSource(raster, meta.id), opacity: meta.opacity, blendMode: meta.blendMode }] : [];
    });
    if (previewLayerId && drag?.preview) {
      previewRaster ??= new Raster(doc.width, doc.height, doc.background);
      const meta = doc.orderedLayers.find((entry) => entry.id === previewLayerId);
      const preview = meta?.visible ? rasterFor(previewLayerId) : undefined;
      if (preview && meta) {
        const previewLayer = new Raster(doc.width, doc.height, "#00000000");
        previewLayer.copyFrom(preview);
        previewCoverage ??= new Uint8Array(doc.width * doc.height);
        renderShape(previewLayer, drag.preview, previewCoverage);
        const previewLayers = doc.orderedLayers.flatMap((layer) => {
          const raster = layer.id === meta.id ? previewLayer : rasters.get(layer.id);
          return layer.visible && raster ? [{ ...layerSource(raster, layer.id), opacity: layer.opacity, blendMode: layer.blendMode }] : [];
        });
        previewRaster.recompose(previewLayers);
      }
      if (hasSpatialFilter()) compositeDirty = true;
      return previewRaster;
    }
    // Spatial filters depend on neighboring pixels and require full composition.
    if (hasSpatialFilter()) {
      if (spatialChanged) compositeRaster.recompose(layers);
      compositeDirty = false;
      resetPreviewCache();
      return compositeRaster;
    }
    let dirty: RasterBounds | undefined;
    if (!compositeDirty) {
      for (const raster of rasters.values()) {
        const bounds = raster.consumeDirtyBounds();
        if (!bounds) continue;
        dirty = dirty
          ? {
              left: Math.min(dirty.left, bounds.left),
              top: Math.min(dirty.top, bounds.top),
              right: Math.max(dirty.right, bounds.right),
              bottom: Math.max(dirty.bottom, bounds.bottom),
            }
          : bounds;
      }
    } else for (const raster of rasters.values()) raster.consumeDirtyBounds();
    // Normal-only fast paths assume source-over and an opaque cached prefix.
    // Blend modes can still reuse the output outside changed raster bounds.
    if (layers.some((layer) => layer.blendMode !== "normal")) {
      if (compositeDirty || dirty) compositeRaster.recompose(layers, compositeDirty ? undefined : dirty);
      compositeDirty = false;
      resetPreviewCache();
      return compositeRaster;
    }
    if (compositeDirty || dirty) {
      const top = layers.at(-1);
      const target = filterPreview?.payload.target;
      const preview = target && target !== "composite" ? rasters.get(target) : undefined;
      // Only the last visible layer can quantize its blend directly to output bytes.
      const direct = preview && top?.raster === preview && top.opacity > 0 ? top : undefined;
      if (renderedFilterTarget !== preview) resetPreviewCache();
      // A full ordinary render can fold the exact lower layers once, then
      // blend the top using the same raw buffer that the first preview reads.
      if (direct && preparedBase?.top === direct.raster && preparedBase.revision === doc.revision) {
        opaqueBase = true;
      }
      preparedBase = undefined;
      if (
        !target && top && !dirty && !drag && !unfinishedStroke() && layers.length > 1 &&
        compositeRaster.cacheOpaqueBase(layers.slice(0, -1), true)
      ) {
        compositeRaster.composeTop(top, uniformBlend);
        preparedBase = { revision: doc.revision, top: top.raster };
      } else if (!direct?.table) {
        const index = preview ? layers.findIndex((entry) => entry.raster === preview) : -1;
        if (index > 0) {
          opaqueBase ??= compositeRaster.cacheOpaqueBase(layers.slice(0, index));
        }
        if (opaqueBase) compositeRaster.composeMiddle(layers.slice(index), uniformBlend);
        else compositeRaster.recompose(layers, dirty);
      } else if (direct.opacity !== 1 || !compositeRaster.previewTop(direct.raster, direct.table, renderedFilterTarget === preview)) {
        opaqueBase ??= compositeRaster.cacheOpaqueBase(layers.slice(0, -1));
        // Replace the entire image, including any prefix written by previewTop.
        if (opaqueBase) {
          if (blend === undefined) blend = direct.raster.prepareUniformBlend(uniformBlend, direct.opacity) ?? null;
          if (!blend && direct.opacity !== 1) compositeRaster.recompose([direct], undefined, true);
          else compositeRaster.previewOverOpaque(direct.raster, direct.table, blend ?? undefined);
        } else compositeRaster.recompose(layers);
      }
      renderedFilterTarget = preview;
    }
    compositeDirty = false;
    return compositeRaster;
  }
  // Composite effects operate on the finished visible image, after layer effects and blending.
  let compositeFilterCache: { revision: number; preview: FilterOperation | undefined; raster: Raster } | undefined;
  function visibleRaster() {
    if (selectionPreview) {
      const { layerId, raster, composite } = selectionPreview;
      composite.recompose(doc.orderedLayers.flatMap((meta) => {
        const source = meta.id === layerId ? raster : rasters.get(meta.id);
        return meta.visible && source ? [{ ...layerSource(source, meta.id, false), opacity: meta.opacity, blendMode: meta.blendMode }] : [];
      }));
      const filters = doc.committedFilters.filter((filter) => filter.target === "composite");
      return filters.length ? composite.filteredComposite(filters) : composite;
    }
    const filters = doc.committedFilters.filter((filter) => filter.target === "composite");
    if (filterPreview?.payload.target === "composite") filters.push(filterPreview.payload);
    if (!filters.length) {
      compositeFilterCache = undefined;
      return baseVisibleRaster();
    }
    if (!drag && !remotePreviews.size && compositeFilterCache?.revision === doc.revision && compositeFilterCache.preview === filterPreview)
      return compositeFilterCache.raster;
    compositeFilterCache = undefined;
    const raster = baseVisibleRaster().filteredComposite(filters);
    // A stroke can change pixels without consuming a document revision.
    if (!drag && !remotePreviews.size) compositeFilterCache = { revision: doc.revision, preview: filterPreview, raster };
    return raster;
  }
  async function exportPNG(): Promise<DrawingResult<Uint8Array>> {
    const exportFailure: DrawingResult<Uint8Array> = { ok: false, code: "invalidOperation" };
    try {
      const exportRaster = new Raster(doc.width, doc.height, doc.background);
      const exportLayers = doc.orderedLayers.flatMap((meta) => {
        const raster = rasters.get(meta.id);
        return meta.visible && raster
          ? [{ ...layerSource(raster, meta.id, false), opacity: meta.opacity, blendMode: meta.blendMode }]
          : [];
      });
      exportRaster.recompose(exportLayers);
      if (typeof OffscreenCanvas !== "undefined") {
        const surface = new OffscreenCanvas(doc.width, doc.height);
        const context = surface.getContext("2d");
        if (!context) return exportFailure;
        const filters = doc.committedFilters.filter((filter) => filter.target === "composite");
        (filters.length ? exportRaster.filteredComposite(filters) : exportRaster).render(context);
        const blob = await surface.convertToBlob({ type: "image/png" });
        if (blob.type !== "image/png") return exportFailure;
        return { ok: true, value: new Uint8Array(await blob.arrayBuffer()) };
      }
      if (typeof document !== "undefined") {
        const surface = document.createElement("canvas");
        surface.width = doc.width;
        surface.height = doc.height;
        const context = surface.getContext("2d");
        if (!context) return exportFailure;
        const filters = doc.committedFilters.filter((filter) => filter.target === "composite");
        (filters.length ? exportRaster.filteredComposite(filters) : exportRaster).render(context);
        const blob = await new Promise<Blob | null>((resolve) => surface.toBlob(resolve, "image/png"));
        if (blob?.type !== "image/png") return exportFailure;
        return { ok: true, value: new Uint8Array(await blob.arrayBuffer()) };
      }
      return { ok: false, code: "unsupportedVersion" };
    } catch {
      return exportFailure;
    }
  }
  function getLocalStrokeDraft(): DrawingOperation[] | null {
      if (!drag?.points.length || !("sizePx" in style) || "filled" in style) return null;
      const strokeId = nextId();
      const points = drag.points;
      const operations: DrawingOperation[] = [];
      for (let i = 0; i < points.length; i += 512) {
        operations.push({
          ...envelope(), baseRevision: doc.revision + operations.length, kind: "stroke",
          payload: { ...style, strokeId, points: structuredClone(points.slice(i, i + 512)), last: i + 512 >= points.length },
        });
      }
      return operations;
  }
  return {
    clearPreviews,
    showPreview(raw) {
      const parsed = PreviewSegment.safeParse(raw);
      if (!parsed.success) return;
      const segment = parsed.data;
      const layer = doc.orderedLayers.find((l) => l.id === segment.layerId);
      const prior = remotePreviews.get(segment.opId);
      if (segment.drawingId !== doc.drawingId || segment.baseRevision !== doc.revision || !layer?.visible || layer.locked ||
        seen.has(segment.opId) || (prior && (segment.sequence <= prior.sequence || prior.layerId !== segment.layerId ||
          prior.tool !== segment.tool || prior.color !== segment.color || prior.sizePx !== segment.sizePx)) ||
        (!prior && remotePreviews.size >= 12)) return;
      remotePreviews.set(segment.opId, structuredClone(segment));
      remoteRaster = undefined;
    },
    onPreviewSegment(listener) {
      previewListeners.add(listener);
      return () => previewListeners.delete(listener);
    },
    getLocalStrokeDraft,
    getLocalInputDraft() {
      if (drag?.preview) return [{ ...envelope(), kind: "shape", payload: structuredClone(drag.preview) }];
      return getLocalStrokeDraft();
    },
    previewFilter(payload) {
      const parsed = DrawingOperation.safeParse({ ...envelope(), kind: "filterApply", payload });
      if (!parsed.success || parsed.data.kind !== "filterApply") return invalid;
      const result = validateFilter(parsed.data.payload, false);
      if (!result.ok) return result;
      filterPreview = parsed.data;
      compositeDirty = true;
      return ok;
    },
    previewSelection(payload) {
      const parsed = DrawingOperation.safeParse({ ...envelope(), kind: "selectionTransform", payload: { ...payload, mode: "move" } });
      if (!parsed.success || parsed.data.kind !== "selectionTransform") return invalid;
      const meta = doc.orderedLayers.find((layer) => layer.id === payload.layerId);
      const source = rasters.get(payload.layerId);
      if (!meta || !source) return invalid;
      if (meta.locked) return { ok: false, code: "locked" };
      selectionPreview ??= { layerId: payload.layerId, raster: new Raster(doc.width, doc.height, "#00000000"), composite: new Raster(doc.width, doc.height, doc.background) };
      selectionPreview.layerId = payload.layerId;
      selectionPreview.raster.copyFrom(source);
      selectionPreview.raster.selectionTransform(payload.from, payload.to, payload.degrees, payload.translation, "move");
      return ok;
    },
    cancelSelectionPreview,
    cancelFilterPreview,
    commitFilter: () => filterPreview ? apply(filterPreview, true) : invalid,
    getDocumentMeta: () => structuredClone(doc),
    sampleColor(point, source = "composite") {
      if (source === "composite") return visibleRaster().sampleColor(point);
      const raster = rasters.get(activeLayerId);
      // The layer sample retains pixel alpha, independently of visibility, opacity and blend mode.
      if (!raster) return new Raster(1, 1, "#00000000").sampleColor(point);
      const filters = doc.committedFilters.filter((filter) => filter.target === activeLayerId);
      if (filterPreview?.payload.target === activeLayerId) filters.push(filterPreview.payload);
      if (filters.some((filter) => filter.preset === "pixelate" || filter.preset === "blur" || filter.preset === "neon"))
        return raster.filtered(filters).sampleLayerColor(point);
      return raster.sampleLayerColor(point, channelTable(activeLayerId, doc.committedFilters, filterPreview?.payload));
    },
    clear: () => apply({ ...envelope(), kind: "clear", payload: { target: activeLayerId } }, true),
    getActiveLayer: () => activeLayerId,
    selectLayer(layerId) {
      const target = doc.orderedLayers.find((entry) => entry.id === layerId);
      if (drag || unfinishedStroke() || !target || target.locked) return target?.locked ? { ok: false, code: "locked" } : invalid;
      activeLayerId = layerId;
      style = { ...style, layerId };
      return ok;
    },
    render: (target) => visibleRaster().render(target),
    exportPNG,
    onCommittedOperation(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    applyOperation: (op) => apply(op, true),
    applyTrustedOperation: (op) => apply(op, true, false, true),
    replay(entry) {
      const parsed = CommittedOperation.safeParse(entry);
      return parsed.success ? apply(parsed.data.operation, false, false, true) : invalid;
    },
    undo: () => history("undo", done.at(-1)),
    redo: () => history("redo", undone.at(-1)),
    setTool(tool) {
      if (
        drag ||
        unfinishedStroke() ||
        !("layerId" in tool) ||
        !doc.orderedLayers.some((entry) => entry.id === tool.layerId) ||
        !/^#[0-9a-f]{8}$/i.test(tool.color)
      )
        return invalid;
      if (tool.tool === "fill") {
        if (!Number.isFinite(tool.tolerance) || tool.tolerance < 0 || tool.tolerance > 1) return invalid;
        style = { tool: "fill", layerId: tool.layerId, color: tool.color, tolerance: tool.tolerance };
        return ok;
      }
      if (!Number.isInteger(tool.sizePx) || tool.sizePx < 1 || tool.sizePx > 100) return invalid;
      if ("filled" in tool) {
        style = {
          tool: tool.tool,
          layerId: tool.layerId,
          color: tool.color,
          sizePx: tool.sizePx,
          filled: tool.filled,
        };
      } else {
        style = { tool: tool.tool, color: tool.color, layerId: tool.layerId, sizePx: tool.sizePx };
      }
      return ok;
    },
    input({ kind, pointerId, point, shiftKey }) {
      const targetLayer = doc.orderedLayers.find((entry) => entry.id === style.layerId);
      if (!targetLayer) return invalid;
      if (targetLayer.locked) return { ok: false, code: "locked" };
      if (kind === "cancel") {
        if (drag?.pointerId !== pointerId) return invalid;
        drag = undefined;
        if ("sizePx" in style && !("filled" in style)) restore();
        return ok;
      }
      if (![point.x, point.y, point.pressure].every((v) => Number.isFinite(v) && v >= 0 && v <= 1))
        return invalid;
      const sample = { x: point.x, y: point.y, pressure: point.pressure };
      if (kind === "down") {
        if (drag || unfinishedStroke()) return invalid;
        cancelFilterPreview();
        clearPreviews();
        drag = { pointerId, start: sample, points: [], previewId: nextId(), sequence: 0 };
        covered.fill(0);
      }
      if (!drag || drag.pointerId !== pointerId) return invalid;
      if (style.tool === "fill") {
        if (kind !== "up") return ok;
        const at = drag.start;
        drag = undefined;
        return apply(
          {
            ...envelope(),
            kind: "fill",
            payload: { layerId: style.layerId, at, color: style.color, tolerance: style.tolerance },
          },
          true,
        );
      }
      if ("filled" in style) {
        const start = drag.start;
        const end = shiftKey ? constrainEnd(start, sample, style.tool, doc.width, doc.height) : sample;
        const payload = {
          layerId: style.layerId,
          shape: style.tool,
          start,
          end,
          color: style.color,
          sizePx: style.sizePx,
          filled: style.filled,
        };
        if (kind !== "up") {
          drag.preview = payload;
          return ok;
        }
        drag = undefined;
        return apply({ ...envelope(), kind: "shape", payload }, true);
      }
      const points = drag.points;
      const canvas = rasterFor(style.layerId);
      canvas.draw(style, points.at(-1) ?? sample, sample, covered);
      points.push(sample);
      if (kind !== "up") { emitPreview(); return ok; }
      const previewId = drag.previewId;
      drag = undefined;
      const strokeId = nextId();
      const selected = style;

      for (let i = 0; i < points.length; i += 512) {
        const result = apply(
          {
            ...envelope(),
            ...(i === 0 && previewId ? { opId: previewId } : {}),
            kind: "stroke",
            payload: {
              ...selected,
              strokeId,
              points: points.slice(i, i + 512),
              last: i + 512 >= points.length,
            },
          },
          true,
          true,
        );
        if (!result.ok) return result;
      }
      return ok;
    },
  };
}
export { bindPenCanvas } from "./input/canvas.ts";
