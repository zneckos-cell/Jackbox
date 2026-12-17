import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright-core";
import { startPreview } from "../../../web/dist/apps/web/src/preview.js";
import { testBlindRelay } from "./blind-relay-browser.mjs";

const database = new URL(process.env.JACKBOX_TEST_PG_URL ?? "");
if (database.hostname !== "127.0.0.1" || database.protocol !== "postgresql:" || database.pathname !== "/postgres")
  throw Error("isolatedLoopbackDatabaseRequired");
const listener = createServer();
listener.listen(0, "127.0.0.1");
await once(listener, "listening");
const address = listener.address();
if (!address || typeof address === "string") throw Error("invalidPort");
const port = address.port;
await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
const api = `http://127.0.0.1:${port}`;
const entry = fileURLToPath(new URL("../../dist/src/main.js", import.meta.url));
const env = { ...process.env, DATABASE_URL: database.href, JACKBOX_GUEST_SECRET: randomBytes(32).toString("hex"), PORT: String(port) };
await promisify(execFile)(process.execPath, [entry, "--migrate"], { env });
const child = spawn(process.execPath, [entry], {
  env,
  stdio: "ignore",
});
let browser;
let preview;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw Error("serverExited");
    try { if ((await fetch(`${api}/health`)).ok) { ready = true; break; } } catch {}
    await delay(100);
  }
  assert.ok(ready, "server startup");
  process.env.JACKBOX_API_URL = api;
  process.env.JACKBOX_WEB_SECRET = randomBytes(32).toString("hex");
  preview = await startPreview();
  browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  if (process.env.JACKBOX_BLIND_ONLY) {
    await testBlindRelay(browser, new URL("/play/en", preview.url).href);
  } else {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const pages = await Promise.all(contexts.map((context) => context.newPage()));
  const [host, guest] = pages;
  for (const page of pages) await page.goto(new URL("/play/en", preview.url).href);
  await host.locator('[name="name"]').fill("Host");
  await host.getByRole("button", { name: "Create room" }).click();
  const code = new URL(await host.locator("#invite-link").inputValue(), preview.url).searchParams.get("code");
  assert.ok(code);
  const drawSettings = host.locator('form:has(select[name="gameKey"])');
  await drawSettings.locator('[name="roundsPolicy"]').selectOption("open");
  await drawSettings.locator('[name="earlyFinish"]').check();
  await drawSettings.getByRole("button", { name: "Save" }).click();
  assert.equal(await drawSettings.locator('[name="roundsPolicy"]').inputValue(), "open");
  assert.equal(await drawSettings.locator('[name="earlyFinish"]').isChecked(), true);
  assert.deepEqual(await drawSettings.locator('[name="categories"]:checked').evaluateAll((fields) => fields.map((f) => f.value)), ["easy", "kids"]);
  await guest.locator('[name="name"]').fill("Guest");
  await guest.locator('[name="code"]').fill(code);
  await guest.getByRole("button", { name: "Join", exact: true }).click();
  for (const page of pages) {
    await page.goto(new URL("/play/en", preview.url).href);
    await page.getByRole("button", { name: "Ready", exact: true }).click();
  }
  for (const page of pages) {
    await page.goto(new URL("/play/en", preview.url).href);
    await page.getByRole("button", { name: "Confirm start" }).click();
  }
  for (const page of pages) await page.goto(new URL("/play/en", preview.url).href);
  const chooser = (await host.locator('[value="game-prompt"]').count()) ? host : guest;
  await chooser.locator('[value="game-prompt"]').first().click();
  const play = new URL("/play/en", preview.url).href;
  async function visit(page) {
    for (let attempt = 0; ; attempt++) {
      try { await page.goto(play, { waitUntil: "domcontentloaded" }); return; }
      catch (error) {
        if (attempt >= 5 || !String(error).includes("ERR_ABORTED")) throw error;
        await delay(250);
      }
    }
  }
  async function openDrawing(page) {
    await visit(page);
    await page.waitForURL("**/play/draw/en", { timeout: 35000 });
    await page.waitForFunction(() => !document.querySelector("#submit")?.disabled);
  }
  async function waitForPhase(page, phase, previousKey = "") {
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      await visit(page);
      const key = await page.locator("body").getAttribute("data-view-key");
      if (key !== previousKey && await page.getByRole("heading", { name: new RegExp(`Game phase: ${phase}`), exact: true }).count())
        return key;
      await delay(500);
    }
    throw Error(`phaseTimeout:${phase}`);
  }
  await openDrawing(host);
  await host.waitForFunction(() => !document.querySelector("#submit")?.disabled);
  await host.locator("canvas").click();
  await host.locator("#modeSwitch").click();
  await host.locator("#addLayer").click();
  assert.equal(await host.locator("#layerList > li").count(), 2);
  await host.locator("canvas").click({ position: { x: 120, y: 120 } });
  await host.locator("#filterPreview").click();
  await host.locator("#filterApply").click();
  await host.getByText("Saved", { exact: true }).waitFor();
  const image = await host.locator("canvas").evaluate((canvas) => canvas.toDataURL());
  await host.reload();
  await host.waitForFunction(() => !document.querySelector("#submit")?.disabled);
  await host.locator("#modeSwitch").click();
  assert.equal(await host.locator("#layerList > li").count(), 2);
  assert.equal(await host.locator("canvas").evaluate((canvas) => canvas.toDataURL()), image);
  await host.locator("#submit").click();
  await host.waitForURL("**/play/en");
  console.log("Real PostgreSQL browser lobby, drawing save, reload and submission verified");

  await openDrawing(guest);
  await guest.waitForFunction(() => !document.querySelector("#submit")?.disabled);
  await guest.locator("canvas").click();
  await guest.getByText("Saved", { exact: true }).waitFor();
  await guest.locator("#submit").click();
  await guest.waitForURL("**/play/en");
  let previousVoting = "";
  for (let index = 0; index < 2; index++) {
    previousVoting = await waitForPhase(host, "Voting", previousVoting);
    await guest.goto(play);
    const voter = (await host.locator('[value="game-vote"]').count()) ? host : guest;
    await voter.getByRole("button", { name: "Rate 8", exact: true }).click();
    const reaction = voter.locator('[value="game-reaction"]').first();
    await reaction.click();
  }
  await waitForPhase(host, "Round results");
  await host.locator('[value="game-finish"]').click();
  await host.getByRole("heading", { name: /Game phase: Final results/ }).waitFor();
  await host.locator('[value="game-advance"]').click();
  await waitForPhase(host, "Awards");
  await waitForPhase(host, "Gallery");
  assert.equal(await host.locator("article").count(), 2);
  const galleryForm = host.locator('form:has([value="game-query"])');
  await galleryForm.locator('[name="sort"]').selectOption("creator");
  await galleryForm.locator('[name="direction"]').selectOption("asc");
  const creator = await galleryForm.locator('[name="creator"] option').nth(1).getAttribute("value");
  assert.ok(creator);
  await galleryForm.locator('[name="creator"]').selectOption(creator);
  await galleryForm.locator('[value="game-query"]').click();
  assert.equal(await host.locator("article").count(), 1);
  assert.equal(await galleryForm.locator('[name="sort"]').inputValue(), "creator");
  assert.equal(await galleryForm.locator('[name="direction"]').inputValue(), "asc");
  assert.equal(await galleryForm.locator('[name="creator"]').inputValue(), creator);
  const downloadPromise = host.waitForEvent("download");
  await host.getByRole("link", { name: "Download full gallery as ZIP" }).click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), "gallery.zip");
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const archive = Buffer.concat(chunks);
  assert.equal(archive.subarray(0, 4).toString("hex"), "504b0304");
  assert.ok(archive.length > 100);
  console.log("Real PostgreSQL browser voting, reactions, results, awards, gallery query and ZIP verified");

  const relayContexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [relayHost, relayGuest] = await Promise.all(relayContexts.map((context) => context.newPage()));
  await relayHost.goto(play);
  await relayHost.locator('[name="name"]').fill("Relay host");
  await relayHost.getByRole("button", { name: "Create room" }).click();
  const relayCode = new URL(await relayHost.locator("#invite-link").inputValue(), play).searchParams.get("code");
  assert.ok(relayCode);
  const settings = relayHost.locator('form:has(select[name="gameKey"])');
  await settings.locator('[name="gameKey"]').selectOption("drawing-relay");
  await settings.locator('[name="mode"]').selectOption("parallel");
  await settings.locator('[name="durationMs"]').selectOption("60000");
  await settings.locator('[name="describeMs"]').selectOption("15000");
  await settings.locator('[name="lockPrevious"]').check();
  await settings.locator('[name="relayFinalVote"]').check();
  await settings.getByRole("button", { name: "Save" }).click();
  await relayHost.goto(play);
  assert.equal(await settings.locator('[name="gameKey"]').inputValue(), "drawing-relay");
  assert.equal(await settings.locator('[name="mode"]').inputValue(), "parallel");
  assert.equal(await settings.locator('[name="durationMs"]').inputValue(), "60000");
  assert.equal(await settings.locator('[name="describeMs"]').inputValue(), "15000");
  assert.equal(await settings.locator('[name="lockPrevious"]').isChecked(), true);
  assert.equal(await settings.locator('[name="relayFinalVote"]').isChecked(), true);
  await relayGuest.goto(play);
  await relayGuest.locator('[name="name"]').fill("Relay guest");
  await relayGuest.locator('[name="code"]').fill(relayCode);
  await relayGuest.getByRole("button", { name: "Join", exact: true }).click();
  for (const page of [relayHost, relayGuest]) {
    await page.goto(play);
    await page.getByRole("button", { name: "Ready", exact: true }).click();
  }
  for (const page of [relayHost, relayGuest]) {
    await page.goto(play);
    await page.getByRole("button", { name: "Confirm start" }).click();
  }
  for (const [index, page] of [relayHost, relayGuest].entries()) {
    await page.goto(play);
    await page.locator('[name="instruction"]').fill(`Add a tree ${index}`);
    await page.locator('[value="game-describe"]').click();
  }
  console.log("Real PostgreSQL browser parallel relay settings and descriptions verified");
  async function waitForDraw(page, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await visit(page);
      if (new URL(page.url()).pathname === "/play/draw/en") return;
      await delay(1000);
    }
    throw Error("relayDrawTimeout");
  }
  for (const page of [relayHost, relayGuest]) {
    await waitForDraw(page, 35000);
    await page.waitForFunction(() => !document.querySelector("#submit")?.disabled);
    await page.locator("canvas").click();
    await page.getByText("Saved", { exact: true }).waitFor();
    await page.locator("#submit").click();
    await page.waitForURL("**/play/en");
  }
  for (const [index, page] of [relayHost, relayGuest].entries()) {
    const deadline = Date.now() + 75000;
    while (true) {
      await visit(page);
      if (await page.locator('[value="game-describe"]').count()) break;
      if (Date.now() >= deadline) throw Error("relayDescribeTimeout");
      await delay(1000);
    }
    await page.locator('[name="instruction"]').fill(`Add a branch ${index}`);
    await page.locator('[value="game-describe"]').click();
  }
  for (const page of [relayHost, relayGuest]) {
    await waitForDraw(page, 95000);
    await page.waitForFunction(() => !document.querySelector("#submit")?.disabled);
    await page.locator("#modeSwitch").click();
    assert.ok(await page.locator('#layerList [data-layer-control="select"]:disabled').count());
    assert.equal(await page.locator("#filterTargetComposite").evaluate((option) => option.disabled), true);
    await page.locator("canvas").click({ position: { x: 120, y: 120 } });
    await page.getByText("Saved", { exact: true }).waitFor();
    await page.reload();
    await page.waitForFunction(() => !document.querySelector("#submit")?.disabled);
    await page.locator("#submit").click();
    await page.waitForURL("**/play/en");
  }
  console.log("Real PostgreSQL browser relay drawing, protected composite and submission verified");
  await testBlindRelay(browser, play);
  }
} finally {
  await browser?.close();
  preview?.server.close();
  if (child.exitCode === null) {
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }
}
