import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : "chrome",
  headless: true,
});
try {
  const page = await browser.newPage();
  const roots: Record<string, string> = {
    types: "../../../shared/types/dist/",
    zod: "../../../shared/types/node_modules/zod/",
    engine: "../dist/",
  };
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "https://journal.test") return route.abort();
    if (url.pathname === "/")
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><script type="importmap">{"imports":{"@jackbox/types/drawing":"/types/drawing.js","zod":"/zod/index.js"}}</script>',
      });
    const m = /^\/(engine|types|zod)\/([\w/-]+\.js)$/.exec(url.pathname);
    if (!m?.[1] || !m[2]) return route.abort();
    return route.fulfill({
      contentType: "text/javascript",
      path: fileURLToPath(new URL(roots[m[1]] + m[2], import.meta.url)),
    });
  });
  await page.goto("https://journal.test");
  const id = await page.evaluate(async () => {
    const journal: typeof import("../src/storage/journal.ts") = await import(
      `${location.origin}/engine/storage/journal.js`
    );
    const { createPenDocument }: typeof import("../src/index.ts") = await import(
      `${location.origin}/engine/index.js`
    );
    const { DrawingDocument, DrawingOperation } = await import("@jackbox/types/drawing");
    const initial = DrawingDocument.parse({
      drawingId: crypto.randomUUID(),
      formatVersion: 1,
      engineVersion: "0.1.0",
      revision: 0,
      width: 16,
      height: 16,
      background: "#ffffffff",
      committedFilters: [],
      orderedLayers: [
        { id: crypto.randomUUID(), name: "1", locked: false, visible: true, opacity: 1, blendMode: "normal" },
      ],
    });
    const engine = createPenDocument(initial);
    const ops: import("@jackbox/types/drawing").DrawingOperation[] = [];
    engine.onCommittedOperation((op) => ops.push(op));
    for (let i = 0; i <= 512; i++)
      engine.input({
        kind: i === 0 ? "down" : i === 512 ? "up" : "move",
        pointerId: 1,
        point: { x: i / 512, y: 0.5, pressure: 1 },
      });
    const early = await journal.savePenJournal("first", initial, ops.slice(0, 1));
    if (early.revision !== 0 || early.discarded !== 1) throw Error("partial stroke");
    await journal.savePenJournal("first", initial, ops);
    await journal.savePenJournal("first", initial, []).then(
      () => {
        throw Error("overwrite");
      },
      (e) => {
        if (e.message !== "revisionConflict") throw e;
      },
    );
    engine.undo();
    const altered = ops.map((op) =>
      op.kind === "stroke" ? { ...op, payload: { ...op.payload, color: "#555555ff" } } : op,
    );
    await journal.savePenJournal("first", initial, altered).then(
      () => {
        throw Error("divergent overwrite");
      },
      (e) => {
        if (e.message !== "revisionConflict") throw e;
      },
    );
    // Two divergent branches race from the same saved prefix.
    await journal.savePenJournal("race", initial, []);
    const results = await Promise.allSettled([
      journal.savePenJournal("race", initial, ops),
      journal.savePenJournal("race", initial, altered),
    ]);
    const winners = results.flatMap((result, index) => result.status === "fulfilled" ? [index] : []);
    if (winners.length !== 1) throw Error("race winner count");
    for (const result of results)
      if (result.status === "rejected" && result.reason?.message !== "revisionConflict") throw result.reason;
    const saved = await journal.loadPenJournal("race", initial.drawingId);
    const expected = winners[0] === 0 ? ops : altered;
    if (!saved || JSON.stringify(saved.operations) !== JSON.stringify(expected.map((operation) => DrawingOperation.parse(operation)))) throw Error("race branch mismatch");
    await journal.savePenJournal("corrupt", initial, ops);
    async function corruptRecord(change: boolean) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("jackbox-pen-journals", 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise<number>((resolve, reject) => {
          const tx = db.transaction("documents", change ? "readwrite" : "readonly");
          const store = tx.objectStore("documents");
          const request = store.get(["corrupt", initial.drawingId]);
          request.onsuccess = () => {
            const record = request.result as { bytes: Uint8Array; revision: number };
            if (change) { record.bytes[0] = (record.bytes[0] ?? 0) ^ 1; store.put(record, ["corrupt", initial.drawingId]); }
          };
          tx.oncomplete = () => resolve((request.result as { bytes: Uint8Array }).bytes[0] ?? 0);
          tx.onabort = () => reject(tx.error);
        });
      } finally { db.close(); }
    }
    await corruptRecord(true);
    const damaged = await corruptRecord(false);
    await journal.savePenJournal("corrupt", initial, ops).then(
      () => { throw Error("corrupt overwrite"); },
      (error: Error) => { if (error.message !== "invalidHash") throw error; },
    );
    if (await corruptRecord(false) !== damaged) throw Error("corrupt record changed");
    const live = createPenDocument(initial);
    const liveOps: import("@jackbox/types/drawing").DrawingOperation[] = [];
    live.onCommittedOperation((op) => liveOps.push(op));
    for (let i = 0; i <= 512; i++) live.input({
      kind: i === 0 ? "down" : "move", pointerId: 7, point: { x: i / 512, y: 0.5, pressure: 1 },
    });
    const draft = live.getLocalStrokeDraft();
    if (draft?.length !== 2 || live.getDocumentMeta().revision !== 0 || liveOps.length) throw Error("draft snapshot");
    await journal.savePenJournalCheckpoint("draft", initial, [], draft, "owner-a");
    const ordinary = await journal.loadPenJournal("draft", initial.drawingId);
    const owned = await journal.loadPenJournal("draft", initial.drawingId, "owner-a");
    if (ordinary?.operations.length !== 0 || owned?.operations.length !== 2) throw Error("draft isolation");
    await journal.savePenJournal("draft", initial, []).then(
      () => { throw Error("foreign overwrite"); },
      (error: Error) => { if (error.message !== "revisionConflict") throw error; },
    );
    const adopted = await journal.adoptPenJournalCheckpoint("draft", initial.drawingId, "owner-b");
    if (adopted?.operations.length !== 2) throw Error("adoption");
    await journal.savePenJournal("draft", initial, adopted.operations, "owner-b");
    const committed = await journal.loadPenJournal("draft", initial.drawingId);
    if (committed?.operations.length !== 2) throw Error("adoption commit");
    live.input({ kind: "cancel", pointerId: 7, point: { x: 1, y: 0.5, pressure: 1 } });
    if (live.getLocalStrokeDraft() !== null) throw Error("cancel draft");
    live.input({ kind: "down", pointerId: 8, point: { x: 0, y: 0, pressure: 1 } });
    const pending = live.getLocalStrokeDraft();
    if (!pending) throw Error("missing pending");
    await journal.savePenJournalCheckpoint("cancel", initial, [], pending, "owner-c");
    live.input({ kind: "cancel", pointerId: 8, point: { x: 0, y: 0, pressure: 1 } });
    await journal.savePenJournal("cancel", initial, [], "owner-c");
    if ((await journal.adoptPenJournalCheckpoint("cancel", initial.drawingId, "owner-d"))?.operations.length !== 0)
      throw Error("cancel checkpoint");
    const shape = createPenDocument(initial);
    const layer = initial.orderedLayers[0];
    if (!layer || !shape.setTool({ layerId: layer.id, tool: "rectangle", sizePx: 2, color: "#ff0000ff", filled: false }).ok)
      throw Error("shape setup");
    shape.input({ kind: "down", pointerId: 9, point: { x: 0.2, y: 0.2, pressure: 1 } });
    shape.input({ kind: "move", pointerId: 9, point: { x: 0.8, y: 0.8, pressure: 1 } });
    const shapeDraft = shape.getLocalInputDraft();
    if (shapeDraft?.[0]?.kind !== "shape") throw Error("shape draft");
    await journal.savePenJournalCheckpoint("shape", initial, [], shapeDraft, "owner-e");
    const recoveredShape = await journal.adoptPenJournalCheckpoint("shape", initial.drawingId, "owner-f");
    if (recoveredShape?.operations[0]?.kind !== "shape" || !recoveredShape.engine.undo().ok)
      throw Error("shape adoption");
    await journal.savePenJournal("shape", initial, recoveredShape.operations, "owner-f");
    return initial.drawingId;
  });
  await page.reload();
  const actual = await page.evaluate(async (drawingId) => {
    const journal: typeof import("../src/storage/journal.ts") = await import(
      `${location.origin}/engine/storage/journal.js`
    );
    const record = await journal.loadPenJournal("first", drawingId);
    return [
      record?.engine.getDocumentMeta().revision,
      record?.engine.undo().ok,
      await journal.loadPenJournal("second", drawingId),
    ];
  }, id);
  assert.deepEqual(actual, [2, true, null]);
  console.log("IndexedDB reload, revision guard, scoping and grouped undo passed", browser.version());
} finally {
  await browser.close();
}
