import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { AccountId } from "@jackbox/types";
import { createAccountHttp } from "../src/account-http.ts";
import { createAccountService } from "../src/account-service.ts";
import { createAccountSessionVault } from "../src/account-session-vault.ts";
import { GameIdentity, GuestIdentity } from "../src/identity.ts";

test("account HTTP isolates cookies, checks origin and consumes flows", async () => {
  const accountId = AccountId.parse(randomUUID());
  let completions = 0;
  const service = createAccountService(createAccountSessionVault(), (storage) => ({
    async startGuest() { throw Error("unused"); },
    async signIn(_email, password) {
      if (password === "bad") throw Error("secret provider error");
      await storage.setItem("jackbox-local-auth", accountId);
      return { kind: "account", accountId };
    },
    async resumeSession() {
      return await storage.getItem("jackbox-local-auth") ? { kind: "account", accountId } : null;
    },
    async signOut() { throw Error("secret signout error"); },
    async signUp() { await storage.setItem("jackbox-local-auth-code-verifier", "secret verifier"); },
    async resetPassword() { await storage.setItem("jackbox-local-auth-code-verifier", "secret verifier"); },
    async completeVerification(code) { completions++; if (code === "bad") throw Error("secret verify error"); },
    async completePasswordReset() { completions++; },
    async upgradeGuest() { throw Error("unused"); },
  }), {
    async read(id) { return { accountId: id, locale: "sv", sound: true, drawingMode: "simple" }; },
    async write(id, changes) { return { ...changes, accountId: id }; },
  });
  const origin = "http://127.0.0.1:4173";
  const handler = createAccountHttp(service, origin);
  const server = createServer((req, res) => { void handler(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); }); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/account`;
  const post = (path: string, value: unknown, cookie?: string, from = origin) => fetch(`${url}/${path}`, {
    method: "POST", headers: { origin: from, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(value),
  });
  const cookie = (response: Response) => response.headers.getSetCookie()[0]?.split(";")[0] ?? "";
  try {
    assert.equal((await post("sign-in", { email: "a@example.com", password: "pass", remember: false }, undefined, "http://evil.test")).status, 403);
    const login = await post("sign-in", { email: "a@example.com", password: "pass", remember: true });
    assert.equal(login.status, 200);
    assert.deepEqual(await login.json(), { subject: { kind: "account", accountId } });
    const header = login.headers.get("set-cookie") ?? "";
    assert.match(header, /HttpOnly; SameSite=Lax; Max-Age=2592000/);
    const session = cookie(login);
    const sessionGet = await fetch(`${url}/session`, { headers: { cookie: session } });
    assert.equal((await sessionGet.json() as { subject: unknown }).subject !== null, true);
    const profile = await fetch(`${url}/profile`, { headers: { cookie: session } });
    assert.equal(profile.status, 200);
    const update = await post("profile", { changes: { locale: "en", sound: false, drawingMode: "advanced" } }, session);
    assert.equal(update.status, 200);
    assert.equal((await post("profile", { changes: { accountId } }, session)).status, 400);
    const verification = await post("sign-up", { email: "a@example.com", password: "pass" });
    const reset = await post("reset", { email: "a@example.com" });
    const verifyCookie = cookie(verification);
    const resetCookie = cookie(reset);
    assert.equal((await post("verify", { code: "ok" }, resetCookie)).status, 401);
    assert.equal((await post("verify", { code: "bad" }, verifyCookie)).status, 401);
    assert.equal((await post("verify", { code: "ok" }, verifyCookie)).status, 401);
    assert.equal((await post("complete-reset", { code: "ok", password: "new" }, resetCookie)).status, 200);
    assert.equal((await post("complete-reset", { code: "ok", password: "new" }, resetCookie)).status, 401);
    assert.equal(completions, 2);
    const bad = await post("sign-in", { email: "a@example.com", password: "bad", remember: false });
    assert.equal(bad.status, 401);
    assert.doesNotMatch(await bad.text(), /secret|password|provider/i);
    const out = await post("sign-out", { scope: "local" }, session);
    assert.equal(out.status, 401);
    assert.match(out.headers.get("set-cookie") ?? "", /Max-Age=0/);
    assert.equal((await fetch(`${url}/profile`, { headers: { cookie: session } })).status, 401);
    assert.equal(login.headers.get("cache-control"), "no-store");
    for (let i = 0; i < 10; i++) await post("sign-in", { email: "a@example.com", password: "bad", remember: false });
    assert.equal((await post("sign-in", { email: "a@example.com", password: "bad", remember: false })).status, 429);
  } finally { server.close(); }
});

test("account origin must be explicit loopback and HTTPS cookies are secure", async () => {
  const service = {} as Parameters<typeof createAccountHttp>[0];
  assert.throws(() => createAccountHttp(service, "https://example.com"));
  assert.throws(() => createAccountHttp(service, "http://localhost:4173/path"));
  assert.equal(typeof createAccountHttp(service, "https://localhost:4173"), "function");
});

test("successful sign-in revokes only the previous browser session", async () => {
  const first = AccountId.parse(randomUUID());
  const second = AccountId.parse(randomUUID());
  const service = createAccountService(createAccountSessionVault(), (storage) => ({
    async startGuest() { throw Error("unused"); },
    async signIn(email, password) {
      if (password !== "pass") throw Error("invalid");
      const accountId = email === "first@example.com" ? first : second;
      await storage.setItem("jackbox-local-auth", accountId);
      return { kind: "account", accountId };
    },
    async resumeSession() {
      const id = await storage.getItem("jackbox-local-auth");
      return id ? { kind: "account", accountId: AccountId.parse(id) } : null;
    },
    async signOut() {},
    async signUp() {},
    async resetPassword() {},
    async completeVerification() {},
    async completePasswordReset() {},
    async upgradeGuest() { throw Error("unused"); },
  }), {
    async read(id) { return { accountId: id, locale: "sv", sound: true, drawingMode: "simple" }; },
    async write(id, changes) { return { ...changes, accountId: id }; },
  });
  const identity = new GameIdentity(new GuestIdentity("x".repeat(32)), service.ownsSession);
  const origin = "http://127.0.0.1:4173";
  const handler = createAccountHttp(service, origin, { issueGameToken: (ref, id) => identity.issueAccount(ref, id) });
  const server = createServer((req, res) => { void handler(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); }); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/account`;
  const post = (path: string, value: unknown, cookie?: string) => fetch(`${url}/${path}`, {
    method: "POST", headers: { origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(value),
  });
  const cookie = (response: Response) => response.headers.getSetCookie()[0]?.split(";")[0] ?? "";
  try {
    const login = await post("sign-in", { email: "first@example.com", password: "pass", remember: false });
    assert.equal(login.status, 200);
    const old = cookie(login);
    const tokenResponse = await post("game-token", {}, old);
    const { token } = await tokenResponse.json() as { token: string };
    assert.equal(identity.verify(token), `account:${first}`);
    assert.equal((await post("sign-in", { email: "second@example.com", password: "bad", remember: false }, old)).status, 401);
    assert.equal(identity.verify(token), `account:${first}`);
    assert.equal((await fetch(`${url}/profile`, { headers: { cookie: old } })).status, 200);
    const switched = await post("sign-in", { email: "second@example.com", password: "pass", remember: false }, old);
    assert.equal(switched.status, 200);
    assert.equal(identity.verify(token), null);
    assert.equal((await fetch(`${url}/profile`, { headers: { cookie: old } })).status, 401);
    assert.equal((await fetch(`${url}/profile`, { headers: { cookie: cookie(switched) } })).status, 200);
    const next = await post("game-token", {}, cookie(switched));
    assert.equal((await next.json() as { accountId: string }).accountId, second);
  } finally { server.close(); }
});

test("concurrent session requests do not clear a valid account cookie", async () => {
  const accountId = AccountId.parse(randomUUID());
  let hold = false;
  let enter = () => {};
  let release = () => {};
  let entered = new Promise<void>((resolve) => { enter = resolve; });
  let gate = new Promise<void>((resolve) => { release = resolve; });
  const service = createAccountService(createAccountSessionVault(), (storage) => ({
    async startGuest() { throw Error("unused"); },
    async signIn() {
      await storage.setItem("jackbox-local-auth", accountId);
      return { kind: "account", accountId };
    },
    async resumeSession() {
      if (hold) { enter(); await gate; }
      return await storage.getItem("jackbox-local-auth") ? { kind: "account", accountId } : null;
    },
    async signOut() {},
    async signUp() {},
    async resetPassword() {},
    async completeVerification() {},
    async completePasswordReset() {},
    async upgradeGuest() { throw Error("unused"); },
  }), {
    async read(id) { return { accountId: id, locale: "sv", sound: true, drawingMode: "simple" }; },
    async write(id, changes) { return { ...changes, accountId: id }; },
  });
  const origin = "http://127.0.0.1:4173";
  const handler = createAccountHttp(service, origin);
  const server = createServer((req, res) => { void handler(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); }); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/account`;
  try {
    const login = await fetch(`${url}/sign-in`, { method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ email: "a@example.com", password: "pass", remember: false }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.getSetCookie()[0]?.split(";")[0] ?? "";
    hold = true;
    const first = fetch(`${url}/session`, { headers: { cookie } });
    await entered;
    const concurrent = await fetch(`${url}/session`, { headers: { cookie } });
    assert.equal(concurrent.status, 503);
    assert.equal(concurrent.headers.get("set-cookie"), null);
    release();
    assert.deepEqual(await (await first).json(), { subject: { kind: "account", accountId } });
    assert.deepEqual(await (await fetch(`${url}/session`, { headers: { cookie } })).json(),
      { subject: { kind: "account", accountId } });
    hold = false;
    const otherLogin = await fetch(`${url}/sign-in`, { method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ email: "a@example.com", password: "pass", remember: false }) });
    assert.equal(otherLogin.status, 200);
    const otherCookie = otherLogin.headers.getSetCookie()[0]?.split(";")[0] ?? "";
    entered = new Promise<void>((resolve) => { enter = resolve; });
    gate = new Promise<void>((resolve) => { release = resolve; });
    hold = true;
    const pending = fetch(`${url}/session`, { headers: { cookie } });
    await entered;
    const signOut = await fetch(`${url}/sign-out`, { method: "POST",
      headers: { origin, cookie, "content-type": "application/json" }, body: JSON.stringify({ scope: "all" }) });
    assert.equal(signOut.status, 503);
    assert.match(signOut.headers.get("set-cookie") ?? "", /Max-Age=0/);
    hold = false;
    release();
    assert.deepEqual(await (await pending).json(), { subject: null });
    assert.equal((await fetch(`${url}/profile`, { headers: { cookie } })).status, 401);
    assert.equal((await fetch(`${url}/profile`, { headers: { cookie: otherCookie } })).status, 401);
  } finally { release(); server.close(); }
});
