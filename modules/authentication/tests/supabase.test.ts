import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createLocalSupabaseAuth } from "../src/supabase.ts";

function fixture(verified = true, anonymous = false) {
  const id = randomUUID();
  const storage = new Map<string, string>();
  const requests: string[] = [];
  const redirects: string[] = [];
  let rejectSignIn = false;
  const user = { id, email: "test@example.invalid", is_anonymous: anonymous,
    ...(verified ? { email_confirmed_at: "2026-01-01T00:00:00Z" } : {}) };
  const session = { access_token: "test-access", refresh_token: "test-refresh", token_type: "bearer", expires_in: 3600, user };
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    assert.equal(url.origin, "http://127.0.0.1:54321");
    requests.push(`${init?.method ?? "GET"} ${url.pathname}`);
    const redirect = url.searchParams.get("redirect_to");
    if (redirect) redirects.push(redirect);
    if (url.pathname.endsWith("/token")) return rejectSignIn
      ? Response.json({ message: "Invalid credentials" }, { status: 400 }) : Response.json(session);
    if (url.pathname.endsWith("/user")) return Response.json(user);
    if (url.pathname.endsWith("/signup")) return Response.json({ user });
    if (url.pathname.endsWith("/recover") || url.pathname.endsWith("/logout")) return Response.json({});
    return new Response("{}", { status: 404 });
  };
  const remembers: boolean[] = [];
  const options = { url: "http://127.0.0.1:54321", callbackUrl: "http://localhost:3000/auth/callback",
    publishableKey: "local-test-key", fetch: fetcher,
    storage: { getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); } },
    setRemember: (value: boolean) => { remembers.push(value); },
    startGuest: async () => ({ kind: "guest" as const, guestId: randomUUID() as never }) };
  return { gateway: createLocalSupabaseAuth(options), options, storage, requests, redirects, remembers, id,
    failSignIn() { rejectSignIn = true; } };
}

test("local Supabase verifies account with Auth and resumes from private storage", async () => {
  const { gateway, storage, requests, remembers, id } = fixture();
  assert.equal((await gateway.startGuest()).kind, "guest");
  assert.deepEqual(await gateway.signIn("test@example.invalid", "test-password", true), { kind: "account", accountId: id });
  assert.deepEqual(remembers, [true]);
  assert.ok(storage.size > 0);
  assert.deepEqual(await gateway.resumeSession(), { kind: "account", accountId: id });
  assert.ok(requests.some((r) => r.endsWith("/user")));
  await gateway.signOut("local");
  assert.equal(await gateway.resumeSession(), null);
  assert.deepEqual([...storage.keys()], []);
});

test("unconfirmed and anonymous users never become accounts", async () => {
  for (const [verified, anonymous] of [[false, false], [true, true]] as const) {
    const { gateway, storage } = fixture(verified, anonymous);
    await assert.rejects(gateway.signIn("test@example.invalid", "test-password", false), /signInFailed/);
    assert.equal(storage.size, 0);
  }
  const { options, id } = fixture();
  const missingFlag = createLocalSupabaseAuth({ ...options, fetch: async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname.endsWith("/user"))
      return Response.json({ id, email: "test@example.invalid", email_confirmed_at: "2026-01-01T00:00:00Z" });
    return options.fetch(input, init);
  } });
  await assert.rejects(missingFlag.signIn("test@example.invalid", "test-password", false), /signInFailed/);
});

test("failed sign in clears a previous session without changing its remember policy", async () => {
  const { gateway, storage, remembers, failSignIn } = fixture();
  await gateway.signIn("test@example.invalid", "test-password", true);
  failSignIn();
  await assert.rejects(gateway.signIn("test@example.invalid", "wrong-password", false), /signInFailed/);
  assert.equal(await gateway.resumeSession(), null);
  assert.equal(storage.size, 0);
  assert.deepEqual(remembers, [true]);
});

test("signup and recovery use PKCE without starting an account session", async () => {
  const { gateway, storage, requests, redirects } = fixture();
  await gateway.signUp("test@example.invalid", "test-password");
  assert.equal(await gateway.resumeSession(), null);
  await gateway.resetPassword("test@example.invalid");
  assert.ok(requests.some((r) => r.endsWith("/signup")));
  assert.ok(requests.some((r) => r.endsWith("/recover")));
  assert.deepEqual(redirects.map((url) => new URL(url).searchParams.get("flow")), ["verification", "reset"]);
  assert.ok(storage.has("jackbox-local-auth-code-verifier"));
  await assert.rejects(gateway.upgradeGuest("", ""), /guestLinkUnsupported/);
});

test("verification and password recovery exchange only their matching PKCE purpose", async () => {
  const verification = fixture();
  await verification.gateway.signUp("test@example.invalid", "test-password");
  await verification.gateway.completeVerification("verification-code");
  assert.equal(verification.storage.size, 0);
  assert.ok(verification.requests.some((r) => r.endsWith("/logout")));

  const recovery = fixture();
  await recovery.gateway.resetPassword("test@example.invalid");
  await recovery.gateway.completePasswordReset("recovery-code", "new-test-password");
  assert.equal(recovery.storage.size, 0);
  assert.ok(recovery.requests.includes("PUT /auth/v1/user"));
  assert.ok(recovery.requests.some((r) => r.endsWith("/logout")));

  const wrong = fixture();
  await wrong.gateway.signUp("test@example.invalid", "test-password");
  await assert.rejects(wrong.gateway.completePasswordReset("verification-code", "new-test-password"), /passwordResetFailed/);
  assert.ok(!wrong.requests.includes("PUT /auth/v1/user"));
  assert.equal(wrong.storage.size, 0);

  const reverse = fixture();
  await reverse.gateway.resetPassword("test@example.invalid");
  await assert.rejects(reverse.gateway.completeVerification("recovery-code"), /verificationFailed/);
  assert.equal(reverse.storage.size, 0);
});

test("password reset revokes application sessions even if provider logout fails", async () => {
  const { options, storage, id, requests } = fixture();
  const revoked: string[] = [];
  const gateway = createLocalSupabaseAuth({ ...options,
    onPasswordReset(accountId) {
      assert.ok(requests.includes("PUT /auth/v1/user"));
      revoked.push(accountId);
    },
    fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname.endsWith("/logout")) return Response.json({ message: "unavailable" }, { status: 500 });
      return options.fetch(input, init);
    },
  });
  await gateway.resetPassword("test@example.invalid");
  await assert.rejects(gateway.completePasswordReset("recovery-code", "new-test-password"), /passwordResetFailed/);
  assert.deepEqual(revoked, [id]);
  assert.deepEqual([...storage.keys()], []);
});

test("only loopback endpoints and callbacks are accepted", () => {
  const { options } = fixture();
  for (const url of ["https://example.com", "http://127.0.0.1.evil.invalid", "http://user@localhost:54321"])
    assert.throws(() => createLocalSupabaseAuth({ ...options, url }), /localUrlRequired/);
  assert.throws(() => createLocalSupabaseAuth({ ...options, callbackUrl: "https://example.com/callback" }), /localUrlRequired/);
});
