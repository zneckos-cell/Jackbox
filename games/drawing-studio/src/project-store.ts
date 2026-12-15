import { DrawingId, type DrawingDocument, type DrawingOperation } from "@jackbox/types/drawing";
import { encodeStudioProject, restoreStudioProject } from "./project-format.ts";

export type StudioProjectInfo = {
  id: DrawingId;
  name: string;
  updatedAt: number;
  version: number;
};

function projectName(value: string) {
  const name = value.trim();
  if (!name || name.length > 80 || /[<>\p{Cc}\p{Cf}]/u.test(name)) throw Error("invalidProjectName");
  return name;
}

function info(value: unknown): StudioProjectInfo {
  if (!value || typeof value !== "object") throw Error("invalidProjectInfo");
  const row = value as Record<string, unknown>;
  if (typeof row.name !== "string" || typeof row.updatedAt !== "number" ||
    !Number.isSafeInteger(row.updatedAt) || row.updatedAt < 0 ||
    typeof row.version !== "number" || !Number.isSafeInteger(row.version) || row.version < 1)
    throw Error("invalidProjectInfo");
  return { id: DrawingId.parse(row.id), name: projectName(row.name), updatedAt: row.updatedAt, version: row.version };
}

// Metadata and files are written together. Versions protect edits in other tabs.
export function createStudioProjectStore(factory: IDBFactory = indexedDB) {
  function open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = factory.open("jackbox-studio-projects", 1);
      let blocked = false;
      request.onupgradeneeded = () => {
        request.result.createObjectStore("info", { keyPath: "id" });
        request.result.createObjectStore("files");
      };
      request.onblocked = () => { blocked = true; reject(Error("storageBlocked")); };
      request.onerror = () => reject(request.error ?? Error("storageError"));
      request.onsuccess = () => {
        if (blocked) request.result.close();
        else request.result.onversionchange = () => request.result.close();
        if (!blocked) resolve(request.result);
      };
    });
  }

  async function transaction<T>(
    mode: IDBTransactionMode,
    action: (tx: IDBTransaction, done: (value: T) => void, fail: (error: unknown) => void) => void,
  ): Promise<T> {
    const db = await open();
    return new Promise((resolve, reject) => {
      let tx: IDBTransaction;
      try { tx = db.transaction(["info", "files"], mode); }
      catch (error) { db.close(); reject(error); return; }
      let result: T;
      let failure: unknown;
      const fail = (error: unknown) => { failure = error; tx.abort(); };
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onabort = () => { db.close(); reject(failure ?? tx.error ?? Error("storageError")); };
      try { action(tx, (value) => { result = value; }, fail); }
      catch (error) { fail(error); }
    });
  }

  async function list(): Promise<StudioProjectInfo[]> {
    return transaction("readonly", (tx, done, fail) => {
      const request = tx.objectStore("info").getAll();
      request.onsuccess = () => {
        try { done(request.result.map(info).sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))); }
        catch (error) { fail(error); }
      };
    });
  }

  async function save(input: {
    name: string;
    initial: DrawingDocument;
    operations: readonly DrawingOperation[];
    expectedVersion: number | null;
  }): Promise<StudioProjectInfo> {
    const name = projectName(input.name);
    const id = DrawingId.parse(input.initial.drawingId);
    if (input.expectedVersion !== null && (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1 ||
      input.expectedVersion >= Number.MAX_SAFE_INTEGER)) throw Error("invalidProjectVersion");
    const bytes = await encodeStudioProject(input.initial, input.operations);
    return transaction("readwrite", (tx, done, fail) => {
      const metadata = tx.objectStore("info");
      const request = metadata.get(id);
      request.onsuccess = () => {
        try {
          const previous = request.result === undefined ? null : info(request.result);
          if ((previous?.version ?? null) !== input.expectedVersion) throw Error("revisionConflict");
          const next = { id, name, updatedAt: Date.now(), version: (previous?.version ?? 0) + 1 };
          metadata.put(next);
          tx.objectStore("files").put(bytes, id);
          done(next);
        } catch (error) { fail(error); }
      };
    });
  }

  async function load(rawId: DrawingId) {
    const id = DrawingId.parse(rawId);
    const record = await transaction<{ metadata: StudioProjectInfo; bytes: Uint8Array }>("readonly", (tx, done, fail) => {
      const metadata = tx.objectStore("info").get(id);
      const file = tx.objectStore("files").get(id);
      file.onsuccess = () => {
        try {
          if (!metadata.result || !(file.result instanceof Uint8Array)) throw Error("projectNotFound");
          done({ metadata: info(metadata.result), bytes: file.result });
        } catch (error) { fail(error); }
      };
    });
    const project = await restoreStudioProject(record.bytes);
    if (project.initial.drawingId !== id || record.metadata.id !== id) throw Error("invalidProjectId");
    return { ...project, info: record.metadata };
  }

  async function remove(rawId: DrawingId, expectedVersion: number): Promise<void> {
    const id = DrawingId.parse(rawId);
    return transaction("readwrite", (tx, done, fail) => {
      const metadata = tx.objectStore("info");
      const request = metadata.get(id);
      request.onsuccess = () => {
        try {
          if (!request.result || info(request.result).version !== expectedVersion) throw Error("revisionConflict");
          metadata.delete(id);
          tx.objectStore("files").delete(id);
          done(undefined);
        } catch (error) { fail(error); }
      };
    });
  }
  return { list, save, load, remove };
}
