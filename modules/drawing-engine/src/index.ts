import {
  CommittedOperation,
  DrawingDocument,
  DrawingOperation,
  type LayerId,
  OperationId,
  type DrawingEngine,
  type DrawingResult,
} from "@jackbox/types/drawing";
import { Raster, type Stroke, type Point, type RasterBounds } from "./raster.ts";
import { renderText } from "./tools/text/render.ts";
import { renderShape } from "./tools/shapes/render.ts";

type PenDocument = Pick<
  DrawingEngine,
  "getDocumentMeta" | "render" | "applyOperation" | "onCommittedOperation" | "replay" | "undo" | "redo"
> & {
  getActiveLayer(): LayerId;
  selectLayer(layerId: LayerId): DrawingResult;
  sampleColor(point: { x: number; y: number; pressure?: number }): string;
  clear(): DrawingResult;
  input(event: Parameters<DrawingEngine["input"]>[0] & { shiftKey?: boolean }): DrawingResult;
  setTool(tool: Style | Parameters<DrawingEngine["setTool"]>[0]): DrawingResult;
};
type Mark = Extract<DrawingOperation, { kind: "shape" | "fill" | "text" | "clear" }>;
type Shape = Extract<Mark, { kind: "shape" }>["payload"];
type Fill = Extract<Mark, { kind: "fill" }>["payload"];
type Group = { id: OperationId; stroke: Stroke } | { id: OperationId; mark: Mark } | { id: OperationId; operation: Extract<DrawingOperation, { kind: "layerCreate" | "layerVisibility" }> };
type StrokeStyle = Pick<Stroke, "tool" | "color" | "sizePx" | "layerId">;
type ShapeStyle = Pick<Shape, "layerId" | "color" | "sizePx" | "filled"> & { tool: Shape["shape"] };
type FillStyle = Pick<Fill, "layerId" | "color" | "tolerance"> & { tool: "fill" };
type Style = StrokeStyle | ShapeStyle | FillStyle;
type Drag = { pointerId: number; start: Point; points: Point[]; preview?: Shape };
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
  const rasters = new Map<LayerId, Raster>();
  const compositeRaster = new Raster(doc.width, doc.height, doc.background);
  if (doc.orderedLayers.length === 1) {
    const onlyLayer = doc.orderedLayers[0];
    if (onlyLayer) rasters.set(onlyLayer.id, new Raster(doc.width, doc.height, doc.background));
  }
  const covered = new Uint8Array(doc.width * doc.height);
  let previewRaster: Raster | undefined;
  let previewCoverage: Uint8Array | undefined;
  let compositeDirty = true;
  const done: Group[] = [],
    undone: Group[] = [];
  const seen = new Set<OperationId>();
  const strokeIds = new Set<OperationId>();
  const listeners = new Set<(op: DrawingOperation) => void>();
  let drag: Drag | undefined;
  let activeLayerId = [...doc.orderedLayers].reverse().find((entry) => entry.visible && !entry.locked)?.id ?? layer.id;
  let style: Style = { tool: "pen", color: "#000000ff", sizePx: 1, layerId: layer.id };

  function rasterFor(layerId: LayerId) {
    let raster = rasters.get(layerId);
    if (!raster) {
      const isSoleLayer = doc.orderedLayers.length === 1 && doc.orderedLayers[0]?.id === layerId;
      raster = new Raster(doc.width, doc.height, isSoleLayer ? doc.background : "#00000000");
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
    doc.orderedLayers.splice(0, doc.orderedLayers.length, ...structuredClone(initialLayers));
    rasters.clear();
    if (initialLayers.length === 1) {
      const onlyLayer = initialLayers[0];
      if (onlyLayer) rasters.set(onlyLayer.id, new Raster(doc.width, doc.height, doc.background));
    }
    for (const entry of done) applyGroup(entry);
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
      if (operation.kind === "layerCreate") {
        doc.orderedLayers.push({ id: operation.payload.id, name: operation.payload.name, locked: false, visible: true, opacity: 1, blendMode: "normal" });
      } else {
        const target = doc.orderedLayers.find((candidate) => candidate.id === operation.payload.layerId);
        if (target) target.visible = operation.payload.visible;
        compositeDirty = true;
      }
    }
  }
  function unfinishedStroke() {
    const tail = done.at(-1);
    return tail && "stroke" in tail && !tail.stroke.last ? tail : undefined;
  }
  function apply(raw: DrawingOperation, emit: boolean, alreadyPainted = false): DrawingResult {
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
    } else if (op.kind === "layerCreate" || op.kind === "layerVisibility") {
      if (open || (op.kind === "layerCreate" && doc.orderedLayers.length >= 20)) return invalid;
      if (op.kind === "layerCreate") {
        if (doc.orderedLayers.some((entry) => entry.id === op.payload.id)) return invalid;
      } else if (!doc.orderedLayers.some((entry) => entry.id === op.payload.layerId)) return invalid;
      applyGroup({ id: op.opId, operation: op });
      if (op.kind === "layerCreate") {
        activeLayerId = op.payload.id;
        style = { ...style, layerId: activeLayerId };
      }
      if (op.kind === "layerVisibility" && !op.payload.visible && op.payload.layerId === activeLayerId) {
        activeLayerId = [...doc.orderedLayers].reverse().find((entry) => entry.visible && !entry.locked)?.id ?? activeLayerId;
      }
      done.push({ id: op.opId, operation: op });
      undone.length = 0;
    } else if (op.kind === "undo" || op.kind === "redo") {
      const [source, target] = op.kind === "undo" ? [done, undone] : [undone, done];
      const entry = source.at(-1);
      if (open || !entry || entry.id !== op.payload.targetOpId) return invalid;
      source.pop();
      target.push(entry);
      restore();
    } else return invalid;
    seen.add(op.opId);
    doc.revision++;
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
  function visibleRaster() {
    const previewLayerId = drag?.preview ? style.layerId : undefined;
    const isSingleLayer = doc.orderedLayers.length === 1;
    const onlyLayer = doc.orderedLayers[0];
    const onlyRaster = onlyLayer ? rasters.get(onlyLayer.id) : undefined;
    if (isSingleLayer && !previewLayerId && onlyLayer?.visible && onlyLayer.opacity === 1 && onlyRaster) return onlyRaster;
    const layers = doc.orderedLayers.flatMap((meta) => {
      const raster = rasters.get(meta.id);
      return meta.visible && raster ? [{ raster, opacity: meta.opacity }] : [];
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
        const previewLayers = layers.some((entry) => entry.raster === preview)
          ? layers.map((entry) =>
          entry.raster === preview ? { ...entry, raster: previewLayer } : entry,
            )
          : [...layers, { raster: previewLayer, opacity: meta.opacity }];
        previewRaster.recompose(previewLayers);
      }
      return previewRaster;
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
    if (compositeDirty || dirty) compositeRaster.recompose(layers, dirty);
    compositeDirty = false;
    return compositeRaster;
  }
  return {
    getDocumentMeta: () => structuredClone(doc),
    sampleColor: (point) => visibleRaster().sampleColor(point),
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
    onCommittedOperation(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    applyOperation: (op) => apply(op, true),
    replay(entry) {
      const parsed = CommittedOperation.safeParse(entry);
      return parsed.success ? apply(parsed.data.operation, false) : invalid;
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
        drag = { pointerId, start: sample, points: [] };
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
      if (kind !== "up") return ok;
      drag = undefined;
      const strokeId = nextId();
      const selected = style;

      for (let i = 0; i < points.length; i += 512) {
        const result = apply(
          {
            ...envelope(),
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
