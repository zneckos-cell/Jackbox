import { encodePenJournal, restorePenJournal } from "@jackbox/drawing-engine/journal";
import { createPenDocument } from "@jackbox/drawing-engine";
import { DRAWING_ENGINE_VERSION, DrawingDocument, DrawingId, type DrawingOperation } from "@jackbox/types/drawing";

// The journal retains the original document, operations and undo/redo history.
const magic = new TextEncoder().encode("JBSP0001");
const headerLength = magic.length + 36;
const maxFileLength = headerLength + 32 + 8_388_608;
const decoder = new TextDecoder("utf-8", { fatal: true });

function pixels(engine: ReturnType<typeof createPenDocument>) {
  let result: Uint8ClampedArray | undefined;
  const sink = {
    createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: (image: { data: Uint8ClampedArray }) => { result = image.data; },
  };
  engine.render(sink as unknown as CanvasRenderingContext2D);
  return result;
}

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
  if (restored.initial.engineVersion !== DRAWING_ENGINE_VERSION) {
    const initial = DrawingDocument.parse({ ...restored.initial, engineVersion: DRAWING_ENGINE_VERSION });
    const engine = createPenDocument(initial);
    const replayed = restored.operations.every((operation) =>
      engine.replay({ operation, resultingRevision: operation.baseRevision + 1 }).ok);
    if (replayed) {
      const before = pixels(restored.engine);
      const after = pixels(engine);
      if (before && after && before.length === after.length && before.every((value, i) => value === after[i]))
        return { ...restored, initial, engine };
    }
  }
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
