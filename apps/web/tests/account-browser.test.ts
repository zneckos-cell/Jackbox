import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { randomUUID } from "node:crypto";
import { roomFixture } from "@jackbox/types/testing";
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

test("account and guest use separate browser sessions in the same room", async (t) => {
  const accountId = randomUUID();
  const subject = { kind: "account", accountId };
  const room = roomFixture();
  const second = room.players[1];
  assert.ok(second);
  room.players = room.players.slice(0, 1);
  const accountCookie = `jb-account=${"a".repeat(43)}`;
  const gameToken = `a.${"b".repeat(43)}`;
  const authorized: string[] = [];
  const api = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += String(chunk);
    const body = raw ? JSON.parse(raw) as { kind?: string; commandId?: string } : {};
    const json = (value: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value));
    if (req.url === "/account/sign-in") {
      res.setHeader("set-cookie", `${accountCookie}; Path=/account; HttpOnly; SameSite=Lax`);
      return json({ subject });
    }
    if (req.url === "/account/session") return json({ subject: req.headers.cookie?.includes(accountCookie) ? subject : null });
    if (req.url === "/account/guest-link/preview" || req.url === "/account/guest-link") {
      assert.equal(req.headers.authorization, "Bearer guest-token");
      return json(req.url.endsWith("/preview") ? { rooms: 1, drawings: 2, manifest: "c".repeat(64), currentRooms: [], sessions: [] } : { linked: true });
    }
    if (req.url === "/account/game-token") {
      if (!req.headers.cookie?.includes(accountCookie)) { res.writeHead(401).end(); return; }
      return json({ token: gameToken, accountId });
    }
    if (req.url === "/account/sign-out") {
      res.setHeader("set-cookie", "jb-account=; Path=/account; HttpOnly; Max-Age=0");
      return json({});
    }
    if (req.url === "/guest") return json({ token: "guest-token" });
    const token = req.headers.authorization ?? "";
    authorized.push(token);
    if (![ `Bearer ${gameToken}`, "Bearer guest-token" ].includes(token)) { res.writeHead(401).end(); return; }
    if (req.url?.startsWith("/rooms/")) return json(room);
    if (req.url === "/commands" && body.kind === "createRoom") return json({ room, playerId: room.hostPlayerId });
    if (req.url === "/commands" && body.kind === "join") {
      room.players.push(second);
      return json({ room, playerId: second.playerId });
    }
    res.writeHead(404).end();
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
  const account = await browser.newContext();
  const guest = await browser.newContext();
  const page = await account.newPage();
  const other = await guest.newPage();
  await page.goto(new URL("/accounts/en", url).href);
  await page.getByLabel("Email", { exact: true }).fill("test@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Signed in", { exact: true }).waitFor();
  await page.getByRole("link", { name: "Go to game rooms" }).click();
  await page.locator('[name="name"]').fill("Robin");
  await page.getByRole("button", { name: "Create room" }).click();
  await page.locator("#invite-link").waitFor();
  await other.goto(new URL(`/play/en?code=${room.code}`, url).href);
  await other.locator('[name="name"]').fill("Sam");
  await other.getByRole("button", { name: "Join", exact: true }).click();
  await other.locator("#invite-link").waitFor();
  await page.goto(new URL("/accounts/en", url).href);
  await page.getByRole("link", { name: "Go to game rooms" }).click();
  await page.locator("#invite-link").waitFor();
  assert.ok(authorized.includes(`Bearer ${gameToken}`));
  assert.ok(authorized.includes("Bearer guest-token"));
  assert.equal(await page.evaluate(() => document.cookie.includes("jb_local")), false);
  await page.goto(new URL("/accounts/en", url).href);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.getByText("Signed out", { exact: true }).waitFor();
  await page.getByRole("link", { name: "Go to game rooms" }).click();
  await page.locator('[name="name"]').waitFor();
  await other.reload();
  await other.locator("#invite-link").waitFor();
  await other.goto(new URL("/accounts/en", url).href);
  await other.getByLabel("Email", { exact: true }).fill("test@example.invalid");
  await other.getByLabel("Password", { exact: true }).fill("test-password");
  await other.getByRole("button", { name: "Sign in", exact: true }).click();
  await other.getByText("Signed in", { exact: true }).waitFor();
  await other.getByRole("button", { name: "Preview eligible data" }).click();
  await other.getByText("Rooms: 1 · Drawings: 2").waitFor();
  const consent = other.getByLabel("I want to link this data to my account");
  assert.equal(await other.getByRole("button", { name: "Confirm linking" }).isDisabled(), true);
  await consent.check();
  await other.getByRole("button", { name: "Confirm linking" }).click();
  await other.getByText("Guest history has been linked.").waitFor();
});
