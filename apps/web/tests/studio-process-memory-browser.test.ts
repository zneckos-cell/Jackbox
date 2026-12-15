import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { promisify } from "node:util";
import { chromium } from "playwright-core";
import { startPreview } from "../src/preview.ts";

const execute = promisify(execFile);
type ProcessInfo = { type: string; id: number };
type MemoryRow = { Id: number; PrivateMemorySize64: number; WorkingSet64: number };
type GpuRow = { Name: string; DedicatedUsage: number; SharedUsage: number; TotalCommitted: number };

// Only inspect PIDs reported by the isolated Playwright browser. These are
// process-wide Windows counters, including shared pages in working sets.
test("studio browser process memory over three minutes", {
  skip: process.platform === "win32" && process.env.JACKBOX_PROCESS_MEMORY === "1"
    ? false : "Opt-in Windows Edge measurement",
  timeout: 270_000,
}, async (t) => {
  const { server, url } = await startPreview();
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: 2 });
  t.after(() => context.close());
  const page = await context.newPage();
  await page.goto(new URL("/studio/en", url).href);
  await page.locator("#workspace").waitFor({ state: "visible" });
  const canvas = page.locator(".paper canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  const session = await browser.newBrowserCDPSession();
  t.after(() => session.detach().catch(() => {}));
  async function sample(elapsedMs: number) {
    const info = await session.send("SystemInfo.getProcessInfo") as { processInfo: ProcessInfo[] };
    const ids = [...new Set(info.processInfo.map((p) => p.id))];
    assert.ok(ids.length && ids.every((id) => Number.isSafeInteger(id) && id > 0));
    const command = `$ErrorActionPreference='Stop'; $p=@(Get-Process -Id ${ids.join(",")} -ErrorAction SilentlyContinue | Select-Object Id,PrivateMemorySize64,WorkingSet64); $g=$null; try { $g=@(Get-CimInstance -Namespace root/cimv2 -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -ErrorAction Stop | Where-Object { $_.Name -match '^pid_(\\d+)_luid_' -and @(${ids.join(",")}) -contains [int]$Matches[1] } | Select-Object Name,DedicatedUsage,SharedUsage,TotalCommitted) } catch {}; @{processes=$p;gpu=$g} | ConvertTo-Json -Compress -Depth 4`;
    const { stdout } = await execute("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], { timeout: 10000 });
    const parsed = JSON.parse(stdout) as { processes: MemoryRow[]; gpu: GpuRow[] | null };
    const rows = parsed.processes;
    const known = rows.filter((row) => ids.includes(row.Id));
    assert.ok(known.length > 0);
    return {
      elapsedMs, reportedProcesses: ids.length, sampledProcesses: known.length,
      privateBytes: known.reduce((sum, row) => sum + row.PrivateMemorySize64, 0),
      workingSetBytes: known.reduce((sum, row) => sum + row.WorkingSet64, 0),
      gpuCounters: parsed.gpu?.some((row) => row.DedicatedUsage > 0 || row.SharedUsage > 0 || row.TotalCommitted > 0) ? parsed.gpu.map((row) => ({
        pid: Number(/^pid_(\d+)_luid_/.exec(row.Name)?.[1]),
        dedicatedBytes: row.DedicatedUsage, sharedBytes: row.SharedUsage, committedBytes: row.TotalCommitted,
      })) : null,
      processes: known.map((row) => ({ type: info.processInfo.find((p) => p.id === row.Id)?.type,
        privateBytes: row.PrivateMemorySize64, workingSetBytes: row.WorkingSet64 })),
    };
  }
  const samples = [await sample(0)];
  const start = performance.now();
  let strokes = 0;
  const intervals = process.env.JACKBOX_PROCESS_MEMORY_PROBE === "1" ? 1 : 12;
  for (let interval = 0; interval < intervals; interval++) {
    const until = start + (interval + 1) * 15000;
    while (performance.now() < until) {
      const t = (performance.now() - start) / 1000;
      const x = box.x + box.width * (0.5 + 0.3 * Math.sin(t * 2.1));
      const y = box.y + box.height * (0.5 + 0.3 * Math.sin(t * 3.2));
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 12, y + 6, { steps: 3 });
      await page.mouse.up();
      strokes++;
      await new Promise<void>((resolve) => setTimeout(resolve, 200));
    }
    samples.push(await sample(performance.now() - start));
  }
  assert.ok(strokes > (intervals === 1 ? 10 : 100) && samples.length === intervals + 1);
  console.log("studio process memory", JSON.stringify({ browser: browser.version(), platform: process.platform,
    strokes, samples, limitation: "Windows GPU counters may be inaccurate or unavailable and are per process and adapter, not canvas allocations. Working sets can double-count shared pages." }));
});
