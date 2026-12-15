import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { AccountId } from "@jackbox/types";
import { createAccountHttp } from "../src/account-http.ts";
import { createAccountService } from "../src/account-service.ts";
import { createAccountSessionVault } from "../src/account-session-vault.ts";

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
