import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { createLocalSupabaseAuth } from "@jackbox/authentication/supabase";
import { createAccountHttp } from "../src/account-http.ts";
import { createAccountService } from "../src/account-service.ts";
import { createAccountSessionVault } from "../src/account-session-vault.ts";

test("HTTP accounts use isolated SDK sessions and revoke them after recovery", async () => {
  const accountId = randomUUID();
  const user = { id: accountId, email: "test@example.invalid", is_anonymous: false,
    email_confirmed_at: "2026-01-01T00:00:00Z" };
  const session = { access_token: "test-access", refresh_token: "test-refresh", token_type: "bearer",
    expires_in: 3600, user };
  const transport: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    assert.equal(url.origin, "http://127.0.0.1:54321");
    if (url.pathname.endsWith("/token")) {
      if (init?.body && JSON.parse(String(init.body)).password === "wrong")
        return Response.json({ message: "Invalid credentials" }, { status: 400 });
      if (url.searchParams.get("grant_type") === "pkce")
        assert.ok(JSON.parse(String(init?.body)).code_verifier);
      return Response.json(session);
    }
    if (url.pathname.endsWith("/user")) return Response.json(user);
    if (url.pathname.endsWith("/signup")) return Response.json({ user });
    if (url.pathname.endsWith("/recover") || url.pathname.endsWith("/logout")) return Response.json({});
    return Response.json({}, { status: 404 });
  };
  const service = createAccountService(createAccountSessionVault(), (storage, onPasswordReset) =>
    createLocalSupabaseAuth({ url: "http://127.0.0.1:54321", callbackUrl: "http://127.0.0.1:4173/accounts/callback",
      publishableKey: "test-key", storage, fetch: transport, onPasswordReset, setRemember() {},
      startGuest: async () => { throw Error("separate"); },
    }), {
    async read(id) { return { accountId: id, locale: "sv", sound: true, drawingMode: "simple" }; },
    async write(id, changes) { return { accountId: id, ...changes }; },
  });
  const origin = "http://127.0.0.1:4173";
  const handle = createAccountHttp(service, origin);
  const server = createServer((req, res) => { void handle(req, res).then((ok) => { if (!ok) res.writeHead(404).end(); }); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}/account`;
  const post = (path: string, value: unknown, cookie?: string) => fetch(`${base}/${path}`, {
    method: "POST", headers: { origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(value),
  });
  const cookie = (response: Response) => response.headers.getSetCookie()[0]?.split(";")[0] ?? "";
  try {
    const login = await post("sign-in", { email: user.email, password: "test-password", remember: true });
    assert.equal(login.status, 200);
    const sessionCookie = cookie(login);
    const reset = await post("reset", { email: user.email });
    assert.equal(reset.status, 200);
    assert.equal((await post("complete-reset", { code: "test-code", password: "new-password" }, cookie(reset))).status, 200);
    const resumed = await fetch(`${base}/session`, { headers: { cookie: sessionCookie } });
    assert.deepEqual(await resumed.json(), { subject: null });
    const first = cookie(await post("sign-in", { email: user.email, password: "old", remember: false }));
    const second = cookie(await post("sign-in", { email: user.email, password: "old", remember: true }));
    assert.equal((await post("email-change", { email: "new@example.invalid", currentPassword: "wrong" }, first)).status, 401);
    assert.equal((await post("email-change", { email: "new@example.invalid", currentPassword: "old" }, first)).status, 200);
    assert.equal((await post("complete-email-change", { code: "code" }, second)).status, 401);
    assert.equal((await post("complete-email-change", { code: "code" }, first)).status, 200);
    assert.equal((await post("complete-email-change", { code: "code" }, first)).status, 401);
    assert.equal((await post("change-password", { currentPassword: "wrong", newPassword: "new" }, first)).status, 401);
    const changed = await post("change-password", { currentPassword: "old", newPassword: "new" }, first);
    assert.equal(changed.status, 200);
    assert.match(changed.headers.get("set-cookie") ?? "", /Max-Age=0/);
    const revoked = await fetch(`${base}/session`, { headers: { cookie: second } });
    assert.deepEqual(await revoked.json(), { subject: null });
  } finally { server.close(); }
});
