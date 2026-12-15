import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Pool } from "pg";
import { chromium } from "playwright-core";
import { startPreview } from "../../../web/dist/apps/web/src/preview.js";

const auth = new URL(process.env.JACKBOX_REAL_AUTH_URL ?? "");
const mail = new URL(process.env.JACKBOX_REAL_MAIL_URL ?? "");
const database = new URL(process.env.JACKBOX_REAL_DB_URL ?? "");
const key = process.env.JACKBOX_REAL_KEY;
if ([auth, mail, database].some((url) => url.hostname !== "127.0.0.1" || url.search) ||
  auth.protocol !== "http:" || mail.protocol !== "http:" || !["postgres:", "postgresql:"].includes(database.protocol) || !key)
  throw Error("localEndpointsRequired");

const admin = new Pool({ connectionString: database.href });
const dbName = `jackbox_test_${randomBytes(12).toString("hex")}`;
const gameDatabase = new URL(database.href);
gameDatabase.pathname = `/${dbName}`;
const emails = [0, 1].map(() => `jackbox-browser-${randomUUID()}@example.test`);
const password = `Test-${randomUUID()}!`;
const entry = fileURLToPath(new URL("../../dist/src/main.js", import.meta.url));
let created = false;
let child;
let preview;
let browser;
let stage = "setup";

