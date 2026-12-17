import { randomUUID } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { createPenDocument } from "@jackbox/drawing-engine";
import { encodePenJournal, restorePenJournal } from "@jackbox/drawing-engine/journal";
import { DRAWING_ENGINE_VERSION, DrawingDocument, DrawingOperation, FrozenDrawingRef, LayerId, OperationId } from "@jackbox/types/drawing";
import { PhaseClock, ViewerContext } from "@jackbox/types";
import type { PoolClient } from "pg";
import { ServerConflict, ServerDenied } from "../repository.ts";

// Construct only from the locked authoritative session, never from a client payload.
export type DrawingAccess = {
  viewer: ViewerContext;
  phase: "draw";
  clock: PhaseClock;
  phaseRevision: number;
  drawingId: DrawingDocument["drawingId"];
  writableLayers: readonly LayerId[];
};
type Row = {
  owner_id: string; phase_revision: number; revision: number; journal: Uint8Array;
  frozen_ref: unknown | null; layer_owners: Record<string, string | string[]>;
  operation_actors: Record<string, string>;
  operation_history: Record<string, { target: LayerId | "composite"; createdOwner?: string | string[] }>;
};

// History is deliberately limited to operations whose affected layers can be
// checked against the current permissions. Structural removal, merging,
// reordering and locks cannot be undone through this endpoint.
function historyTarget(op: DrawingOperation, meta: DrawingDocument): LayerId | "composite" | undefined {
  switch (op.kind) {
    case "stroke": case "shape": case "fill": case "text":
    case "layerRemove": case "layerVisibility": case "layerOpacity": case "layerBlend":
    case "layerRename": case "layerTransform":
      return op.kind === "layerRemove" ? undefined : op.payload.layerId;
    case "selectionTransform":
      return op.payload.mode === "copy" ? op.payload.newLayerId : op.payload.layerId;
    case "layerCreate": return op.payload.id;
    case "layerDuplicate": return op.payload.newLayerId;
    case "filterApply": return op.payload.target;
    case "filterRemove": return meta.committedFilters[op.payload.index]?.target;
    case "clear": return op.payload.target;
    default: return undefined;
  }
}

function chunk(name: string, data: Uint8Array) {
  const type = Buffer.from(name, "ascii");
  const bytes = Buffer.concat([type, data]);
  const length = Buffer.alloc(4);
  const checksum = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  checksum.writeUInt32BE(crc32(bytes));
  return Buffer.concat([length, bytes, checksum]);
}

function renderPixels(engine: ReturnType<typeof createPenDocument>) {
  let pixels: Uint8ClampedArray | undefined;
  const sink = {
    createImageData(w: number, h: number) { return { data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData(image: { data: Uint8ClampedArray }) { pixels = image.data; },
  };
  engine.render(sink as unknown as CanvasRenderingContext2D);
  if (!pixels) throw new ServerConflict("renderFailed");
  return Uint8ClampedArray.from(pixels);
}

// The engine renders into a minimal RGBA sink. Encode the pixels as a server-owned PNG.
export function renderPng(engine: ReturnType<typeof createPenDocument>, maxWidth?: number) {
  const meta = engine.getDocumentMeta();
  const source = renderPixels(engine);
  const width = Math.min(meta.width, maxWidth ?? meta.width);
  const height = Math.max(1, Math.round(meta.height * width / meta.width));
  let rgba = source;
  if (width !== meta.width) {
    rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const from = (Math.floor(y * meta.height / height) * meta.width + Math.floor(x * meta.width / width)) * 4;
      rgba.set(source.subarray(from, from + 4), (y * width + x) * 4);
    }
  }
  const stride = width * 4;
  const scanlines = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) scanlines.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(scanlines)), chunk("IEND", Buffer.alloc(0))]);
}

// Methods require a transaction holding the session row lock. All writes and the
// game transition must commit together. The database clock is read after the drawing lock.
export class DrawingStore {
  private readonly client: PoolClient;
  private readonly deadlineSnapshot: boolean;
  // Only the session deadline worker may request a snapshot after the deadline.
  constructor(client: PoolClient, deadlineSnapshot = false) {
    this.client = client;
    this.deadlineSnapshot = deadlineSnapshot;
  }

