import assert from "node:assert/strict";
import { test } from "node:test";
import { createPenDocument } from "@jackbox/drawing-engine";
import { DRAWING_ENGINE_VERSION, DrawingDocument, LayerId, OperationId, type DrawingOperation } from "@jackbox/types/drawing";
import { createStudioDocument } from "../src/index.ts";
import { encodeStudioProject, forkStudioProject, restoreStudioProject } from "../src/project-format.ts";

test("studio project restores layers, pixels and undo history", async () => {
  const studio = createStudioDocument({ width: 32, height: 18, layerName: "Layer" });
  const operations: DrawingOperation[] = [];
  studio.engine.onCommittedOperation((op) => operations.push(op));
  const layerId = studio.engine.getActiveLayer();
  assert.ok(studio.engine.setTool({ tool: "pen", layerId, color: "#ff0000ff", sizePx: 3 }).ok);
  const point = { x: 0.5, y: 0.5, pressure: 1 };
  assert.ok(studio.engine.input({ kind: "down", pointerId: 1, point }).ok);
  assert.ok(studio.engine.input({ kind: "up", pointerId: 1, point }).ok);
  assert.ok(studio.engine.applyOperation({
    formatVersion: 1,
    drawingId: studio.initial.drawingId,
    opId: OperationId.parse(crypto.randomUUID()),
    baseRevision: studio.engine.getDocumentMeta().revision,
    kind: "layerCreate",
    payload: { id: LayerId.parse(crypto.randomUUID()), name: "Second" },
  }).ok);
  const bytes = await encodeStudioProject(studio.initial, operations);
  const restored = await restoreStudioProject(bytes);
  assert.deepEqual(restored.engine.getDocumentMeta(), studio.engine.getDocumentMeta());
  assert.equal(restored.engine.sampleColor(point), studio.engine.sampleColor(point));
  assert.ok(restored.engine.undo().ok);
  assert.ok(restored.engine.redo().ok);
});

test("studio project rejects truncated, corrupt and unsupported files", async () => {
  const studio = createStudioDocument({ width: 8, height: 8, layerName: "Layer" });
  const bytes = await encodeStudioProject(studio.initial, []);
  await assert.rejects(restoreStudioProject(bytes.slice(0, 20)));
  const version = bytes.slice();
  version[0] = 0;
  await assert.rejects(restoreStudioProject(version));
  const corrupt = bytes.slice();
  corrupt[corrupt.length - 1] = 0;
  await assert.rejects(restoreStudioProject(corrupt));
  const wrongId = bytes.slice();
  wrongId[8] = wrongId[8] === 97 ? 98 : 97;
  await assert.rejects(restoreStudioProject(wrongId));
});

test("legacy studio projects upgrade after pixel-verified replay", async () => {
  const studio = createStudioDocument({ width: 16, height: 12, layerName: "Layer" });
  const initial = DrawingDocument.parse({ ...studio.initial, engineVersion: "0.15.0" });
  const engine = createPenDocument(initial);
  const operations: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => operations.push(op));
  assert.ok(engine.clear().ok);
  const restored = await restoreStudioProject(await encodeStudioProject(initial, operations));
  assert.equal(restored.initial.engineVersion, DRAWING_ENGINE_VERSION);
  assert.equal(restored.engine.sampleColor({ x: .5, y: .5 }), engine.sampleColor({ x: .5, y: .5 }));
  assert.ok(restored.engine.undo().ok);
});

test("imported copies have independent identities and preserve undo targets", async () => {
  const studio = createStudioDocument({ width: 8, height: 8, layerName: "Layer" });
  const operations: DrawingOperation[] = [];
  studio.engine.onCommittedOperation((op) => operations.push(op));
  assert.ok(studio.engine.clear().ok);
  assert.ok(studio.engine.undo().ok);
  const copy = await forkStudioProject(studio.initial, operations);
  assert.notEqual(copy.initial.drawingId, studio.initial.drawingId);
  assert.ok(copy.operations.every((op) => op.drawingId === copy.initial.drawingId));
  assert.deepEqual(copy.engine.getDocumentMeta().orderedLayers, studio.engine.getDocumentMeta().orderedLayers);
  assert.ok(copy.engine.redo().ok);
  assert.equal(studio.engine.getDocumentMeta().revision, operations.length);
  const restored = await restoreStudioProject(await encodeStudioProject(copy.initial, copy.operations));
  assert.equal(restored.initial.drawingId, copy.initial.drawingId);
});
