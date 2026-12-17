import assert from "node:assert/strict";
import test from "node:test";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import { startPreview } from "../src/preview.ts";

type Project = {
  id: string;
  bytes: number[];
  fingerprint: number;
  operations: number;
  metadata: { id: string; name: string; updatedAt: number; version: number };
};
type Sample = { mode: "growing" | "fixed"; cycle: number; heapBytes: number; project: Project };

test("studio heap at reopened checkpoints with growing and fixed journals", {
  skip: process.env.JACKBOX_STUDIO_HISTORY_COMPARE === "1" ? false : "Opt-in isolated local journal comparison",
  timeout: 1_000_000,
}, async () => {
  const { server, url } = await startPreview();
  try {
    const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
    try {
      const probe = process.env.JACKBOX_STUDIO_HISTORY_COMPARE_PROBE === "1";
      const cycleProbe = process.env.JACKBOX_STUDIO_HISTORY_COMPARE_CYCLE_PROBE === "1";
      const cycles = probe ? 2 : cycleProbe ? 1 : 8;
      const drawingMs = probe ? 1_000 : 15_000;
      const samples: Sample[] = [];
      const undoCounts: Record<Sample["mode"], number[]> = { growing: [], fixed: [] };

      async function settle(page: Page) {
        await page.evaluate(() => new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      }

      async function checksum(page: Page) {
        return page.locator(".paper canvas").evaluate((element) => {
          const context = (element as HTMLCanvasElement).getContext("2d");
          if (!context) throw Error("canvasContext");
          const data = context.getImageData(0, 0, context.canvas.width, context.canvas.height).data;
          let hash = 2166136261;
          for (const byte of data) hash = Math.imul(hash ^ byte, 16777619);
          return hash >>> 0;
        });
      }

      async function openStudio(page: Page) {
        await page.goto(new URL("/studio/en", url).href);
        await page.locator("#workspace").waitFor({ state: "visible" });
        await page.locator(".paper canvas").scrollIntoViewIfNeeded();
      }

      async function waitForProjectGrowth(page: Page, previous: Project, operationIncrease: number): Promise<Project> {
        const deadline = Date.now() + 15_000;
        let current: Project | undefined;
        while (Date.now() < deadline) {
          current = await readProject(page);
          if (current.metadata.version > previous.metadata.version &&
            current.operations >= previous.operations + operationIncrease) return current;
          await page.waitForTimeout(100);
        }
        throw Error(`projectSaveDidNotPersistOperations:${current?.operations ?? "missing"}`);
      }

      async function waitForInitialProject(page: Page, minimumOperations: number): Promise<Project> {
        const deadline = Date.now() + 15_000;
        while (Date.now() < deadline) {
          try {
            const current = await readProject(page);
            if (current.operations >= minimumOperations) return current;
          } catch { /* The studio creates the first project on its first saved edit. */ }
          await page.waitForTimeout(100);
        }
        throw Error("initialProjectSaveDidNotPersistOperations");
      }

      async function readProject(page: Page): Promise<Project> {
        return page.evaluate(async () => {
          const id = sessionStorage.getItem("jackbox:studio-active:v1");
          if (!id) throw Error("activeProjectMissing");
          const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open("jackbox-studio-projects", 1);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(request.result);
          });
          try {
            return await new Promise<Project>((resolve, reject) => {
              const tx = db.transaction(["info", "files"], "readonly");
              const fileRequest = tx.objectStore("files").get(id);
              const infoRequest = tx.objectStore("info").get(id);
              let file: Uint8Array | undefined;
              let metadata: Project["metadata"] | undefined;
              tx.onabort = () => reject(tx.error ?? Error("readAborted"));
              tx.onerror = () => reject(tx.error ?? Error("readFailed"));
              tx.oncomplete = () => {
                if (!(file instanceof Uint8Array) || metadata?.id !== id || !Number.isSafeInteger(metadata.version)) {
                  reject(Error("invalidProjectRecord"));
                  return;
                }
                const bytes = Array.from(file);
                const payload = JSON.parse(new TextDecoder().decode(file.subarray(76))) as [number, unknown, unknown[]];
                let fingerprint = 2166136261;
                for (const byte of file) fingerprint = Math.imul(fingerprint ^ byte, 16777619);
                resolve({ id, bytes, fingerprint: fingerprint >>> 0, operations: payload[2].length, metadata });
              };
              fileRequest.onerror = () => reject(fileRequest.error ?? Error("fileReadFailed"));
              fileRequest.onsuccess = () => { file = fileRequest.result as Uint8Array | undefined; };
              infoRequest.onerror = () => reject(infoRequest.error ?? Error("infoReadFailed"));
              infoRequest.onsuccess = () => { metadata = infoRequest.result as typeof metadata; };
            });
          } finally { db.close(); }
        });
      }

      async function restoreSnapshot(page: Page, snapshot: Project) {
        await page.evaluate(async ({ id, bytes, metadata }) => {
          const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open("jackbox-studio-projects", 1);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(request.result);
          });
          try {
            await new Promise<void>((resolve, reject) => {
              const tx = db.transaction(["info", "files"], "readwrite");
              tx.objectStore("files").put(new Uint8Array(bytes), id);
              const current = tx.objectStore("info").get(id);
              current.onsuccess = () => {
                const currentMetadata = current.result as Project["metadata"] | undefined;
                if (!currentMetadata || currentMetadata.id !== id || metadata.id !== id) {
                  tx.abort();
                  reject(Error("snapshotMetadataMismatch"));
                  return;
                }
                tx.objectStore("info").put(metadata);
              };
              current.onerror = () => { tx.abort(); reject(current.error ?? Error("metadataReadFailed")); };
              tx.oncomplete = () => resolve();
              tx.onabort = () => reject(tx.error ?? Error("snapshotRestoreAborted"));
              tx.onerror = () => reject(tx.error ?? Error("snapshotRestoreFailed"));
            });
          } finally { db.close(); }
        }, { id: snapshot.id, bytes: snapshot.bytes, metadata: snapshot.metadata });
        const restored = await readProject(page);
        assert.deepEqual(restored, snapshot, "fixed checkpoint restores exact project bytes and metadata version");
      }

      async function capture(page: Page, mode: Sample["mode"], cycle: number, cdp: Awaited<ReturnType<BrowserContext["newCDPSession"]>>) {
        await settle(page);
        await cdp.send("HeapProfiler.collectGarbage");
        await settle(page);
        const heap = await cdp.send("Runtime.getHeapUsage") as { usedSize: number };
        assert.ok(heap.usedSize > 0);
        const project = await readProject(page);
        samples.push({ mode, cycle, heapBytes: heap.usedSize, project });
      }

      for (const mode of ["growing", "fixed"] as const) {
        const context = await browser.newContext({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: 2 });
        try {
          const page = await context.newPage();
          const cdp = await context.newCDPSession(page);
          try {
            await openStudio(page);
            const baselinePixels = await checksum(page);
            const box = await page.locator(".paper canvas").boundingBox();
            assert.ok(box);
            const left = Math.max(box.x, 0) + 10;
            const top = Math.max(box.y, 0) + 10;

            // A single identical warm-up stroke creates a stable, nonempty baseline journal.
            await page.mouse.move(left + 50, top + 50);
            await page.mouse.down();
            await page.mouse.move(left + 100, top + 85, { steps: 6 });
            await page.mouse.up();
            await page.locator("#undo").click();
            const warmedProject = await waitForInitialProject(page, 2);
            assert.equal(await checksum(page), baselinePixels, "warm-up undo restores the baseline pixels");
            const fixedSnapshot = warmedProject;
            assert.ok(fixedSnapshot.operations > 0);
            await capture(page, mode, 0, cdp);

            for (let cycle = 1; cycle <= cycles; cycle++) {
              const before = await checksum(page);
              const beforeCycle = await readProject(page);
              const start = performance.now();
              let strokes = 0;
              do {
                const x = left + 10 + 20 * (strokes % 4);
                const y = top + 10 + 20 * (strokes % 4);
                await page.mouse.move(x, y);
                await page.mouse.down();
                await page.mouse.move(x + 40, y + 15, { steps: 6 });
                await page.mouse.up();
                strokes++;
                await new Promise<void>((resolve) => setTimeout(resolve, 1_000));
              } while (performance.now() - start < drawingMs);
              await settle(page);
              assert.notEqual(await checksum(page), before, "drawing changes pixels");
              const undo = page.locator("#undo");
              let undone = 0;
              while (await undo.isEnabled()) {
                assert.ok(undone < strokes, `${mode} cycle ${cycle}: more undo entries than ${strokes} attempted strokes`);
                await undo.click();
                undone++;
                await settle(page);
              }
              undoCounts[mode].push(undone);
              assert.ok(undone > 0, `${mode} cycle ${cycle}: no undo entries after drawing`);
              assert.equal(await checksum(page), before,
                `${mode} cycle ${cycle}: ${undone} of ${strokes} attempted gestures were undone`);
              await waitForProjectGrowth(page, beforeCycle, undone * 2);

              const afterUndo = await readProject(page);
              if (mode === "growing") {
                assert.ok(afterUndo.operations > fixedSnapshot.operations, "growing checkpoint retains added journal operations");
                assert.ok(afterUndo.bytes.length > fixedSnapshot.bytes.length, "growing checkpoint retains added journal bytes");
                assert.ok(afterUndo.metadata.version > fixedSnapshot.metadata.version, "growing checkpoint advances the project version");
              }
              await page.goto(url);
              assert.equal(await page.locator("#workspace").count(), 0, "studio is closed before checkpoint restore");
              if (mode === "fixed") await restoreSnapshot(page, fixedSnapshot);
              await openStudio(page);
              assert.equal(await checksum(page), baselinePixels, "reopened studio preserves baseline pixels");
              const reopened = await readProject(page);
              if (mode === "fixed") assert.deepEqual(reopened, fixedSnapshot, "fixed checkpoint keeps byte fingerprint, metadata, version, and operation count");
              else assert.deepEqual(reopened, afterUndo, "growing checkpoint retains its saved journal across reopen");
              await capture(page, mode, cycle, cdp);
            }
          } finally { await cdp.detach(); }
        } finally { await context.close(); }
      }

      const growing = samples.filter((sample) => sample.mode === "growing");
      const fixed = samples.filter((sample) => sample.mode === "fixed");
      assert.equal(growing.length, cycles + 1);
      assert.equal(fixed.length, cycles + 1);
      for (const sample of fixed.slice(1)) assert.deepEqual(sample.project, fixed[0]?.project, "fixed opened checkpoints have identical journal data");
      for (let index = 1; index < growing.length; index++) {
        assert.ok((growing[index]?.project.operations ?? 0) > (growing[index - 1]?.project.operations ?? 0), "growing journal operation count rises between checkpoints");
        assert.ok((growing[index]?.project.bytes.length ?? 0) > (growing[index - 1]?.project.bytes.length ?? 0), "growing journal byte length rises between checkpoints");
      }
      const report = samples.map(({ mode, cycle, heapBytes, project }) => ({ mode, cycle, heapBytes,
        projectOperations: project.operations, projectBytes: project.bytes.length,
        projectFingerprint: project.fingerprint, projectVersion: project.metadata.version }));
      assert.deepEqual({ operations: growing[0]?.project.operations, bytes: growing[0]?.project.bytes.length,
        version: growing[0]?.project.metadata.version }, { operations: fixed[0]?.project.operations,
        bytes: fixed[0]?.project.bytes.length, version: fixed[0]?.project.metadata.version },
      "modes begin with the same warm-up journal shape");
      assert.deepEqual(undoCounts.fixed, undoCounts.growing,
        "both modes produced the same undoable stroke count in each matched drawing cycle");
      console.log("studio history comparison", JSON.stringify({ cycles, drawingMs, browser: browser.version(), samples: report,
        undoableStrokesPerCycle: undoCounts,
        limitation: "Heap is the page JavaScript heap after forced GC at reopened checkpoints. Snapshot restores isolate saved journal growth; this does not measure canvas native allocations, prove a leak, or establish physical-device performance." }));
    } finally { await browser.close(); }
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
