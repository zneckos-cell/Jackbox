import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  CommittedOperation,
  DRAWING_ENGINE_VERSION,
  DrawingDocument,
  DrawingId,
  DrawingOperation,
  DrawingSnapshot,
  FrozenDrawingRef,
  LayerId,
  MAX_DRAWING_LAYERS,
  MAX_OPERATION_BYTES,
  OperationId,
  parseOperation,
  PreviewSegment,
} from "../src/drawing.ts";
import { ViewerContext } from "../src/platform.ts";
import { FakeClock, mockDrawingServer } from "../src/testing.ts";
import type { DrawingUpdate } from "../src/transport.ts";

const drawingId = DrawingId.parse(randomUUID());
const layerId = LayerId.parse(randomUUID());
const layer = { id: layerId, name: "Layer", visible: true, locked: false, opacity: 1, blendMode: "normal" };
const doc = {
  drawingId,
  formatVersion: 1,
  engineVersion: "0.1.0",
  width: 1920,
  height: 1080,
  background: "#ffffffff",
  revision: 0,
  orderedLayers: [layer],
  committedFilters: [{ target: layerId, preset: "invert", intensity: 1 }],
};
const op = { drawingId, baseRevision: 0, formatVersion: 1, opId: OperationId.parse(randomUUID()) };

test("D04 drawing documents and reorder operations enforce the ten-layer limit", () => {
  assert.equal(MAX_DRAWING_LAYERS, 10);
  const layers = Array.from({ length: 11 }, () => ({ ...layer, id: LayerId.parse(randomUUID()) }));
  assert.equal(DrawingDocument.safeParse({ ...doc, orderedLayers: layers.slice(0, 10), committedFilters: [] }).success, true);
  assert.equal(DrawingDocument.safeParse({ ...doc, orderedLayers: layers, committedFilters: [] }).success, false);
  const reorder = (index: number) => DrawingOperation.safeParse({ ...op, kind: "layerReorder", payload: { layerId, index } }).success;
  assert.equal(reorder(9), true);
  assert.equal(reorder(10), false);
});
const brush = {
  layerId,
  tool: "pen",
  color: "#123456ff",
  sizePx: 6,
  points: [{ x: 0.4, y: 1, pressure: 0.5 }],
};
const preview = PreviewSegment.parse({ ...op, ...brush, sequence: 0 });
const stroke = DrawingOperation.parse({
  ...op,
  kind: "stroke",
  payload: { ...brush, strokeId: op.opId, last: true },
});
const clear = DrawingOperation.parse({
  ...op,
  opId: randomUUID(),
  baseRevision: 1,
  kind: "clear",
  payload: { target: layerId },
});
const snapshot = DrawingSnapshot.parse({
  drawingId,
  documentVersion: 1,
  revision: 0,
  bytesRef: randomUUID(),
  byteLength: 4,
  createdAt: 0,
  contentHash: "df3f619804a92fdb4057192dc43dd748ea778adc52bc498ce80524c014b81119",
});

function fixture() {
  const clock = new FakeClock(1000);
  const writer = ViewerContext.parse({
    roomId: randomUUID(),
    sessionId: randomUUID(),
    playerId: randomUUID(),
    phaseRevision: 2,
    subject: { kind: "guest", guestId: randomUUID() },
    role: "active",
    permissions: ["draw"],
    assignedDrawingIds: [drawingId],
  });
  const spectator = ViewerContext.parse({
    ...writer,
    subject: { kind: "account", accountId: randomUUID() },
    playerId: randomUUID(),
    role: "spectator",
    permissions: ["watch"],
  });
  const finalImageRef = FrozenDrawingRef.shape.finalImageRef.parse(randomUUID());
  const { connect } = mockDrawingServer({
    ...writer,
    writerId: writer.playerId,
    clock,
    deadlineMs: 2000,
    snapshot,
    bytes: new Uint8Array(4),
    finalImageRef,
  });
  return {
    clock,
    connect,
    writer,
    spectator,
    author: connect(() => writer),
    reader: connect(() => spectator),
  };
}

test("D04/D05 document order is unique and filters target known layers", () => {
  assert.deepEqual(DrawingDocument.parse(doc), doc);
  assert.equal(DrawingDocument.parse({ ...doc, engineVersion: DRAWING_ENGINE_VERSION }).engineVersion, DRAWING_ENGINE_VERSION);
  for (const patch of [
    { orderedLayers: [layer, layer] },
    { orderedLayers: [] },
    { width: 0 },
    { width: 4096, height: 4096 },
    { engineVersion: "1.0.0" },
    { formatVersion: 2 },
    { orderedLayers: [{ ...layer, id: randomUUID() }] },
    { orderedLayers: [{ ...layer, opacity: 1.01 }] },
  ])
    assert.equal(DrawingDocument.safeParse({ ...doc, ...patch }).success, false);
});