async function freePort() {
  const listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const address = listener.address();
  if (!address || typeof address === "string") throw Error("invalidPort");
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return address.port;
}
async function verificationCode(email) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const list = await (await fetch(`${mail.origin}/api/v1/messages?limit=100`)).json();
    const message = list.messages.find((m) => m.To?.some((to) => to.Address?.toLowerCase() === email));
    if (message) {
      const detail = await (await fetch(`${mail.origin}/api/v1/message/${encodeURIComponent(message.ID)}`)).json();
      const links = `${detail.HTML ?? ""} ${detail.Text ?? ""}`.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
      const link = links.map((value) => value.replaceAll("&amp;", "&"))
        .find((value) => value.startsWith(`${auth.origin}/auth/v1/verify?`));
      if (link) {
        const response = await fetch(link, { redirect: "manual" });
        const location = response.headers.get("location");
        const code = location && new URL(location).searchParams.get("code");
        if (!code) throw Error("verificationCodeMissing");
        return code;
      }
    }
    await delay(500);
  }
  throw Error("mailMissing");
}
try {
  // Only this randomly named database receives game migrations and game data.
  await admin.query(`CREATE DATABASE "${dbName}"`);
  created = true;
  const apiPort = await freePort();
  const webPort = await freePort();
  if (apiPort === webPort) throw Error("portCollision");
  const api = `http://127.0.0.1:${apiPort}`;
  const origin = `http://127.0.0.1:${webPort}`;
  const env = { ...process.env, DATABASE_URL: gameDatabase.href, PORT: String(apiPort),
    JACKBOX_GUEST_SECRET: randomBytes(32).toString("hex"), JACKBOX_ACCOUNT_ORIGIN: origin,
    JACKBOX_ACCOUNT_DATABASE_URL: database.href, JACKBOX_SUPABASE_URL: auth.origin,
    JACKBOX_SUPABASE_PUBLISHABLE_KEY: key };
  await promisify(execFile)(process.execPath, [entry, "--migrate"], { env });
  child = spawn(process.execPath, [entry], { env, stdio: "ignore" });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw Error("serverExited");
    try { if ((await fetch(`${api}/health`)).ok) { ready = true; break; } } catch {}
    await delay(100);
  }
  assert.ok(ready);
  process.env.JACKBOX_API_URL = api;
  process.env.JACKBOX_ACCOUNT_ORIGIN = origin;
  process.env.JACKBOX_WEB_SECRET = randomBytes(32).toString("hex");
  preview = await startPreview(webPort);
  browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  const contexts = await Promise.all([0, 1, 2].map(() => browser.newContext({ locale: "en-US" })));
  const pages = await Promise.all(contexts.map((context) => context.newPage()));
  const [host, member, guest] = pages;
  const play = `${origin}/play/en`;
  stage = "lobby";
  for (const page of pages) await page.goto(play);
  await host.locator('[name="name"]').fill("Account host");
  await host.getByRole("button", { name: "Create room" }).click();
  const roomCode = await host.locator("h2 strong").innerText();
  const settings = host.locator('form:has(select[name="gameKey"])');
  await settings.locator('[name="roundsPolicy"]').selectOption("open");
  await settings.locator('[name="earlyFinish"]').check();
  await settings.getByRole("button", { name: "Save" }).click();
  for (const [page, name] of [[member, "Account member"], [guest, "Guest"]]) {
    await page.goto(play);
    await page.locator('[name="name"]').fill(name);
    await page.locator('[name="code"]').fill(roomCode);
    await page.getByRole("button", { name: "Join", exact: true }).click();
  }
  for (const page of pages) {
    await page.goto(play);
    await page.getByRole("button", { name: "Ready", exact: true }).click();
  }
  for (const page of pages) {
    await page.goto(play);
    await page.getByRole("button", { name: "Confirm start" }).click();
  }
  stage = "draw";
  for (const page of pages) await page.goto(play);
  const chooser = (await Promise.all(pages.map((page) => page.locator('[value="game-prompt"]').count()))).findIndex(Boolean);
  if (chooser < 0) throw Error("chooserMissing");
  await pages[chooser].locator('[value="game-prompt"]').first().click();
  for (const page of pages) {
    await page.goto(play);
    await page.getByRole("link", { name: "Draw", exact: true }).click();
    await page.waitForFunction(() => !document.querySelector("#submit")?.disabled);
    await page.locator("canvas").click();
    await page.getByText("Saved", { exact: true }).waitFor();
    await page.locator("#submit").click();
    await page.waitForURL("**/play/en");
  }
  stage = "voting";
  for (let index = 0; index < pages.length; index++) {
    for (const page of pages) await page.goto(play);
    await host.getByRole("heading", { name: /Game phase: Voting/ }).waitFor();
    for (const page of pages) {
      const rate = page.getByRole("button", { name: "Rate 8", exact: true });
      if (await rate.count()) { await rate.click(); await page.goto(play); }
    }
    await host.goto(play);
    await host.getByRole("heading", { name: /Game phase: Reveal/ }).waitFor();
    await host.locator('[value="game-advance"]').click();
  }
  stage = "results";
  await host.getByRole("heading", { name: /Game phase: Round results/ }).waitFor();
  assert.equal(await host.locator("ol li").count(), pages.length);
  for (const entry of await host.locator("ol li").all()) assert.match(await entry.innerText(), /Points: 8/);
  await host.locator('[value="game-finish"]').click();
  for (const page of pages) {
    await page.goto(play);
    await page.getByRole("heading", { name: /Game phase: Final results/ }).waitFor();
    assert.equal(await page.locator("ol li").count(), pages.length);
    for (const entry of await page.locator("ol li").all()) assert.match(await entry.innerText(), /Points: 8/);
  }
  stage = "rematch";
  await host.goto(play);
  await host.locator('[value="game-advance"]').click();
  await host.getByRole("heading", { name: /Game phase: Awards/ }).waitFor();
  await host.locator('[value="game-advance"]').click();
  await host.getByRole("heading", { name: /Game phase: Gallery/ }).waitFor();
  await host.getByRole("button", { name: "Return to lobby" }).click();
  for (let index = 0; index < 1; index++) {
    const page = host;
    stage = `signup${index}`;
    await page.goto(`${origin}/accounts/en`);
    await page.getByLabel("Email", { exact: true }).fill(emails[index]);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByText("If registration succeeded, you can verify your email.").waitFor();
    stage = `verifyMail${index}`;
    const code = await verificationCode(emails[index]);
    stage = `verifyCallback${index}`;
    let verificationStatusCode = 0;
    page.on("response", (response) => {
      if (new URL(response.url()).pathname === "/account/verify") verificationStatusCode = response.status();
    });
    // Supabase's configured redirect uses port 4173. Deliver the code to this isolated preview.
    await page.goto(`${origin}/accounts/callback?flow=verification&code=${encodeURIComponent(code)}`);
    await page.waitForFunction(() => {
      const text = document.querySelector('[role="status"]')?.textContent;
      return text && text !== "Please wait…";
    });
    const verificationStatus = await page.getByRole("status").innerText();
    if (verificationStatus !== "Email verified.") {
      stage = `verifyCallback${index}Http${verificationStatusCode}`;
      throw Error("verificationRejected");
    }
    stage = `login${index}`;
    await page.goto(`${origin}/accounts/en`);
    await page.getByLabel("Email", { exact: true }).fill(emails[index]);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText("Signed in", { exact: true }).waitFor();

  }
  stage = "linkPreview";
  await host.goto(`${origin}/accounts/en`);
  await host.getByRole("button", { name: "Preview eligible data" }).click();
  await host.getByText(/Rooms: [1-9]/).waitFor();
  await host.getByLabel("I want to link this data to my account").check();
  await host.getByRole("button", { name: "Confirm linking" }).click();
  await host.getByText("Guest history has been linked.").waitFor();
  stage = "history";
  await host.getByRole("button", { name: "Show history" }).click();
  await host.getByRole("button", { name: /Game session / }).first().click();
  const drawing = host.getByAltText("Saved drawing").first();
  await drawing.waitFor();
  await host.waitForFunction(() => {
    const image = document.querySelector('img[alt="Saved drawing"]');
    return image?.complete && image.naturalWidth > 0;
  });
  const imageResults = await host.evaluate(async () => {
    const url = document.querySelector('img[alt="Saved drawing"]')?.getAttribute("src");
    if (!url) return [];
    return Promise.all(Array.from({ length: 12 }, async () => {
      const response = await fetch(url, { cache: "no-store" });
      const bytes = new Uint8Array(await response.arrayBuffer());
      return response.status === 200 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
    }));
  });
  assert.equal(imageResults.length, 12);
  assert.ok(imageResults.every(Boolean), "concurrent private image reads");
  console.log("Guest history linked and private image verified in local Supabase and PostgreSQL.");
} catch (error) {
  const reason = error instanceof Error && /^[A-Za-z]+$/.test(error.message) ? error.message : "checkFailed";
  console.error(`Local account browser game failed at ${stage}: ${reason}.`);
  process.exitCode = 1;
} finally {
  try {
    try { await browser?.close(); }
    finally {
      try { if (preview) await new Promise((resolve) => preview.server.close(resolve)); }
      finally {
        if (child && child.exitCode === null) {
          const exited = once(child, "exit");
          child.kill();
          await exited;
        }
      }
    }
  } finally {
    try {
      try { await admin.query("DELETE FROM auth.users WHERE email = ANY($1::text[])", [emails]); }
      finally { if (created) await admin.query(`DROP DATABASE "${dbName}"`); }
    } finally { await admin.end(); }
  }
}
