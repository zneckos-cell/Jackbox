import assert from "node:assert/strict";
import { test } from "node:test";
import { createStudioDocument } from "../src/index.ts";

test("studio creates independent validated local documents", () => {
  const first = createStudioDocument({ width: 32, height: 18, layerName: "Lager 1" });
  const second = createStudioDocument({ width: 32, height: 18, layerName: "Lager 1" });
  assert.notEqual(first.initial.drawingId, second.initial.drawingId);
  assert.notEqual(first.initial.orderedLayers[0]?.id, second.initial.orderedLayers[0]?.id);
  assert.equal(first.engine.getDocumentMeta().width, 32);
  assert.equal(first.engine.getDocumentMeta().height, 18);
  assert.equal(first.engine.getDocumentMeta().revision, 0);
  assert.equal(first.initial.orderedLayers.length, 1);
});

test("studio rejects invalid sizes before creating a document", () => {
  for (const size of [
    { width: 0, height: 10 },
    { width: 1.5, height: 10 },
    { width: 4097, height: 1 },
    { width: 4096, height: 4096 },
    { width: Number.NaN, height: 10 },
  ]) assert.throws(() => createStudioDocument({ ...size, layerName: "Lager 1" }));
});

test("studio drawing and undo stay local to their document", () => {
  const first = createStudioDocument({ width: 32, height: 18, layerName: "Lager 1" });
  const second = createStudioDocument({ width: 32, height: 18, layerName: "Lager 1" });
  const layerId = first.engine.getActiveLayer();
  assert.ok(first.engine.setTool({ tool: "pen", layerId, color: "#ff0000ff", sizePx: 3 }).ok);
  const point = { x: 0.5, y: 0.5, pressure: 1 };
  assert.ok(first.engine.input({ kind: "down", pointerId: 1, point }).ok);
  assert.ok(first.engine.input({ kind: "up", pointerId: 1, point }).ok);
  assert.ok(first.engine.getDocumentMeta().revision > 0);
  assert.equal(second.engine.getDocumentMeta().revision, 0);
  assert.ok(first.engine.undo().ok);
  assert.ok(first.engine.redo().ok);
});

test("PNG export reports unavailable canvas in the Node test environment", async () => {
  const studio = createStudioDocument({ width: 16, height: 9, layerName: "Lager 1" });
  const result = await studio.exportPNG();
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "unsupportedVersion");
  assert.equal(studio.engine.getDocumentMeta().revision, 0);
});