test("D04 nonnormal blending requires engine version 0.6", () => {
  const orderedLayers = [{ ...layer, blendMode: "multiply" }];
  for (const engineVersion of ["0.1.0", "0.2.0", "0.3.0", "0.4.0", "0.5.0"])
    assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion, orderedLayers }).success, false);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: "0.6.0", orderedLayers }).success, true);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: "0.7.0", orderedLayers }).success, true);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: "0.8.0", orderedLayers }).success, true);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: "0.9.0", orderedLayers }).success, true);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: DRAWING_ENGINE_VERSION, orderedLayers }).success, true);
});

test("D05 vivid metadata requires engine version 0.7", () => {
  const committedFilters = [{ target: layer.id, preset: "vivid", intensity: 1 }];
  for (const engineVersion of ["0.1.0", "0.2.0", "0.3.0", "0.4.0", "0.5.0", "0.6.0"])
    assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion, committedFilters }).success, false);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: "0.7.0", committedFilters }).success, true);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: "0.8.0", committedFilters }).success, true);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: "0.9.0", committedFilters }).success, true);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: DRAWING_ENGINE_VERSION, committedFilters }).success, true);
});

test("D05 pixelate metadata requires engine version 0.8", () => {
  const committedFilters = [{ target: layer.id, preset: "pixelate", intensity: 1 }];
  for (const engineVersion of ["0.1.0", "0.2.0", "0.3.0", "0.4.0", "0.5.0", "0.6.0", "0.7.0"])
    assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion, committedFilters }).success, false);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: "0.8.0", committedFilters }).success, true);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: DRAWING_ENGINE_VERSION, committedFilters }).success, true);
});

test("D05 blur metadata requires engine version 0.9", () => {
  const committedFilters = [{ target: layer.id, preset: "blur", intensity: 1 }];
  for (const engineVersion of ["0.1.0", "0.2.0", "0.3.0", "0.4.0", "0.5.0", "0.6.0", "0.7.0", "0.8.0"])
    assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion, committedFilters }).success, false);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: "0.9.0", committedFilters }).success, true);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: DRAWING_ENGINE_VERSION, committedFilters }).success, true);
});

test("D05 neon metadata requires engine version 0.10", () => {
  const committedFilters = [{ target: layer.id, preset: "neon", intensity: 1 }];
  for (const engineVersion of ["0.1.0", "0.2.0", "0.3.0", "0.4.0", "0.5.0", "0.6.0", "0.7.0", "0.8.0", "0.9.0"])
    assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion, committedFilters }).success, false);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: "0.10.0", committedFilters }).success, true);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: DRAWING_ENGINE_VERSION, committedFilters }).success, true);
});

test("D05 composite filters require engine version 0.13", () => {
  const committedFilters = [{ target: "composite", preset: "invert", intensity: 1 }];
  for (const engineVersion of ["0.1.0", "0.9.0", "0.10.0", "0.11.0", "0.12.0"])
    assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion, committedFilters }).success, false);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: DRAWING_ENGINE_VERSION, committedFilters }).success, true);
});

test("D05 sepia metadata requires engine version 0.3", () => {
  const committedFilters = [{ target: layer.id, preset: "sepia", intensity: 1 }];
  for (const engineVersion of ["0.1.0", "0.2.0"])
    assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion, committedFilters }).success, false);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: "0.3.0", committedFilters }).success, true);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: "0.2.0", committedFilters: [{ ...committedFilters[0], preset: "grayscale" }] }).success, true);
});

test("D05 contrast metadata requires engine version 0.4", () => {
  const committedFilters = [{ target: layer.id, preset: "contrast", intensity: 1 }];
  for (const engineVersion of ["0.1.0", "0.2.0", "0.3.0"])
    assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion, committedFilters }).success, false);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: DRAWING_ENGINE_VERSION, committedFilters }).success, true);
  assert.equal(DrawingDocument.safeParse({ ...doc, engineVersion: "0.4.0", committedFilters }).success, true);
});

test("D09/SEC02 reject external images, invalid bytes and out-of-bounds operations", () => {
  assert.deepEqual(parseOperation(new TextEncoder().encode(JSON.stringify(stroke))), stroke);
  assert.throws(() => parseOperation(new Uint8Array(MAX_OPERATION_BYTES + 1)), /operationTooLarge/);
  assert.throws(() => parseOperation(Uint8Array.of(0xff)));
  for (const patch of [
    { kind: "importImage" },
    { kind: "pasteInternalPatch", payload: { url: "external" } },
    { formatVersion: 99 },
    { baseRevision: -1 },
    { resultingRevision: 99 },
    { owner: randomUUID() },
    ...[
      { points: [] },
      { points: Array(513).fill(brush.points[0]) },
      { sizePx: Infinity },
      { points: [{ x: 2, y: 0, pressure: 1 }] },
      { color: "red" },
      { sizePx: 0 },
    ].map((fields) => ({ payload: { ...stroke.payload, ...fields } })),
  ])
    assert.equal(DrawingOperation.safeParse({ ...stroke, ...patch }).success, false);
  assert.equal(CommittedOperation.safeParse({ operation: stroke, resultingRevision: 2 }).success, false);
  assert.equal(
    DrawingSnapshot.safeParse({ ...snapshot, bytesRef: "https://example.invalid" }).success,
    false,
  );
  assert.equal(DrawingSnapshot.safeParse({ ...snapshot, contentHash: "short" }).success, false);
});

