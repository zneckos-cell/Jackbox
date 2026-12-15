import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { AccountId } from "@jackbox/types";
import { createLocalSupabaseAuth } from "@jackbox/authentication/supabase";
import { createAccountSessionVault } from "../src/account-session-vault.ts";

test("isolated flows rotate on login and expire without extending their lifetime", () => {
  let time = 0;
  const vault = createAccountSessionVault({ now: () => time, capacity: 3 });
  const account = AccountId.parse(randomUUID());
  const flow = vault.createFlow("login");
  const other = vault.createFlow("login");
  const sdk = vault.flowStorage(flow, "login");
  sdk.setItem("jackbox-local-auth-code-verifier", "verifier");
  sdk.setItem("jackbox-local-auth", "opaque-sdk-session");
  assert.equal(vault.flowStorage(other, "login").getItem("jackbox-local-auth"), null);
  assert.throws(() => sdk.setItem("password", "secret"), /invalidStorageKey/);
  assert.throws(() => sdk.setItem("jackbox-local-auth", "x".repeat(65537)), /invalidStorageValue/);
  const session = vault.completeLogin(flow, account, false);
  assert.notEqual(session, flow);
  assert.throws(() => sdk.getItem("jackbox-local-auth"), /sessionUnavailable/);
  assert.equal(vault.storage(session).getItem("jackbox-local-auth"), "opaque-sdk-session");
  assert.throws(() => vault.completeLogin(session, account, false), /invalidLoginFlow/);
  time = 15 * 60_000;
  assert.throws(() => vault.flowStorage(other, "login"), /sessionUnavailable/);
  time = 12 * 60 * 60_000;
  assert.throws(() => vault.storage(session), /sessionUnavailable/);
});

test("local and global revocation use only the authenticated reference", () => {
  let time = 1;
  const vault = createAccountSessionVault({ now: () => time, capacity: 4 });
  const alice = AccountId.parse(randomUUID());
  const bob = AccountId.parse(randomUUID());
  const login = (id: typeof alice, remember = false) => vault.completeLogin(vault.createFlow("login"), id, remember);
  const a = login(alice, true);
  const a2 = login(alice);
  const b = login(bob, true);
  const flow = vault.createFlow("login");
  assert.throws(() => vault.createFlow("login"), /vaultFull/);
  assert.throws(() => vault.revoke(flow, "all"), /invalidRevocation/);
  vault.revoke(a2, "local");
  assert.throws(() => vault.storage(a2), /sessionUnavailable/);
  const a3 = login(alice);
  vault.revoke(a, "all");
  assert.throws(() => vault.storage(a), /sessionUnavailable/);
  assert.throws(() => vault.storage(a3), /sessionUnavailable/);
  assert.equal(vault.storage(b).getItem("jackbox-local-auth"), null);
  time += 30 * 24 * 60 * 60_000;
  assert.throws(() => vault.storage(b), /sessionUnavailable/);
});

test("verification and reset flows cannot be used for login or each other", () => {
  const vault = createAccountSessionVault();
  const id = AccountId.parse(randomUUID());
  for (const purpose of ["verification", "reset"] as const) {
    const ref = vault.createFlow(purpose);
    assert.throws(() => vault.storage(ref), /authenticatedSessionRequired/);
    assert.throws(() => vault.flowStorage(ref, "login"), /invalidFlowPurpose/);
    assert.throws(() => vault.completeLogin(ref, id, true), /invalidLoginFlow/);
    const sdk = vault.flowStorage(ref, purpose);
    vault.consumeFlow(ref, purpose);
    assert.throws(() => sdk.getItem("jackbox-local-auth"), /sessionUnavailable/);
  }
});

test("Supabase PKCE verifier slots stay inside the matching vault flow", async () => {
  const vault = createAccountSessionVault();
  const ref = vault.createFlow("verification");
  const other = vault.createFlow("reset");
  const storage = vault.flowStorage(ref, "verification");
  const keys: string[] = [];
  const id = randomUUID();
  const user = { id, email: "test@example.invalid", is_anonymous: false, email_confirmed_at: "2026-01-01T00:00:00Z" };
  const session = { access_token: "test-access", refresh_token: "test-refresh", token_type: "bearer", expires_in: 3600, user };
  let verifier: string | undefined;
  const auth = createLocalSupabaseAuth({
    url: "http://127.0.0.1:54321", callbackUrl: "http://localhost:3000/auth/callback", publishableKey: "local-test-key",
    storage: {
      getItem: (key) => storage.getItem(key),
      async setItem(key, value) { keys.push(key); await storage.setItem(key, value); },
      removeItem: (key) => storage.removeItem(key),
    },
    setRemember() {},
    startGuest: async () => ({ kind: "guest", guestId: randomUUID() as never }),
    fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      assert.equal(url.origin, "http://127.0.0.1:54321");
      if (url.pathname.endsWith("/signup")) return Response.json({ user });
      if (url.pathname.endsWith("/token")) {
        verifier = JSON.parse(String(init?.body)).code_verifier;
        return Response.json(session);
      }
      if (url.pathname.endsWith("/user")) return Response.json(user);
      if (url.pathname.endsWith("/logout")) return Response.json({});
      return Response.json({}, { status: 404 });
    },
  });
  await auth.signUp("test@example.invalid", "unused-password");
  assert.ok(keys.some((key) => /^jackbox-local-auth-flow-[a-zA-Z0-9_-]{8,64}-code-verifier$/.test(key)));
  assert.ok(keys.includes("jackbox-local-auth-flows-code-verifier"));
  assert.equal(await vault.flowStorage(other, "reset").getItem("jackbox-local-auth-code-verifier"), null);
  assert.throws(() => storage.setItem("jackbox-local-auth-flow-invalid.-code-verifier", "x"), /invalidStorageKey/);
  assert.throws(() => storage.setItem("jackbox-local-auth-code-verifier", "x".repeat(1025)), /invalidStorageValue/);
  await auth.completeVerification("test-code");
  assert.ok(verifier && verifier.length > 10);
  vault.consumeFlow(ref, "verification");
  assert.throws(() => storage.getItem("jackbox-local-auth"), /sessionUnavailable/);
});
