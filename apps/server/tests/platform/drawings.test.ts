import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { PGlite } from "@electric-sql/pglite";
import { ViewerContext } from "@jackbox/types";
import { DRAWING_ENGINE_VERSION, DrawingDocument, LayerId } from "@jackbox/types/drawing";
import type { PoolClient } from "pg";
import { DrawingStore, type DrawingAccess } from "../../src/platform/drawings.ts";
import { ServerConflict, ServerDenied } from "../../src/repository.ts";

test("trusted drawing journal enforces ownership, layers, deadlines and immutable server-rendered finals", async () => {
  const db = new PGlite();
  const client = { query: (sql: string, args?: unknown[]) => db.query(sql, args) } as unknown as PoolClient;
  const id = () => randomUUID();
  const sessionId = id();
  const playerId = id();
  const layerId = id();
  const drawingId = id();
  const initial = DrawingDocument.parse({
    drawingId, formatVersion: 1, engineVersion: "0.14.0", revision: 0, width: 8, height: 8,
    background: "#ffffffff", committedFilters: [],
    orderedLayers: [{ id: layerId, name: "Layer", locked: false, visible: true, opacity: 1, blendMode: "normal" }],
  });
  const viewer = ViewerContext.parse({ subject: { kind: "guest", guestId: id() }, playerId, roomId: id(),
    sessionId, role: "active", permissions: ["draw"], assignedDrawingIds: [drawingId], phaseRevision: 1 });
  const access: DrawingAccess = { viewer, phase: "draw", phaseRevision: 1,
    clock: { paused: false, deadlineMs: Date.now() + 60_000 }, drawingId: initial.drawingId,
    writableLayers: initial.orderedLayers.map((layer) => layer.id) };
  const operation = { formatVersion: 1, drawingId, opId: id(), baseRevision: 0, kind: "shape",
    payload: { layerId, shape: "rectangle", start: { x: 0, y: 0, pressure: 1 },
      end: { x: 1, y: 1, pressure: 1 }, color: "#ff0000ff", sizePx: 1, filled: true } };
  try {
    await db.exec("CREATE TABLE jb_sessions(id text PRIMARY KEY)");
    await db.query("INSERT INTO jb_sessions(id) VALUES($1)", [sessionId]);
    const schema = new URL("../../schema-drawings.sql", import.meta.url);
    await db.exec(await readFile(existsSync(schema) ? schema : new URL("../../../schema-drawings.sql", import.meta.url), "utf8"));
    const store = new DrawingStore(client);
    await store.create(access, initial);
    await assert.rejects(store.append({ ...access, writableLayers: [] }, [operation]), ServerDenied);
    await assert.rejects(store.append({ ...access, viewer: { ...viewer, playerId: id() as typeof viewer.playerId } }, [operation]), ServerDenied);
    await assert.rejects(store.append({ ...access, clock: { paused: false, deadlineMs: 0 } }, [operation]), ServerConflict);
    const resumed = { ...access, phaseRevision: 3, viewer: { ...viewer, phaseRevision: 3 } };
    await assert.rejects(store.append({ ...access,
      clock: { paused: true, pausedRemainingMs: 1000 } }, [operation]), ServerConflict);
    assert.equal(await store.append(resumed, [operation]), 1);
    await assert.rejects(store.freeze(access, 0), ServerConflict);
    const frozen = await store.freeze(resumed, 1);
    assert.deepEqual(await store.freeze(resumed, 1), frozen);
    await assert.rejects(store.append(access, [operation]), ServerConflict);
    const row = (await db.query<{ png: Uint8Array }>("SELECT png FROM jb_drawings")).rows[0];
    assert.ok(row);
    const png = Buffer.from(row.png);
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    const idat = png.indexOf(Buffer.from("IDAT"));
    const length = png.readUInt32BE(idat - 4);
    const rgba = inflateSync(png.subarray(idat + 4, idat + 4 + length));
    assert.equal(rgba.length, 8 * (8 * 4 + 1));
    assert.deepEqual([...rgba.subarray(1, 5)], [255, 0, 0, 255]);
    const selectionDrawing = DrawingDocument.parse({ ...initial, drawingId: id(), engineVersion: DRAWING_ENGINE_VERSION });
    const selectionAccess: DrawingAccess = { ...access, drawingId: selectionDrawing.drawingId,
      viewer: { ...viewer, assignedDrawingIds: [selectionDrawing.drawingId] } };
    await store.create(selectionAccess, selectionDrawing);
    const copiedLayer = LayerId.parse(id());
    const copyId = id();
    const corner = { x: 0, y: 0, pressure: 1 };
    const copy = { formatVersion: 1, drawingId: selectionDrawing.drawingId, opId: copyId, baseRevision: 0,
      kind: "selectionTransform", payload: { layerId, from: corner, to: { ...corner, x: 1, y: 1 },
        degrees: 90, translation: { x: 0, y: 0 }, mode: "copy", newLayerId: copiedLayer, name: "Copy" } };
    await assert.rejects(store.append({ ...selectionAccess, writableLayers: [] }, [copy]), ServerDenied);
    await assert.rejects(store.append(selectionAccess, [{ ...copy, payload: { ...copy.payload, newLayerId: layerId } }]), ServerConflict);
    let selectionRevision = await store.append(selectionAccess, [copy]);
    const historyOp = (kind: string, baseRevision: number) => ({ formatVersion: 1, drawingId: selectionDrawing.drawingId,
      opId: id(), baseRevision, kind, payload: { targetOpId: copyId } });
    await assert.rejects(store.append(selectionAccess, [historyOp("undo", selectionRevision)]), ServerDenied);
    selectionRevision = await store.append({ ...selectionAccess, writableLayers: [...selectionAccess.writableLayers, copiedLayer] }, [
      historyOp("undo", selectionRevision), historyOp("redo", selectionRevision + 1),
    ]);
    assert.equal(selectionRevision, 3);
    const nextDrawing = id();
    const nextLayer = LayerId.parse(id());
    const nextViewer = ViewerContext.parse({ ...viewer, playerId: id(), assignedDrawingIds: [nextDrawing], phaseRevision: 2 });
    const next: DrawingAccess = { ...access, viewer: nextViewer, phaseRevision: 2,
      drawingId: nextViewer.assignedDrawingIds[0] ?? initial.drawingId, writableLayers: [nextLayer] };
    const created = await store.createFromFrozen(next, frozen, { lockPrevious: true, newLayerId: nextLayer, layerName: "Next" });
    assert.equal(created.layerOwners[access.writableLayers[0] ?? nextLayer], viewer.playerId);
    assert.equal(created.layerOwners[nextLayer], nextViewer.playerId);
    await assert.rejects(store.append(next, [{ formatVersion: 1, drawingId: nextDrawing, opId: id(),
      baseRevision: created.revision, kind: "undo", payload: { targetOpId: operation.opId } }]), ServerDenied);
    const nextOp = { ...operation, drawingId: nextDrawing, opId: id(), baseRevision: created.revision };
    await assert.rejects(store.append({ ...next, writableLayers: [...next.writableLayers, ...access.writableLayers] }, [nextOp]), ServerDenied);
    assert.equal(await store.append(next, [{ ...nextOp, payload: { ...nextOp.payload, layerId: nextLayer,
      color: "#0000ff80" } }]), created.revision + 1);
    let revision = created.revision + 1;
    const make = (kind: string, payload: unknown, baseRevision: number, opId = id()) =>
      ({ formatVersion: 1, drawingId: nextDrawing, opId, baseRevision, kind, payload });
    const extraLayer = LayerId.parse(id());
    const markId = id();
    const createId = id();
    const extraAccess: DrawingAccess = { ...next, writableLayers: [nextLayer] };
    revision = await store.append(extraAccess, [make("layerCreate", { id: extraLayer, name: "Extra" }, revision, createId)]);
    const editing = { ...next, writableLayers: [nextLayer, extraLayer] };
    revision = await store.append(editing, [make("undo", { targetOpId: createId }, revision),
      make("redo", { targetOpId: createId }, revision + 1)]);
    const restoredOwners = (await db.query<{ layer_owners: Record<string, string> }>(
      "SELECT layer_owners FROM jb_drawings WHERE drawing_id=$1", [nextDrawing],
    )).rows[0]?.layer_owners;
    assert.equal(restoredOwners?.[extraLayer], nextViewer.playerId);
    const mark = make("shape", { ...nextOp.payload, layerId: extraLayer }, revision, markId);
    revision = await store.append(editing, [mark]);
    await assert.rejects(store.append(next, [make("undo", { targetOpId: markId }, revision)]), ServerDenied);
    await db.query("UPDATE jb_drawings SET operation_actors=jsonb_set(operation_actors,ARRAY[$2::text],to_jsonb($3::text)) WHERE drawing_id=$1",
      [nextDrawing, markId, viewer.playerId]);
    await assert.rejects(store.append(editing, [make("undo", { targetOpId: markId }, revision)]), ServerDenied);
    await db.query("UPDATE jb_drawings SET operation_actors=jsonb_set(operation_actors,ARRAY[$2::text],to_jsonb($3::text)) WHERE drawing_id=$1",
      [nextDrawing, markId, nextViewer.playerId]);
    // The authority supplies the new layer in the next request.
    revision = await store.append(editing, [make("undo", { targetOpId: markId }, revision),
      make("redo", { targetOpId: markId }, revision + 1)]);
    const filterId = id();
    const removeId = id();
    revision = await store.append(editing, [make("filterApply", { target: extraLayer, preset: "invert", intensity: 1 }, revision, filterId),
      make("undo", { targetOpId: filterId }, revision + 1), make("redo", { targetOpId: filterId }, revision + 2),
      make("filterRemove", { index: 0 }, revision + 3, removeId), make("undo", { targetOpId: removeId }, revision + 4),
      make("redo", { targetOpId: removeId }, revision + 5)]);
    const clearId = id();
    revision = await store.append(editing, [make("clear", { target: extraLayer }, revision, clearId),
      make("undo", { targetOpId: clearId }, revision + 1), make("redo", { targetOpId: clearId }, revision + 2)]);
    const renameId = id();
    revision = await store.append(editing, [make("layerRename", { layerId: extraLayer, name: "Renamed" }, revision, renameId),
      make("undo", { targetOpId: renameId }, revision + 1), make("redo", { targetOpId: renameId }, revision + 2)]);
    const duplicateId = id();
    const duplicateLayer = LayerId.parse(id());
    const duplicateAccess = { ...editing, writableLayers: [...editing.writableLayers, duplicateLayer] };
    revision = await store.append(duplicateAccess, [
      make("layerDuplicate", { layerId: extraLayer, newLayerId: duplicateLayer }, revision, duplicateId),
      make("undo", { targetOpId: duplicateId }, revision + 1),
      make("redo", { targetOpId: duplicateId }, revision + 2),
      make("undo", { targetOpId: duplicateId }, revision + 3),
    ]);
    const afterDuplicate = (await db.query<{ layer_owners: Record<string, string> }>(
      "SELECT layer_owners FROM jb_drawings WHERE drawing_id=$1", [nextDrawing],
    )).rows[0]?.layer_owners;
    assert.equal(afterDuplicate?.[duplicateLayer], undefined);
    await assert.rejects(store.append(editing, [make("filterApply", { target: "composite", preset: "invert", intensity: 1 }, revision)]), ServerDenied);
    await assert.rejects(store.append({ ...editing, writableLayers: [...editing.writableLayers, ...access.writableLayers] },
      [make("layerLock", { layerId: access.writableLayers[0], locked: false }, revision)]), ServerDenied);
    await assert.rejects(store.append(editing, [make("layerMerge", { layerId: extraLayer, into: access.writableLayers[0] }, revision)]), ServerDenied);
    await assert.rejects(store.append(editing, [make("pasteInternalPatch", { layerId: extraLayer,
      sourceLayerId: access.writableLayers[0], from: { x: 0, y: 0, pressure: 1 },
      to: { x: 1, y: 1, pressure: 1 }, at: { x: 0, y: 0, pressure: 1 } }, revision)]), ServerDenied);
    revision = await store.append(editing, [make("layerLock", { layerId: extraLayer, locked: true }, revision)]);
    await assert.rejects(store.append(next, [make("layerLock", { layerId: extraLayer, locked: false }, revision)]), ServerDenied);
    await assert.rejects(store.append({ ...editing, writableLayers: [...editing.writableLayers, ...access.writableLayers] },
      [make("layerLock", { layerId: access.writableLayers[0], locked: false }, revision)]), ServerDenied);
    revision = await store.append(editing, [make("layerLock", { layerId: extraLayer, locked: false }, revision),
      make("layerLock", { layerId: extraLayer, locked: true }, revision + 1)]);
    await assert.rejects(store.createFromFrozen(next, { ...frozen, finalImageRef: nextViewer.playerId as unknown as typeof frozen.finalImageRef },
      { lockPrevious: false, newLayerId: nextLayer, layerName: "Next" }), ServerConflict);
    let predecessor = await store.freeze(next, revision);
    const predecessorPng = (await db.query<{ png: Uint8Array }>(
      "SELECT png FROM jb_drawings WHERE drawing_id=$1", [next.drawingId],
    )).rows[0]?.png;
    assert.ok(predecessorPng);
    let current = next;
    for (let step = 2; step < 12; step++) {
      const drawingId = id();
      const layerId = LayerId.parse(id());
      const viewer = ViewerContext.parse({ ...current.viewer, playerId: id(), assignedDrawingIds: [drawingId],
        phaseRevision: step + 1 });
      current = { ...access, viewer, drawingId: viewer.assignedDrawingIds[0] ?? initial.drawingId,
        phaseRevision: step + 1, writableLayers: [layerId] };
      const continuation = await store.createFromFrozen(current, predecessor, { lockPrevious: true, newLayerId: layerId, layerName: "Next" });
      predecessor = await store.freeze(current, continuation.revision);
    }
    const records = (await db.query<{ png: Uint8Array; layer_owners: Record<string, string | string[]> }>(
      "SELECT png,layer_owners FROM jb_drawings WHERE drawing_id=$1", [current.drawingId],
    )).rows;
    assert.ok(records[0]);
    assert.deepEqual(Buffer.from(records[0].png), Buffer.from(predecessorPng));
    assert.ok(Object.values(records[0].layer_owners).some((owners) => Array.isArray(owners) && owners.length > 1));
    // An editable relay also has to continue past the ten-layer limit.
    let editablePredecessor = frozen;
    for (let step = 1; step < 12; step++) {
      const drawingId = id();
      const layerId = LayerId.parse(id());
      const actor = ViewerContext.parse({ ...viewer, playerId: id(), assignedDrawingIds: [drawingId], phaseRevision: step + 1 });
      const editable = { ...access, viewer: actor, drawingId: actor.assignedDrawingIds[0] ?? initial.drawingId,
        phaseRevision: step + 1, writableLayers: [layerId] };
      const continuation = await store.createFromFrozen(editable, editablePredecessor, {
        lockPrevious: false, newLayerId: layerId, layerName: "Next",
      });
      editablePredecessor = await store.freeze(editable, continuation.revision);
    }
    const editablePng = (await db.query<{ png: Uint8Array }>(
      "SELECT png FROM jb_drawings WHERE drawing_id=$1", [editablePredecessor.drawingId],
    )).rows[0]?.png;
    assert.ok(editablePng);
    assert.deepEqual(Buffer.from(editablePng), Buffer.from(png));
    const complexId = id();
    const complexLayers = Array.from({ length: 10 }, (_, index) => ({
      id: id(), name: `Layer ${index}`, locked: false, visible: index !== 4,
      opacity: 1, blendMode: "normal",
    }));
    const complex = DrawingDocument.parse({ ...initial, drawingId: complexId, orderedLayers: complexLayers });
    const complexViewer = ViewerContext.parse({ ...viewer, assignedDrawingIds: [complexId] });
    const complexAccess = { ...access, viewer: complexViewer, drawingId: complex.drawingId,
      writableLayers: complex.orderedLayers.map((layer) => layer.id) };
    await store.create(complexAccess, complex);
    await assert.rejects(store.append(complexAccess, [{ formatVersion: 1, drawingId: complexId, opId: id(),
      baseRevision: 0, kind: "layerFlatten", payload: { id: id(), name: "Flatten" } }]), ServerDenied);
    const firstLayer = complex.orderedLayers[0];
    assert.ok(firstLayer);
    const complexMark = { formatVersion: 1, drawingId: complexId, opId: id(), baseRevision: 0, kind: "shape",
      payload: { layerId: firstLayer.id, shape: "rectangle", start: { x: 0, y: 0, pressure: 1 },
        end: { x: 1, y: 1, pressure: 1 }, color: "#ff0000ff", sizePx: 1, filled: true } };
    const blendOperations = complex.orderedLayers.map((layer, index) => ({
      formatVersion: 1, drawingId: complexId, opId: id(), baseRevision: index + 1,
      kind: "layerBlend", payload: { layerId: layer.id, blendMode: "multiply" },
    }));
    const complexRevision = await store.append(complexAccess, [complexMark, ...blendOperations]);
    const complexFrozen = await store.freeze(complexAccess, complexRevision);
    const continuationId = id();
    const continuationLayer = LayerId.parse(id());
    const continuationViewer = ViewerContext.parse({ ...viewer, playerId: id(), assignedDrawingIds: [continuationId] });
    const continuationAccess = { ...access, viewer: continuationViewer,
      drawingId: continuationViewer.assignedDrawingIds[0] ?? initial.drawingId, writableLayers: [continuationLayer] };
    const editableComplex = await store.createFromFrozen(continuationAccess, complexFrozen, {
      lockPrevious: false, newLayerId: continuationLayer, layerName: "Next",
    });
    await store.freeze(continuationAccess, editableComplex.revision);
    const lockedId = id();
    const lockedLayer = LayerId.parse(id());
    const lockedViewer = ViewerContext.parse({ ...continuationViewer, assignedDrawingIds: [lockedId] });
    const lockedAccess = { ...continuationAccess, viewer: lockedViewer,
      drawingId: lockedViewer.assignedDrawingIds[0] ?? initial.drawingId, writableLayers: [lockedLayer] };
    const complexNext = await store.createFromFrozen(lockedAccess, complexFrozen, {
      lockPrevious: true, newLayerId: lockedLayer, layerName: "Next",
    });
    assert.ok(complexNext.revision > 0);
    const originalImage = (await db.query<{ png: Uint8Array }>(
      "SELECT png FROM jb_drawings WHERE drawing_id=$1", [complexId],
    )).rows[0]?.png;
    await store.freeze(lockedAccess, complexNext.revision);
    const nextImage = (await db.query<{ png: Uint8Array }>(
      "SELECT png FROM jb_drawings WHERE drawing_id=$1", [lockedId],
    )).rows[0]?.png;
    assert.ok(originalImage && nextImage);
    assert.deepEqual(Buffer.from(nextImage), Buffer.from(originalImage));
  } finally { await db.close(); }
});
