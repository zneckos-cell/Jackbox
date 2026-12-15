import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { startPreview } from "../../../apps/web/dist/apps/web/src/preview.js";

test("studio IndexedDB persists projects and rejects conflicting or corrupt data", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const context = await browser.newContext();
  const pages = await Promise.all([context.newPage(), context.newPage()]);
  await Promise.all(pages.map((page) => page.goto(new URL("/studio/sv", url).href)));
  const first = pages[0];
  const second = pages[1];
  const initial = await first.evaluate(async () => {
    const studio = await import("/studio/index.js");
    return studio.createStudioDocument({ width: 16, height: 9, layerName: "Layer" }).initial;
  });
  const saved = await first.evaluate(async (initial) => {
    const { createStudioProjectStore } = await import("/studio/index.js");
    return createStudioProjectStore().save({ initial, operations: [], name: "First", expectedVersion: null });
  }, initial);
  assert.equal(saved.version, 1);
  const loaded = await second.evaluate(async (id) => {
    const { createStudioProjectStore } = await import("/studio/index.js");
    const store = createStudioProjectStore();
    const project = await store.load(id);
    return { list: await store.list(), initial: project.initial, info: project.info };
  }, saved.id);
  assert.deepEqual(loaded.initial, initial);
  assert.deepEqual(loaded.list, [saved]);
  assert.deepEqual(loaded.info, saved);

  const updates = await Promise.all(pages.map((page, index) => page.evaluate(async ({ initial, index }) => {
    const { createStudioProjectStore } = await import("/studio/index.js");
    try {
      const saved = await createStudioProjectStore().save({
        initial, operations: [], name: `Update ${index}`, expectedVersion: 1,
      });
      return saved.version;
    } catch (error) {
      return error.message;
    }
  }, { initial, index })));
  assert.deepEqual(updates.toSorted(), [2, "revisionConflict"].toSorted());
  const removal = await first.evaluate(async (id) => {
    const { createStudioProjectStore } = await import("/studio/index.js");
    const store = createStudioProjectStore();
    try { await store.remove(id, 1); return "unexpected"; }
    catch (error) { return error.message; }
  }, saved.id);
  assert.equal(removal, "revisionConflict");

  await second.evaluate(async (id) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("jackbox-studio-projects", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("files", "readwrite");
      tx.objectStore("files").put(new Uint8Array([0, 1, 2]), id);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  }, saved.id);
  const end = await first.evaluate(async (id) => {
    const { createStudioProjectStore } = await import("/studio/index.js");
    const store = createStudioProjectStore();
    let rejected = false;
    try { await store.load(id); } catch { rejected = true; }
    await store.remove(id, 2);
    return { rejected, list: await store.list() };
  }, saved.id);
  assert.deepEqual(end, { rejected: true, list: [] });
});
