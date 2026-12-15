import assert from "node:assert/strict";
import { test } from "node:test";
import { createStudioDocument, createStudioProjectStore } from "../src/index.ts";

test("invalid metadata never opens the project database", async () => {
  let opened = false;
  const factory = { open() { opened = true; throw Error("unexpectedOpen"); } } as unknown as IDBFactory;
  const store = createStudioProjectStore(factory);
  const studio = createStudioDocument({ width: 8, height: 8, layerName: "Layer" });
  for (const name of ["", "  ", "<script>", "a\u0000b", "x".repeat(81)]) {
    await assert.rejects(store.save({ name, initial: studio.initial, operations: [], expectedVersion: null }), /invalidProjectName/);
  }
  for (const expectedVersion of [0, -1, 1.5, Number.MAX_SAFE_INTEGER]) {
    await assert.rejects(store.save({ name: "Study", initial: studio.initial, operations: [], expectedVersion }), /invalidProjectVersion/);
  }
  await assert.rejects(store.load("invalid" as typeof studio.initial.drawingId));
  assert.equal(opened, false);
});

test("storage failures are reported without changing the drawing", async () => {
  const factory = { open() { throw Error("storageUnavailable"); } } as unknown as IDBFactory;
  const store = createStudioProjectStore(factory);
  const studio = createStudioDocument({ width: 8, height: 8, layerName: "Layer" });
  await assert.rejects(store.list(), /storageUnavailable/);
  await assert.rejects(store.save({ name: "Study", initial: studio.initial, operations: [], expectedVersion: null }), /storageUnavailable/);
  assert.equal(studio.engine.getDocumentMeta().revision, 0);
});
