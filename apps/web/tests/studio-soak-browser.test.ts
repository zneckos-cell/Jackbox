import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { promisify } from "node:util";
import { chromium } from "playwright-core";
import { startPreview } from "../src/preview.ts";

const execute = promisify(execFile);

test("studio resources across drawing, undo and reopening cycles", {
  skip: process.env.JACKBOX_STUDIO_SOAK === "1" ? false : "Opt-in local studio cycle test",
  timeout: 600_000,
}, async () => {
  const { server, url } = await startPreview();
  try {
    const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: 2 });
      try {
        const page = await context.newPage();
        await page.addInitScript(() => {
          const key = "jackbox-studio-soak-navigation";
          function record(event: "pagehide" | "pageshow", persisted: boolean) {
            try {
              const rows = JSON.parse(sessionStorage.getItem(key) ?? "[]") as { event: string; persisted: boolean; path: string }[];
              rows.push({ event, persisted, path: location.pathname });
              sessionStorage.setItem(key, JSON.stringify(rows));
            } catch { /* Navigation telemetry is optional and must not interrupt the test. */ }
          }
          addEventListener("pagehide", (event) => record("pagehide", event.persisted));
          addEventListener("pageshow", (event) => record("pageshow", event.persisted));
        });
        page.on("dialog", async (dialog) => {
          if (dialog.type() === "beforeunload") await dialog.accept();
          else await dialog.dismiss();
        });
        const browserSession = await browser.newBrowserCDPSession();
        const cdp = await context.newCDPSession(page);
        const samples: { cycle: number; phase: "opened" | "undone" | "idle"; heapBytes: number; projectOps: number | null;
          projectBytes: number | null; projectVersion: number | null; projectKinds: Record<string, number> | null;
          processCount: number; privateBytes: number | null }[] = [];
        const navigation: { cycle: number; pagehidePersisted: boolean | null; pageshowPersisted: boolean | null }[] = [];
        const probe = process.env.JACKBOX_STUDIO_SOAK_PROBE === "1";
        const idle = process.env.JACKBOX_STUDIO_SOAK_IDLE === "1";
        const cycles = probe ? 2 : 8;
        const drawingMs = probe ? 1000 : 45_000;
        async function settle() {
          await page.evaluate(() => new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        }
        async function checksum() {
          return page.locator(".paper canvas").evaluate((element) => {
            const surface = element as HTMLCanvasElement;
            const ctx = surface.getContext("2d");
            if (!ctx) throw Error("canvasContext");
            let hash = 2166136261;
            for (const byte of ctx.getImageData(0, 0, surface.width, surface.height).data)
              hash = Math.imul(hash ^ byte, 16777619);
            return hash >>> 0;
          });
        }
        async function openStudio() {
          await page.goto(new URL("/studio/en", url).href);
          await page.locator("#workspace").waitFor({ state: "visible" });
          await page.locator(".paper canvas").scrollIntoViewIfNeeded();
        }
        async function sample(cycle: number, phase: "opened" | "undone" | "idle") {
          await settle();
          await cdp.send("HeapProfiler.collectGarbage");
          await settle();
          const heap = await cdp.send("Runtime.getHeapUsage") as { usedSize: number };
          const project = await page.evaluate(async () => {
            const id = sessionStorage.getItem("jackbox:studio-active:v1");
            if (!id) return null;
            const db = await new Promise<IDBDatabase>((resolve, reject) => {
              const request = indexedDB.open("jackbox-studio-projects", 1);
              request.onerror = () => reject(request.error);
              request.onsuccess = () => resolve(request.result);
            });
            try {
              return await new Promise<{ operations: number; bytes: number; version: number; kinds: Record<string, number> }>((resolve, reject) => {
                const tx = db.transaction(["info", "files"], "readonly");
                const fileRequest = tx.objectStore("files").get(id);
                const infoRequest = tx.objectStore("info").get(id);
                let bytes: Uint8Array | undefined;
                let version: number | undefined;
                const finish = () => {
                  if (fileRequest.readyState !== "done" || infoRequest.readyState !== "done") return;
                  if (!bytes || version === undefined) { resolve({ operations: 0, bytes: 0, version: 0, kinds: {} }); return; }
                  const payload = JSON.parse(new TextDecoder().decode(bytes.subarray(76))) as [number, unknown, unknown[]];
                  const kinds: Record<string, number> = {};
                  for (const raw of payload[2]) {
                    const kind = typeof raw === "object" && raw !== null && "kind" in raw && typeof raw.kind === "string" ? raw.kind : "unknown";
                    kinds[kind] = (kinds[kind] ?? 0) + 1;
                  }
                  resolve({ operations: payload[2].length, bytes: bytes.byteLength, version, kinds });
                };
                fileRequest.onerror = () => reject(fileRequest.error);
                fileRequest.onsuccess = () => { bytes = fileRequest.result as Uint8Array | undefined; finish(); };
                infoRequest.onerror = () => reject(infoRequest.error);
                infoRequest.onsuccess = () => { version = (infoRequest.result as { version?: number } | undefined)?.version; finish(); };
              });
            } finally { db.close(); }
          });
          const info = await browserSession.send("SystemInfo.getProcessInfo") as { processInfo: { id: number }[] };
          const ids = [...new Set(info.processInfo.map((p) => p.id))];
          assert.ok(ids.length && ids.every((id) => Number.isSafeInteger(id) && id > 0));
          let privateBytes: number | null = null;
          if (process.platform === "win32") {
            const command = `@(Get-Process -Id ${ids.join(",")} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty PrivateMemorySize64) | ConvertTo-Json -Compress`;
            const { stdout } = await execute("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], { timeout: 10000 });
            if (stdout.trim()) {
              const values = JSON.parse(stdout) as number | number[];
              privateBytes = (Array.isArray(values) ? values : [values]).reduce((sum, n) => sum + n, 0);
            }
          }
          assert.ok(heap.usedSize > 0);
          samples.push({ cycle, phase, heapBytes: heap.usedSize, projectOps: project?.operations ?? null,
            projectBytes: project?.bytes ?? null, projectVersion: project?.version ?? null, projectKinds: project?.kinds ?? null,
            processCount: ids.length, privateBytes });
        }
        try {
          await openStudio();
          await sample(0, "opened");
          function readNavigation(cycle: number) {
            return page.evaluate((cycleNumber) => {
              const rows = JSON.parse(sessionStorage.getItem("jackbox-studio-soak-navigation") ?? "[]") as
                { event: string; persisted: boolean; path: string }[];
              const studioHides = rows.filter((row) => row.event === "pagehide" && row.path === "/studio/en");
              const studioShows = rows.filter((row) => row.event === "pageshow" && row.path === "/studio/en");
              return { cycle: cycleNumber, pagehidePersisted: studioHides.at(-1)?.persisted ?? null,
                pageshowPersisted: studioShows.at(-1)?.persisted ?? null };
            }, cycle);
          }
          for (let cycle = 1; cycle <= cycles; cycle++) {
            await page.locator(".paper canvas").scrollIntoViewIfNeeded();
            const box = await page.locator(".paper canvas").boundingBox();
            assert.ok(box);
            const viewport = page.viewportSize();
            assert.ok(viewport);
            const left = Math.max(box.x, 0) + 10;
            const top = Math.max(box.y, 0) + 10;
            const width = Math.min(box.x + box.width, viewport.width) - left - 60;
            const height = Math.min(box.y + box.height, viewport.height) - top - 30;
            assert.ok(width > 100 && height > 100);
            const before = await checksum();
            const start = performance.now();
            let strokes = 0;
            if (idle) {
              await new Promise<void>((resolve) => setTimeout(resolve, drawingMs));
            } else {
              do {
                const x = left + width * (0.25 + 0.1 * (strokes % 4));
                const y = top + height * (0.25 + 0.1 * (strokes % 4));
                await page.mouse.move(x, y);
                await page.mouse.down();
                await page.mouse.move(x + 40, y + 15, { steps: 6 });
                await page.mouse.up();
                strokes++;
                await new Promise<void>((resolve) => setTimeout(resolve, 1000));
              } while (performance.now() - start < drawingMs);
            }
            await settle();
            if (!idle) {
              assert.notEqual(await checksum(), before, "drawing changes pixels");
              for (let n = 0; n < strokes; n++) {
                await page.locator("#undo").click();
                await settle();
              }
            }
            assert.equal(await checksum(), before, "undo restores pixels");
            if (!idle) {
              await page.waitForTimeout(650);
              await page.waitForFunction(() => document.querySelector("#projectStatus")?.textContent?.includes("Saved locally."), null, { timeout: 15_000 });
            }
            await sample(cycle, idle ? "idle" : "undone");
            await page.goto(url);
            assert.equal(await page.locator("#workspace").count(), 0, "studio is closed at hub");
            navigation.push(await readNavigation(cycle));
            await openStudio();
            navigation[navigation.length - 1] = await readNavigation(cycle);
            assert.equal(await checksum(), before, "reopened studio preserves the post-undo image");
            await sample(cycle, "opened");
            const afterUndo = samples[samples.length - 2];
            const afterOpen = samples.at(-1);
            if (afterUndo?.projectVersion !== null && afterUndo?.projectVersion !== undefined && afterOpen) {
              assert.deepEqual({ projectVersion: afterOpen.projectVersion, projectOps: afterOpen.projectOps,
                projectBytes: afterOpen.projectBytes, projectKinds: afterOpen.projectKinds },
              { projectVersion: afterUndo.projectVersion, projectOps: afterUndo.projectOps,
                projectBytes: afterUndo.projectBytes, projectKinds: afterUndo.projectKinds },
              "reopening does not rewrite the saved project journal");
            }
          }
          assert.equal(samples.length, cycles * 2 + 1);
          console.log("studio soak", JSON.stringify({ mode: idle ? "idle" : "drawing", cycles, drawingMs, browser: browser.version(), samples, navigation,
            limitation: "Page heap after GC and browser process private bytes. Process changes and caches affect comparisons. No proof of leak freedom or physical performance." }));
        } finally {
          await cdp.detach();
          await browserSession.detach();
        }
      } finally {
        await context.close();
      }
    } finally {
      await browser.close();
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