  private async authorize(access: DrawingAccess) {
    const viewer = ViewerContext.parse(access.viewer);
    const clock = PhaseClock.parse(access.clock);
    if (access.phase !== "draw" || viewer.role !== "active" || !viewer.permissions.includes("draw") ||
      viewer.phaseRevision !== access.phaseRevision || !viewer.assignedDrawingIds.includes(access.drawingId))
      throw new ServerDenied("denied");
    const result = await this.client.query<{ ms: string }>(
      "SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint AS ms",
    );
    const now = Number(result.rows[0]?.ms);
    if (clock.paused || clock.deadlineMs === null ||
      (this.deadlineSnapshot ? now < clock.deadlineMs : now >= clock.deadlineMs))
      throw new ServerConflict("expired");
    return viewer;
  }

  private async row(access: DrawingAccess): Promise<Row> {
    const result = await this.client.query<Row>(
      "SELECT owner_id,phase_revision,revision,journal,frozen_ref,layer_owners,operation_actors,operation_history FROM jb_drawings WHERE session_id=$1 AND drawing_id=$2 FOR UPDATE",
      [access.viewer.sessionId, access.drawingId],
    );
    const row = result.rows[0];
    if (!row || row.owner_id !== access.viewer.playerId || row.phase_revision > access.phaseRevision)
      throw new ServerDenied("denied");
    await this.authorize(access);
    return row;
  }

  // Initial documents and layer permissions are generated by the authority.
  async create(access: DrawingAccess, raw: DrawingDocument) {
    await this.authorize(access);
    const initial = DrawingDocument.parse(raw);
    if (initial.drawingId !== access.drawingId || initial.revision !== 0 ||
      initial.width > 1920 || initial.height > 1080) throw new ServerConflict("invalidDocument");
    const journal = await encodePenJournal(initial, []);
    await this.authorize(access);
    await this.client.query(
      "INSERT INTO jb_drawings(session_id,drawing_id,owner_id,phase_revision,revision,journal,layer_owners) VALUES($1,$2,$3,$4,0,$5,$6)",
      [access.viewer.sessionId, access.drawingId, access.viewer.playerId, access.phaseRevision, Buffer.from(journal),
        JSON.stringify(Object.fromEntries(initial.orderedLayers.map((layer) => [layer.id, access.viewer.playerId])))],
    );
  }

