import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { startPreview } from "../src/preview.ts";

test("local account pages complete sign-in, profile and email callbacks through the proxy", async (t) => {
  const accountId = "00000000-0000-4000-8000-000000000001";
  const subject = { kind: "account", accountId };
  const profile = { accountId, locale: "sv", sound: true, drawingMode: "simple" };
  const calls: { path: string | undefined; body: unknown }[] = [];
  const api = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += String(chunk);
    calls.push({ path: req.url, body: raw ? JSON.parse(raw) : null });
    const json = (value: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value));
    if (req.url === "/account/sign-in") {
      res.setHeader("set-cookie", `jb-account=${"a".repeat(43)}; Path=/account; HttpOnly; SameSite=Lax`);
      return json({ subject });
    }
    if (req.url === "/account/session") return json({ subject: req.headers.cookie ? subject : null });
    if (req.url === "/account/profile") return json({ profile });
    return json({});
  }).listen(0, "127.0.0.1");
  await once(api, "listening");
  const address = api.address();
  assert.ok(address && typeof address !== "string");
  const reserve = createServer().listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const port = reserve.address();
  assert.ok(port && typeof port !== "string");
  await new Promise<void>((resolve) => reserve.close(() => resolve()));
  const previous = { origin: process.env.JACKBOX_ACCOUNT_ORIGIN, api: process.env.JACKBOX_API_URL };
  process.env.JACKBOX_ACCOUNT_ORIGIN = `http://127.0.0.1:${port.port}`;
  process.env.JACKBOX_API_URL = `http://127.0.0.1:${address.port}`;
  t.after(() => {
    if (previous.origin === undefined) delete process.env.JACKBOX_ACCOUNT_ORIGIN;
    else process.env.JACKBOX_ACCOUNT_ORIGIN = previous.origin;
    if (previous.api === undefined) delete process.env.JACKBOX_API_URL;
    else process.env.JACKBOX_API_URL = previous.api;
    api.close();
  });
  const { server, url } = await startPreview(port.port);
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/accounts/en", url).href);
  await page.getByLabel("Email", { exact: true }).fill("test@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Signed in", { exact: true }).waitFor();
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await page.getByRole("button", { name: "Save settings", exact: true }).waitFor();
  await page.getByLabel("Nickname (optional)").fill("Test player");
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  await page.getByText("Settings saved.", { exact: true }).waitFor();
  assert.ok(calls.some((call) => call.path === "/account/profile" &&
    (call.body as { changes?: { profile?: { nickname?: string } } } | null)?.changes?.profile?.nickname === "Test player"));
  await page.goto(new URL("/accounts/en/security", url).href);
  await page.getByLabel("New email address").fill("new@example.invalid");
  await page.getByLabel("Current password").last().fill("old-test-password");
  await page.getByRole("button", { name: "Request email change" }).click();
  await page.getByText("Check your email to confirm the address change.").waitFor();
  await page.goto(new URL("/accounts/callback?flow=email-change&code=email-code", url).href);
  const emailLocale = await page.locator("html").getAttribute("lang");
  await page.getByText(emailLocale === "sv" ? "E-postbytet har bekräftats." : "Email change confirmed.").waitFor();
  await page.goto(new URL("/accounts/en/security", url).href);
  await page.getByLabel("Current password").first().fill("old-test-password");
  await page.getByLabel("New password").fill("new-test-password");
  await page.getByRole("button", { name: "Change password" }).click();
  await page.getByText("Password changed. Sign in again on your devices.").waitFor();
  assert.ok(calls.some((call) => call.path === "/account/change-password" &&
    (call.body as { currentPassword?: string } | null)?.currentPassword === "old-test-password"));
  await page.goto(new URL("/accounts/callback?flow=verification&code=verify-code", url).href);
  const callbackLocale = await page.locator("html").getAttribute("lang");
  await page.getByText(callbackLocale === "sv" ? "E-postadressen har verifierats." : "Email verified.").waitFor();
  assert.equal(new URL(page.url()).search, "");
  await page.goto(new URL("/accounts/callback?flow=reset&code=test-code", url).href);
  assert.equal(new URL(page.url()).search, "");
  const isSwedish = await page.locator("html").getAttribute("lang") === "sv";
  await page.getByLabel(isSwedish ? "Nytt lösenord" : "New password").fill("new-test-password");
  await page.getByRole("button", { name: isSwedish ? "Spara lösenord" : "Save password" }).click();
  await page.getByText(isSwedish ? "Lösenordet har uppdaterats." : "Password updated.").waitFor();
  assert.ok(calls.some((call) => call.path === "/account/complete-reset" &&
    (call.body as { code?: string }).code === "test-code"));
});
