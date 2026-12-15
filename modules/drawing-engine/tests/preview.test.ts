import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, type DrawingOperation, type PreviewSegment } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";

test("cumulative previews are bounded, ordered and never change the document", () => {
  const layerId = crypto.randomUUID();
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(), formatVersion: 1, engineVersion: "0.14.0", revision: 0,
    width: 64, height: 32, background: "#ffffffff", committedFilters: [],
    orderedLayers: [{ id: layerId, name: "Layer", locked: false, visible: true, opacity: 1, blendMode: "normal" }],
  });
  const source = createPenDocument(initial);
  const observer = createPenDocument(initial);
  const segments: PreviewSegment[] = [];
  const operations: DrawingOperation[] = [];
  const unsubscribe = source.onPreviewSegment((s) => segments.push(s));
  source.onCommittedOperation((op) => operations.push(op));
  const pixels = () => {
    let data: Uint8ClampedArray | undefined;
    observer.render({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (image: { data: Uint8ClampedArray }) => { data = image.data; },
    } as unknown as CanvasRenderingContext2D);
    return Uint8ClampedArray.from(data ?? []);
  };
  const blank = pixels();
  assert.ok(source.setTool({ tool: "pen", layerId: initial.orderedLayers[0]?.id ?? (() => { throw Error("layer"); })(),
    color: "#ff0000ff", sizePx: 3 }).ok);
  for (let i = 0; i <= 100; i++) assert.ok(source.input({
    kind: i === 0 ? "down" : "move", pointerId: 1, point: { x: i / 100, y: 0.5, pressure: 1 },
  }).ok);
  const first = segments[0];
  const last = segments.at(-1);
  assert.ok(first && last);
  assert.equal(first.opId, last.opId);
  assert.ok(last.sequence > first.sequence);
  assert.equal(last.points.length, 64);
  assert.deepEqual(last.points[0], first.points[0]);
  observer.showPreview(last);
  const preview = pixels();
  assert.notDeepEqual(preview, blank);
  observer.showPreview(first);
  assert.deepEqual(pixels(), preview);
  assert.equal(observer.getDocumentMeta().revision, 0);
  assert.ok(source.input({ kind: "up", pointerId: 1, point: { x: 1, y: 0.5, pressure: 1 } }).ok);
  const committed = operations[0];
  assert.ok(committed);
  assert.equal(committed.opId, first.opId);
  assert.ok(observer.replay({ operation: committed, resultingRevision: 1 }).ok);
  assert.equal(observer.getDocumentMeta().revision, 1);
  observer.showPreview(last);
  const committedPixels = pixels();
  observer.clearPreviews();
  assert.deepEqual(pixels(), committedPixels);
  unsubscribe();
});
