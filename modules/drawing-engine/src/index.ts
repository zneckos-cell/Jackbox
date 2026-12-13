import {
  CommittedOperation,
  DrawingDocument,
  DrawingOperation,
  OperationId,
  type DrawingEngine,
  type DrawingResult,
} from "@jackbox/types/drawing";
import { Raster, type Stroke, type Point } from "./raster.ts";

type PenDocument = Pick<
  DrawingEngine,
  | "getDocumentMeta"
  | "input"
  | "setTool"
  | "render"
  | "applyOperation"
  | "onCommittedOperation"
  | "replay"
  | "undo"
  | "redo"
>;
type Group = { id: OperationId; stroke: Stroke };
type Style = Pick<Stroke, "tool" | "color" | "sizePx" | "layerId">;
type Drag = { pointerId: number; points: Point[] };
const invalid: DrawingResult = { ok: false, code: "invalidOperation" };
const ok: DrawingResult = { ok: true, value: undefined };
const nextId = () => OperationId.parse(crypto.randomUUID());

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
    for (const entry of done) paint(entry.stroke);
  }
  function apply(raw: DrawingOperation, emit: boolean, alreadyPainted = false): DrawingResult {
    const result = DrawingOperation.safeParse(raw);
    if (!result.success || drag) return invalid;
    const op = result.data;
    if (op.drawingId !== doc.drawingId || seen.has(op.opId)) return invalid;
    if (op.baseRevision !== doc.revision) return { ok: false, code: "revisionGap" };
    if (layer?.locked) return { ok: false, code: "locked" };
    const tail = done.at(-1);
    const open = tail && !tail.stroke.last ? tail : undefined;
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
  return {
    getDocumentMeta: () => structuredClone(doc),
    render: (target) => canvas.render(target),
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
        done.at(-1)?.stroke.last === false ||
        (tool.tool !== "pen" && tool.tool !== "brush" && tool.tool !== "eraser") ||
        tool.layerId !== layer.id ||
        !/^#[0-9a-f]{8}$/i.test(tool.color) ||
        !Number.isInteger(tool.sizePx) ||
        tool.sizePx < 1 ||
        tool.sizePx > 100
      )
        return invalid;
      style = { tool: tool.tool, color: tool.color, layerId: tool.layerId, sizePx: tool.sizePx };
      return ok;
    },
    input({ kind, pointerId, point }) {
      if (layer.locked) return { ok: false, code: "locked" };
      if (kind === "cancel") {
        if (drag?.pointerId !== pointerId) return invalid;
        drag = undefined;
        restore();
        return ok;
      }
      if (![point.x, point.y, point.pressure].every((v) => Number.isFinite(v) && v >= 0 && v <= 1))
        return invalid;
      const sample = { x: point.x, y: point.y, pressure: point.pressure };
      if (kind === "down") {
        if (drag || done.at(-1)?.stroke.last === false) return invalid;
        drag = { pointerId, points: [] };
        covered.fill(0);
      }
      if (!drag || drag.pointerId !== pointerId) return invalid;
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
