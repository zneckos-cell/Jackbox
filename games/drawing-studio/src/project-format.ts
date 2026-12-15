import { encodePenJournal, restorePenJournal } from "@jackbox/drawing-engine/journal";
import { createPenDocument } from "@jackbox/drawing-engine";
import { DrawingDocument, DrawingId, type DrawingOperation } from "@jackbox/types/drawing";

// The journal retains the original document, operations and undo/redo history.
const magic = new TextEncoder().encode("JBSP0001");
const headerLength = magic.length + 36;
const maxFileLength = headerLength + 32 + 8_388_608;
const decoder = new TextDecoder("utf-8", { fatal: true });

export async function encodeStudioProject(initial: DrawingDocument, operations: readonly DrawingOperation[]) {
  const last = operations.at(-1);
  if (last?.kind === "stroke" && !last.payload.last) throw Error("unfinishedStroke");
  const journal = await encodePenJournal(initial, operations);
  const id = new TextEncoder().encode(DrawingId.parse(initial.drawingId));
  if (id.length !== 36) throw Error("invalidProjectId");
  const bytes = new Uint8Array(headerLength + journal.length);
  bytes.set(magic);
  bytes.set(id, magic.length);
  bytes.set(journal, headerLength);
  return bytes;
}

export async function restoreStudioProject(bytes: Uint8Array) {
  if (!(bytes instanceof Uint8Array) || bytes.length <= headerLength + 32 || bytes.length > maxFileLength)
    throw Error("invalidProjectLength");
  if (!magic.every((byte, index) => bytes[index] === byte)) throw Error("invalidProjectVersion");
  const id = DrawingId.parse(decoder.decode(bytes.subarray(magic.length, headerLength)));
  const restored = await restorePenJournal(bytes.subarray(headerLength), id);
  if (restored.discarded) throw Error("unfinishedStroke");
  return restored;
}

// Imported files become independent projects, even if the original already exists locally.
export async function forkStudioProject(
  initial: DrawingDocument,
  operations: readonly DrawingOperation[],
): Promise<{ initial: DrawingDocument; engine: ReturnType<typeof createPenDocument>; operations: DrawingOperation[] }> {
  await encodeStudioProject(initial, operations);
  const drawingId = DrawingId.parse(crypto.randomUUID());
  const copy = DrawingDocument.parse({ ...initial, drawingId });
  const engine = createPenDocument(copy);
  const journal: DrawingOperation[] = operations.map((operation) => ({ ...operation, drawingId }));
  for (const operation of journal) {
    const result = engine.replay({ operation, resultingRevision: operation.baseRevision + 1 });
    if (!result.ok) throw Error(result.code);
  }
  return { initial: copy, engine, operations: journal };
}