  // The source must be the frozen predecessor selected by the locked relay plan.
  // The new layer ID and localized name are generated by the authority.
  async createFromFrozen(access: DrawingAccess, source: FrozenDrawingRef, options: {
    lockPrevious: boolean; newLayerId: LayerId; layerName: string;
  }) {
    await this.authorize(access);
    const ref = FrozenDrawingRef.parse(source);
    const newLayerId = LayerId.parse(options.newLayerId);
    if (ref.drawingId === access.drawingId || !access.writableLayers.includes(newLayerId))
      throw new ServerDenied("invalidAssignment");
    const row = (await this.client.query<Row & { layer_owners: Record<string, string | string[]> }>(
      "SELECT owner_id,phase_revision,revision,journal,frozen_ref,layer_owners FROM jb_drawings WHERE session_id=$1 AND drawing_id=$2 FOR UPDATE",
      [access.viewer.sessionId, ref.drawingId],
    )).rows[0];
    if (!row?.frozen_ref) throw new ServerDenied("missingPredecessor");
    const stored = FrozenDrawingRef.parse(row.frozen_ref);
    if (stored.revision !== ref.revision || stored.finalImageRef !== ref.finalImageRef ||
      stored.documentRef !== ref.documentRef || row.revision !== ref.revision) throw new ServerConflict("stalePredecessor");
    const restored = await restorePenJournal(row.journal, ref.drawingId);
    if (restored.discarded || restored.operations.length !== row.revision) throw new ServerConflict("invalidJournal");
    const previousLayers = restored.engine.getDocumentMeta().orderedLayers;
    if (previousLayers.some((layer) => layer.id === newLayerId))
      throw new ServerConflict("layerLimit");
    let initial = DrawingDocument.parse({ ...restored.initial, drawingId: access.drawingId });
    const operations = restored.operations.map((op) => DrawingOperation.parse({ ...op, drawingId: access.drawingId }));
    let engine = createPenDocument(initial);
    for (const operation of operations) {
      if (!engine.replay({ operation, resultingRevision: operation.baseRevision + 1 }).ok)
        throw new ServerConflict("invalidJournal");
    }
    const before = renderPixels(engine);
    // Enable current tools for the next artist only when the old journal
    // replays to exactly the same pixels under the current engine version.
    if (initial.engineVersion !== DRAWING_ENGINE_VERSION) {
      const upgraded = DrawingDocument.parse({ ...initial, engineVersion: DRAWING_ENGINE_VERSION });
      const candidate = createPenDocument(upgraded);
      const replayed = operations.every((operation) =>
        candidate.replay({ operation, resultingRevision: operation.baseRevision + 1 }).ok);
      if (replayed) {
        const pixels = renderPixels(candidate);
        if (pixels.length === before.length && before.every((value, i) => value === pixels[i])) {
          initial = upgraded;
          engine = candidate;
        }
      }
    }
    const owners: Record<string, string | string[]> = Object.fromEntries(
      previousLayers.map((layer) => [layer.id, row.layer_owners[layer.id] ?? row.owner_id]),
    );
    const add = (kind: "layerLock" | "layerCreate" | "layerMerge", payload: unknown) => {
      const op = DrawingOperation.parse({ formatVersion: 1, drawingId: access.drawingId, opId: OperationId.parse(randomUUID()),
        baseRevision: operations.length, kind, payload });
      if (!engine.applyOperation(op).ok) throw new ServerConflict("unsafeLayerMerge");
      operations.push(op);
    };
    if (options.lockPrevious) for (const layer of previousLayers) {
      if (!layer.locked) add("layerLock", { layerId: layer.id, locked: true });
    }
    if (previousLayers.length >= 10) {
      const checkpoint = operations.length;
      const originalOwners = { ...owners };
      const samePixels = () => {
        const pixels = renderPixels(engine);
        return before.length === pixels.length && before.every((value, i) => value === pixels[i]);
      };
      const flatten = () => {
        // Upgrade the replay only for the trusted checkpoint operation. Verify
        // the upgraded replay and its result against the original pixels.
        operations.splice(checkpoint);
        for (const key of Object.keys(owners)) delete owners[key];
        Object.assign(owners, originalOwners);
        initial = DrawingDocument.parse({ ...initial, engineVersion: DRAWING_ENGINE_VERSION });
        engine = createPenDocument(initial);
        for (const operation of operations) {
          if (!engine.replay({ operation, resultingRevision: operation.baseRevision + 1 }).ok)
            throw new ServerConflict("invalidJournal");
        }
        if (!samePixels()) throw new ServerConflict("pixelMismatch");
        const id = LayerId.parse(randomUUID());
        const op = DrawingOperation.parse({ formatVersion: 1, drawingId: access.drawingId, opId: OperationId.parse(randomUUID()),
          baseRevision: operations.length, kind: "layerFlatten", payload: { id, name: "1" } });
        if (!engine.applyTrustedOperation(op).ok) throw new ServerConflict("unsafeLayerMerge");
        operations.push(op);
        const allOwners = Object.values(owners).flatMap((owner) => Array.isArray(owner) ? owner : [owner]);
        for (const key of Object.keys(owners)) delete owners[key];
        owners[id] = [...new Set(allOwners)];
        if (!samePixels()) throw new ServerConflict("pixelMismatch");
        if (options.lockPrevious) add("layerLock", { layerId: id, locked: true });
      };
      // Consolidate compatible adjacent layers. The frozen predecessor keeps
      // its original journal and provenance, and the pixel check below guards
      // against compositing changes.
      const layers = engine.getDocumentMeta().orderedLayers;
      const index = layers.findIndex((layer, i) => i > 0 && layer.locked === layers[i - 1]?.locked &&
        layer.visible && layers[i - 1]?.visible && layer.opacity === 1 && layers[i - 1]?.opacity === 1 &&
        layer.blendMode === "normal" && layers[i - 1]?.blendMode === "normal" &&
        !engine.getDocumentMeta().committedFilters.some((f) => f.target === layer.id || f.target === layers[i - 1]?.id));
      const upper = layers[index];
      const lower = layers[index - 1];
      if (upper && lower) {
        if (lower.locked) add("layerLock", { layerId: lower.id, locked: false });
        if (upper.locked) add("layerLock", { layerId: upper.id, locked: false });
        add("layerMerge", { layerId: upper.id, into: lower.id });
        if (lower.locked) add("layerLock", { layerId: lower.id, locked: true });
        const lowerOwners = owners[lower.id];
        const upperOwners = owners[upper.id];
        owners[lower.id] = [...new Set([...(Array.isArray(lowerOwners) ? lowerOwners : lowerOwners ? [lowerOwners] : []),
          ...(Array.isArray(upperOwners) ? upperOwners : upperOwners ? [upperOwners] : [])])];
        delete owners[upper.id];
        if (!samePixels()) flatten();
      } else flatten();
    }
    add("layerCreate", { id: newLayerId, name: options.layerName });
    const after = renderPixels(engine);
    if (before.length !== after.length || !before.every((value, i) => value === after[i]))
      throw new ServerConflict("pixelMismatch");
    owners[newLayerId] = access.viewer.playerId;
    const journal = await encodePenJournal(initial, operations);
    await this.authorize(access);
    await this.client.query(
      "INSERT INTO jb_drawings(session_id,drawing_id,owner_id,phase_revision,revision,journal,layer_owners) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [access.viewer.sessionId, access.drawingId, access.viewer.playerId, access.phaseRevision, operations.length,
        Buffer.from(journal), JSON.stringify(owners)],
    );
    return { revision: operations.length, layerId: newLayerId, layerOwners: owners };
  }

  async append(access: DrawingAccess, operations: readonly unknown[]) {
    const row = await this.row(access);
    if (row.frozen_ref || !Array.isArray(operations) || !operations.length || operations.length > 32)
      throw new ServerConflict("invalidBatch");
    const restored = await restorePenJournal(row.journal, access.drawingId);
    if (restored.discarded || restored.operations.length !== row.revision) throw new ServerConflict("invalidJournal");
    const allowed = new Set(access.writableLayers);
    const owners = { ...row.layer_owners };
    const actors = { ...row.operation_actors };
    const history = { ...row.operation_history };
    const checked: DrawingOperation[] = [];
    for (const raw of operations) {
      const op = DrawingOperation.parse(raw);
      const meta = restored.engine.getDocumentMeta();
      const writable = (id: LayerId) => allowed.has(id) && meta.orderedLayers.some((l) => l.id === id && !l.locked);
      const allWritable = () => meta.orderedLayers.every((l) => writable(l.id));
      const requireLayer = (id: LayerId) => { if (!writable(id)) throw new ServerDenied("layerDenied"); };
      let authorizedUnlock: LayerId | undefined;
      const targetForHistory = historyTarget(op, meta);
      let historyChange: { kind: "remove" | "restore"; layer: LayerId; owner?: string | string[] } | undefined;
      if (op.kind === "stroke" || op.kind === "shape" || op.kind === "fill" || op.kind === "text") {
        requireLayer(op.payload.layerId);
      } else if (op.kind === "layerCreate") {
        if (meta.orderedLayers.some((l) => l.id === op.payload.id)) throw new ServerConflict("duplicateLayer");
      } else if (op.kind === "layerDuplicate") {
        requireLayer(op.payload.layerId);
      } else if (op.kind === "layerMerge") {
        requireLayer(op.payload.layerId);
        requireLayer(op.payload.into);
      } else if (op.kind === "layerReorder") {
        requireLayer(op.payload.layerId);
        const from = meta.orderedLayers.findIndex((l) => l.id === op.payload.layerId);
        if (meta.orderedLayers.slice(Math.min(from, op.payload.index), Math.max(from, op.payload.index) + 1)
          .some((l) => !writable(l.id))) throw new ServerDenied("layerDenied");
      } else if (op.kind === "layerLock" && !op.payload.locked) {
        const id = op.payload.layerId;
        // A locked layer may be reopened only when the authority explicitly permits
        // that layer and its sole recorded owner is the current actor.
        if (!allowed.has(id) || owners[id] !== access.viewer.playerId || !meta.orderedLayers.some((l) => l.id === id && l.locked))
          throw new ServerDenied("unlockDenied");
        authorizedUnlock = id;
      } else if (op.kind === "layerRemove" || op.kind === "layerVisibility" || op.kind === "layerLock" ||
        op.kind === "layerOpacity" || op.kind === "layerBlend" || op.kind === "layerRename" || op.kind === "layerTransform") {
        requireLayer(op.payload.layerId);
      } else if (op.kind === "filterApply" || op.kind === "filterRemove") {
        const target = op.kind === "filterApply" ? op.payload.target : meta.committedFilters[op.payload.index]?.target;
        if (!target) throw new ServerConflict("invalidFilter");
        if (target === "composite") { if (!allWritable()) throw new ServerDenied("layerDenied"); }
        else requireLayer(target);
      } else if (op.kind === "clear") {
        if (op.payload.target === "composite") { if (!allWritable()) throw new ServerDenied("layerDenied"); }
        else requireLayer(op.payload.target);
      } else if (op.kind === "pasteInternalPatch") {
        requireLayer(op.payload.layerId);
        requireLayer(op.payload.sourceLayerId);
      } else if (op.kind === "selectionTransform") {
        requireLayer(op.payload.layerId);
        if (op.payload.mode === "copy" && (!op.payload.newLayerId ||
          meta.orderedLayers.some((layer) => layer.id === op.payload.newLayerId)))
          throw new ServerConflict("duplicateLayer");
      } else if (op.kind === "undo" || op.kind === "redo") {
        const target = [...restored.operations, ...checked].find((entry) => entry.opId === op.payload.targetOpId);
        const record = history[op.payload.targetOpId];
        if (!target || !record || actors[op.payload.targetOpId] !== access.viewer.playerId)
          throw new ServerDenied("historyDenied");
        if (target.kind === "layerCreate" || target.kind === "layerDuplicate" ||
          (target.kind === "selectionTransform" && target.payload.mode === "copy")) {
          const created = target.kind === "layerCreate" ? target.payload.id : target.payload.newLayerId;
          if (!created) throw new ServerDenied("historyDenied");
          if (record.target !== created || record.createdOwner === undefined) throw new ServerDenied("historyDenied");
          if (op.kind === "undo") {
            requireLayer(created);
            historyChange = { kind: "remove", layer: created };
          } else {
            if (meta.orderedLayers.some((l) => l.id === created)) throw new ServerDenied("historyDenied");
            if (target.kind === "layerDuplicate") requireLayer(target.payload.layerId);
            if (target.kind === "selectionTransform") requireLayer(target.payload.layerId);
            historyChange = { kind: "restore", layer: created, owner: record.createdOwner };
          }
        } else {
          if (target.kind === "layerRemove" || target.kind === "layerMerge" || target.kind === "layerReorder" ||
            target.kind === "layerLock" || target.kind === "undo" || target.kind === "redo" || target.kind === "pasteInternalPatch")
            throw new ServerDenied("historyDenied");
          if (record.target === "composite") { if (!allWritable()) throw new ServerDenied("historyDenied"); }
          else requireLayer(record.target);
        }
      } else throw new ServerDenied("operationDenied");
      const applied = restored.engine.applyOperation(op);
      if (!applied.ok) throw new ServerConflict(applied.code);
      const after = restored.engine.getDocumentMeta();
      // Protected layers must retain their metadata and relative ordering.
      const protectedLayers = meta.orderedLayers.filter((l) => !writable(l.id) && l.id !== authorizedUnlock);
      const protectedIds = new Set(protectedLayers.map((l) => l.id));
      const retained = after.orderedLayers.filter((l) => protectedIds.has(l.id));
      if (JSON.stringify(protectedLayers) !== JSON.stringify(retained)) throw new ServerDenied("protectedLayerChanged");
      if (op.kind === "layerCreate") {
        owners[op.payload.id] = access.viewer.playerId;
        allowed.add(op.payload.id);
      } else if (op.kind === "selectionTransform" && op.payload.mode === "copy" && op.payload.newLayerId) {
        owners[op.payload.newLayerId] = owners[op.payload.layerId] ?? access.viewer.playerId;
        allowed.add(op.payload.newLayerId);
      } else if (op.kind === "layerDuplicate") {
        owners[op.payload.newLayerId] = owners[op.payload.layerId] ?? access.viewer.playerId;
        allowed.add(op.payload.newLayerId);
      } else if (op.kind === "layerRemove") {
        delete owners[op.payload.layerId];
        allowed.delete(op.payload.layerId);
      } else if (op.kind === "layerMerge") {
        const upper = owners[op.payload.layerId];
        const lower = owners[op.payload.into];
        owners[op.payload.into] = [...new Set([...(Array.isArray(lower) ? lower : lower ? [lower] : []),
          ...(Array.isArray(upper) ? upper : upper ? [upper] : [])])];
        delete owners[op.payload.layerId];
        allowed.delete(op.payload.layerId);
      }
      if (historyChange?.kind === "remove") {
        delete owners[historyChange.layer];
        allowed.delete(historyChange.layer);
      } else if (historyChange?.kind === "restore" && historyChange.owner !== undefined) {
        owners[historyChange.layer] = historyChange.owner;
        allowed.add(historyChange.layer);
      }
      if (targetForHistory !== undefined) {
        actors[op.opId] = access.viewer.playerId;
        const createdOwner = op.kind === "layerCreate" || op.kind === "layerDuplicate" ||
          (op.kind === "selectionTransform" && op.payload.mode === "copy") ? owners[targetForHistory] : undefined;
        history[op.opId] = { target: targetForHistory, ...(createdOwner === undefined ? {} : { createdOwner }) };
      }
      checked.push(op);
    }
    // Journal encoding verifies full replay and enforces size and operation budgets.
    // It discards unfinished strokes, so never persist a partial stroke batch.
    const last = checked.at(-1);
    if (last?.kind === "stroke" && !last.payload.last) throw new ServerConflict("unfinishedStroke");
    const all = [...restored.operations, ...checked];
    const journal = await encodePenJournal(restored.initial, all);
    await this.authorize(access);
    await this.client.query(
      "UPDATE jb_drawings SET revision=$3,journal=$4,layer_owners=$5,operation_actors=$6,operation_history=$7 WHERE session_id=$1 AND drawing_id=$2",
      [access.viewer.sessionId, access.drawingId, all.length, Buffer.from(journal), JSON.stringify(owners),
        JSON.stringify(actors), JSON.stringify(history)],
    );
    return all.length;
  }

  async freeze(access: DrawingAccess, expectedRevision: number): Promise<FrozenDrawingRef> {
    const row = await this.row(access);
    if (row.revision !== expectedRevision) throw new ServerConflict("revisionConflict");
    if (row.frozen_ref) return FrozenDrawingRef.parse(row.frozen_ref);
    const restored = await restorePenJournal(row.journal, access.drawingId);
    if (restored.discarded || restored.operations.length !== row.revision) throw new ServerConflict("invalidJournal");
    const png = renderPng(restored.engine);
    await this.authorize(access);
    const frozen = FrozenDrawingRef.parse({ drawingId: access.drawingId, revision: row.revision,
      finalImageRef: randomUUID(), documentRef: randomUUID(), status: "frozen" });
    await this.client.query(
      "UPDATE jb_drawings SET frozen_ref=$3,png=$4 WHERE session_id=$1 AND drawing_id=$2",
      [access.viewer.sessionId, access.drawingId, frozen, png],
    );
    return frozen;
  }
}