test("S02 preview does not consume revision, retries commit once, conflicting IDs fail", async () => {
  const { author, reader } = fixture();
  const updates: DrawingUpdate[] = [];
  const stop = reader.subscribeAuthorizedDrawing(drawingId, 0, (event) => updates.push(event));
  await author.publishPreview(preview);
  const receipt = await author.appendAuthenticatedOps([stroke]);
  assert.deepEqual(await author.appendAuthenticatedOps([stroke]), receipt);
  await assert.rejects(author.appendAuthenticatedOps([{ ...clear, opId: op.opId }]), /conflict/);
  stop();
  await author.appendAuthenticatedOps([clear]);
  assert.deepEqual(
    updates.map((event) => event.kind),
    ["preview", "commit"],
  );
  assert.equal(receipt[0]?.resultingRevision, 1);
});

test("S01/S02 snapshot cursor replays a gap, invalid batch leaves no partial change", async () => {
  const { reader, author } = fixture();
  await assert.rejects(author.appendAuthenticatedOps([stroke, { ...clear, baseRevision: 5 }]), /gap/);
  assert.throws(() => reader.subscribeAuthorizedDrawing(drawingId, 1, () => {}), /gap/);
  await author.appendAuthenticatedOps([stroke, clear]);
  const { cursor, bytes } = await reader.fetchSnapshotAndCursor(drawingId);
  bytes[0] = 9;
  assert.equal((await reader.fetchSnapshotAndCursor(drawingId)).bytes[0], 0);
  const seen: number[] = [];
  reader.subscribeAuthorizedDrawing(drawingId, cursor, (event) => {
    if (event.kind === "commit") seen.push(event.entry.resultingRevision);
  });
  assert.deepEqual(seen, [1, 2]);
});

test("SEC01/S03 absence, wrong room, session, phase, drawing and unassigned host deny reads", async () => {
  const { connect, writer, author } = fixture();
  for (const viewer of [
    null,
    ...[
      { roomId: randomUUID() },
      { sessionId: randomUUID() },
      { phaseRevision: 1 },
      { permissions: ["admin"] },
      { assignedDrawingIds: [] },
    ].map((patch) => ViewerContext.parse({ ...writer, ...patch })),
  ]) {
    const client = connect(() => viewer);
    await assert.rejects(client.fetchSnapshotAndCursor(drawingId), /denied/);
    assert.throws(() => client.subscribeAuthorizedDrawing(drawingId, 0, () => {}), /denied/);
  }
  await assert.rejects(author.fetchSnapshotAndCursor(DrawingId.parse(randomUUID())), /denied/);
});

test("S04/S05 spectator cannot write and revocation suppresses further updates", async () => {
  const { connect, spectator, author, reader } = fixture();
  let current: ViewerContext | null = spectator;
  const seen: string[] = [];
  connect(() => current).subscribeAuthorizedDrawing(drawingId, 0, (e) => seen.push(e.kind));
  await assert.rejects(reader.appendAuthenticatedOps([stroke]), /denied/);
  await assert.rejects(reader.publishPreview(preview), /denied/);
  await assert.rejects(reader.submitFinal(drawingId, 0), /denied/);
  current = null;
  await author.appendAuthenticatedOps([stroke, clear]);
  assert.deepEqual(seen, ["revoked"]);
});

test("S03 writer assignment is bound to the current player even for an active host", async () => {
  const { connect, writer } = fixture();
  const otherHost = ViewerContext.parse({
    ...writer,
    playerId: randomUUID(),
    permissions: ["draw", "admin"],
  });
  const client = connect(() => otherHost);
  await assert.rejects(client.fetchSnapshotAndCursor(drawingId), /denied/);
  await assert.rejects(client.appendAuthenticatedOps([stroke]), /denied/);
});

test("G03/G04 mock accepts before deadline and refuses at the exact boundary", async () => {
  const { clock, author } = fixture();
  assert.throws(() => clock.advance(-1));
  clock.advance(999);
  await author.appendAuthenticatedOps([stroke]);
  clock.advance(1);
  await assert.rejects(author.appendAuthenticatedOps([clear]), /expired/);
  await assert.rejects(author.submitFinal(drawingId, 1), /expired/);
});

test("G04 final freezes only the current revision", async () => {
  const { author } = fixture();
  await assert.rejects(author.submitFinal(drawingId, 1), /gap/);
  const frozen = await author.submitFinal(drawingId, 0);
  assert.equal(frozen.revision, 0);
  assert.deepEqual(await author.submitFinal(drawingId, 0), frozen);
  await assert.rejects(author.appendAuthenticatedOps([stroke]), /expired/);
});
