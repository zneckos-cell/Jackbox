import {
  CommittedOperation,
  DrawingDocument,
  DrawingOperation,
  OperationId,
  type DrawingEngine,
  type DrawingResult,
} from "@jackbox/types/drawing";
import { Raster, type Stroke, type Point } from "./raster.ts";
import { renderText } from "./tools/text/render.ts";
import { renderShape } from "./tools/shapes/render.ts";

type PenDocument = Pick<
  DrawingEngine,
  "getDocumentMeta" | "render" | "applyOperation" | "onCommittedOperation" | "replay" | "undo" | "redo"
> & {
  sampleColor(point: { x: number; y: number; pressure?: number }): string;
  clear(): DrawingResult;
  input(event: Parameters<DrawingEngine["input"]>[0] & { shiftKey?: boolean }): DrawingResult;
  setTool(tool: Style | Parameters<DrawingEngine["setTool"]>[0]): DrawingResult;
};
type Mark = Extract<DrawingOperation, { kind: "shape" | "fill" | "text" | "clear" }>;
type Shape = Extract<Mark, { kind: "shape" }>["payload"];
type Fill = Extract<Mark, { kind: "fill" }>["payload"];
type Group = { id: OperationId; stroke: Stroke } | { id: OperationId; mark: Mark };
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
    doc.orderedLayers.length !== 1 ||
    doc.committedFilters.length ||
    !layer.visible ||
    layer.opacity !== 1 ||
    layer.blendMode !== "normal"
  )
    throw new Error("invalidOperation");
  const canvas = new Raster(doc.width, doc.height, doc.background);
  const covered = new Uint8Array(doc.width * doc.height);
  let previewRaster: Raster | undefined;
  let previewCoverage: Uint8Array | undefined;
  const done: Group[] = [],
    undone: Group[] = [];
  const seen = new Set<OperationId>();
  const strokeIds = new Set<OperationId>();
  const listeners = new Set<(op: DrawingOperation) => void>();
  let drag: Drag | undefined;
  let style: Style = { tool: "pen", color: "#000000ff", sizePx: 1, layerId: layer.id };

  function paint(stroke: Stroke, previous?: Point) {
    if (!previous) covered.fill(0);
    for (const p of stroke.points) {
      canvas.draw(stroke, previous ?? p, p, covered);
      previous = p;
    }
  }
  function restore() {
    canvas.clear();
    for (const entry of done) {
      if ("stroke" in entry) paint(entry.stroke);
      else paintMark(entry.mark);
    }
  }
  function paintMark(mark: Mark) {
    if (mark.kind === "shape") renderShape(canvas, mark.payload, covered);
    else if (mark.kind === "text") renderText(canvas, mark.payload, covered);
    else if (mark.kind === "clear") canvas.clear();
    else canvas.fill(mark.payload);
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
    if (layer?.locked) return { ok: false, code: "locked" };
    const open = unfinishedStroke();
    if (op.kind === "stroke") {
      const s = op.payload;
      if (s.layerId !== layer?.id) return invalid;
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
      const target = op.kind === "clear" ? op.payload.target : op.payload.layerId;
      if (open || (target !== "composite" && target !== layer?.id)) return invalid;
      paintMark(op);
      done.push({ id: op.opId, mark: op });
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
    if (!drag?.preview) return canvas;
    previewRaster ??= new Raster(doc.width, doc.height, doc.background);
    previewCoverage ??= new Uint8Array(doc.width * doc.height);
    previewRaster.copyFrom(canvas);
    renderShape(previewRaster, drag.preview, previewCoverage);
    return previewRaster;
  }
  return {
    getDocumentMeta: () => structuredClone(doc),
    sampleColor: (point) => visibleRaster().sampleColor(point),
    clear: () => apply({ ...envelope(), kind: "clear", payload: { target: layer.id } }, true),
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
        tool.layerId !== layer.id ||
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
      if (layer.locked) return { ok: false, code: "locked" };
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
