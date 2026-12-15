import { DrawingDocument, DrawingOperation, DrawingId } from "@jackbox/types/drawing";
import { createPenDocument } from "../index.ts";

const VERSION = 1;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_OPERATIONS = 10000;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function validate(initial: unknown, raw: unknown, expected: DrawingId) {
  const doc = DrawingDocument.parse(initial);
  if (
    doc.drawingId !== expected ||
    doc.revision !== 0 ||
    doc.committedFilters.length ||
    doc.orderedLayers.some((layer) => layer.blendMode !== "normal" || layer.opacity !== 1) ||
    !Array.isArray(raw) ||
    raw.length > MAX_OPERATIONS
  )
    throw Error("invalidJournal");
  const operations: DrawingOperation[] = [];
  const engine = createPenDocument(doc);
  const seen = new Set<string>();
  let openStroke = false;
  let complete = 0;
  for (const entry of raw) {
    const op = DrawingOperation.parse(entry);
    const continuesStroke = openStroke && op.kind === "stroke";
    if (
      op.drawingId !== expected ||
      op.baseRevision !== operations.length ||
      seen.has(op.opId) ||
      (openStroke && op.kind !== "stroke")
    )
      throw Error("invalidJournal");
    seen.add(op.opId);
    if (op.kind === "stroke") {
      openStroke = !op.payload.last;
    } else openStroke = false;
    const result = engine.replay({ operation: op, resultingRevision: op.baseRevision + 1 });
    if (!result.ok) {
      if (continuesStroke) throw Error("invalidGroup");
      if (op.kind === "undo" || op.kind === "redo") throw Error("invalidHistory");
      throw Error("invalidJournal");
    }
    operations.push(op);
    if (!openStroke) complete = operations.length;
  }
  return { initial: doc, operations: operations.slice(0, complete), discarded: operations.length - complete };
}

export async function encodePenJournal(initial: DrawingDocument, operations: readonly DrawingOperation[]) {
  return encodeChecked(validate(initial, operations, initial.drawingId));
}

async function encodeChecked(checked: ReturnType<typeof validate>) {
  const body = encoder.encode(JSON.stringify([VERSION, checked.initial, checked.operations]));
  if (body.length > MAX_BYTES) throw Error("journalTooLarge");
  const bytes = new Uint8Array(32 + body.length);
  bytes.set(new Uint8Array(await crypto.subtle.digest("SHA-256", body)));
  bytes.set(body, 32);
  return bytes;
}

export type RestoredJournal = {
  initial: DrawingDocument;
  operations: DrawingOperation[];
  discarded: number;
  engine: ReturnType<typeof createPenDocument>;
};

async function verifiedBody(bytes: Uint8Array) {
  if (!(bytes instanceof Uint8Array) || bytes.length <= 32 || bytes.length > MAX_BYTES + 32)
    throw Error("invalidLength");
  const body = bytes.slice(32);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", body));
  if (!hash.every((v, i) => bytes[i] === v)) throw Error("invalidHash");
  return body;
}

export async function restorePenJournal(bytes: Uint8Array, expected: DrawingId): Promise<RestoredJournal> {
  const body = await verifiedBody(bytes);
  const raw: unknown = JSON.parse(decoder.decode(body));
  if (!Array.isArray(raw) || raw.length !== 3 || raw[0] !== VERSION) throw Error("invalidVersion");
  const checked = validate(raw[1], raw[2], expected);
  const engine = createPenDocument(checked.initial);
  for (const operation of checked.operations) {
    const result = engine.replay({ operation, resultingRevision: operation.baseRevision + 1 });
    if (!result.ok) throw Error(result.code);
  }
  return { ...checked, engine };
}

// Scope is an opaque local namespace supplied by the host. Keep room/session logic out of this module.
function key(scope: string, id: DrawingId) {
  if (typeof scope !== "string" || !scope.trim() || scope.length > 256) throw Error("invalidScope");
  return [scope, DrawingId.parse(id)];
}
function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("jackbox-pen-journals", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("documents");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

type RecordValue = { bytes: Uint8Array; revision: number };
async function transact(id: string[], update?: RecordValue, snapshot?: ReturnType<typeof validate>, verified?: RecordValue) {
  const db = await openDatabase();
  try {
    return await new Promise<RecordValue | undefined>((resolve, reject) => {
      const tx = db.transaction("documents", update ? "readwrite" : "readonly");
      const store = tx.objectStore("documents");
      const get: IDBRequest<RecordValue | undefined> = store.get(id);
      tx.oncomplete = () => resolve(get.result);
      tx.onabort = () => reject(tx.error ?? Error("storageAborted"));
      get.onsuccess = () => {
        if (!update || !snapshot) return;
        const existing = get.result;
        // The preflight hash check runs outside the transaction. Reject any
        // intervening write before replacing the verified record.
        if ((existing === undefined) !== (verified === undefined) ||
          (existing && verified && (existing.revision !== verified.revision ||
            !(existing.bytes instanceof Uint8Array) || existing.bytes.length !== verified.bytes.length ||
            !existing.bytes.every((byte, index) => byte === verified.bytes[index])))) {
          tx.abort();
          reject(Error("revisionConflict"));
          return;
        }
        if (existing !== undefined) {
          // Compare the entire canonical prefix inside the write transaction.
          const n = existing.revision;
          const prior = encoder.encode(
            JSON.stringify([VERSION, snapshot.initial, snapshot.operations.slice(0, n)]),
          );
          const body = existing.bytes instanceof Uint8Array ? existing.bytes.subarray(32) : undefined;
          if (
            !Number.isSafeInteger(n) ||
            n < 0 ||
            n > update.revision ||
            !body ||
            prior.length !== body.length ||
            !prior.every((v, i) => body[i] === v)
          ) {
            tx.abort();
            reject(Error("revisionConflict"));
            return;
          }
        }
        store.put(update, id);
      };
    });
  } finally {
    db.close();
  }
}

export async function savePenJournal(
  scope: string,
  initial: DrawingDocument,
  operations: readonly DrawingOperation[],
) {
  const id = key(scope, initial.drawingId);
  const snapshot = validate(initial, operations, initial.drawingId);
  const revision = snapshot.operations.length;
  const bytes = await encodeChecked(snapshot);
  const existing = await transact(id);
  if (existing !== undefined) {
    // Never overwrite an unreadable record, even when its JSON prefix matches.
    await verifiedBody(existing.bytes);
  }
  await transact(id, { revision, bytes }, snapshot, existing);
  return { revision, discarded: snapshot.discarded };
}
export async function loadPenJournal(scope: string, drawingId: DrawingId): Promise<RestoredJournal | null> {
  const record = await transact(key(scope, drawingId));
  if (record === undefined) return null;
  const result = await restorePenJournal(record.bytes, drawingId);
  if (record.revision !== result.operations.length) throw Error("revisionConflict");
  return result;
}
