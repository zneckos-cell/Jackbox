import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import type { ProfileStore } from "@jackbox/profiles";
import { AccountId, type AuthGateway } from "@jackbox/types";
import type { AuthStorage } from "@jackbox/authentication/supabase";
import { createAccountService } from "../src/account-service.ts";
import { createAccountSessionVault } from "../src/account-session-vault.ts";

test("account service isolates providers, consumes flows and revokes sessions", async () => {
  const vault = createAccountSessionVault();
  const alice = AccountId.parse(randomUUID());
  const bob = AccountId.parse(randomUUID());
  let providers = 0;
  let failSignOut = false;
  let failCompletion = false;
  let resumeGate: Promise<void> | undefined;
  const provider = (storage: AuthStorage, reset: (id: typeof alice) => void): AuthGateway => {
    providers++;
    return {
      async startGuest() { throw Error("unused"); },
      async signIn(email) {
        const accountId = email === "alice" ? alice : bob;
        await storage.setItem("jackbox-local-auth", accountId);
        return { kind: "account", accountId };
      },
      async resumeSession() {
        await resumeGate;
        const id = await storage.getItem("jackbox-local-auth");
        return id ? { kind: "account", accountId: AccountId.parse(id) } : null;
      },
      async signOut() { if (failSignOut) throw Error("providerFailure"); },
      async signUp() { await storage.setItem("jackbox-local-auth-code-verifier", "test"); },
      async resetPassword() { await storage.setItem("jackbox-local-auth-code-verifier", "test"); },
      async completeVerification() { if (failCompletion) throw Error("completionFailed"); },
      async completePasswordReset() { reset(alice); },
      async upgradeGuest() { throw Error("unused"); },
    };
  };
  const store: ProfileStore = {
    async read(accountId) { return { accountId, locale: "sv", sound: true, drawingMode: "simple" }; },
    async write(accountId, changes) { return { ...changes, accountId }; },
  };
  const service = createAccountService(vault, provider, store);
  const a = await service.signIn("alice", "unused", false);
  const a2 = await service.signIn("alice", "unused", true);
  const b = await service.signIn("bob", "unused", false);
  assert.equal((await service.resume(a)).accountId, alice);
  assert.equal((await service.profiles(b).getMine()).accountId, bob);
  const verification = await service.startVerification("unused", "unused");
  const count = providers;
  await assert.rejects(service.completePasswordReset(verification, "code", "unused"), /invalidFlowPurpose/);
  failCompletion = true;
  await assert.rejects(service.completeVerification(verification, "code"), /completionFailed/);
  assert.equal(providers, count);
  await assert.rejects(service.completeVerification(verification, "code"), /sessionUnavailable/);
  const reset = await service.startReset("unused");
  await service.completePasswordReset(reset, "code", "unused");
  await assert.rejects(service.resume(a), /sessionUnavailable/);
  await assert.rejects(service.resume(a2), /sessionUnavailable/);
  failSignOut = true;
  await assert.rejects(service.signOut(b, "local"), /providerFailure/);
  await assert.rejects(service.resume(b), /sessionUnavailable/);
  const c = await service.signIn("bob", "unused", false);
  const c2 = await service.signIn("bob", "unused", true);
  await assert.rejects(service.signOut(c, "all"), /providerFailure/);
  await assert.rejects(service.resume(c), /sessionUnavailable/);
  await assert.rejects(service.resume(c2), /sessionUnavailable/);
});

test("in-flight resume cannot survive revocation or run concurrently", async () => {
  const vault = createAccountSessionVault();
  const accountId = AccountId.parse(randomUUID());
  let verifiedId = accountId;
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const service = createAccountService(vault, (storage) => ({
    async startGuest() { throw Error("unused"); },
    async signIn() { await storage.setItem("jackbox-local-auth", accountId); return { kind: "account", accountId }; },
    async resumeSession() { await gate; return { kind: "account", accountId: verifiedId }; },
    async signOut() {}, async signUp() {}, async resetPassword() {}, async completeVerification() {},
    async completePasswordReset() {}, async upgradeGuest() {},
  }), {
    async read() { throw Error("unused"); }, async write() { throw Error("unused"); },
  });
  const ref = await service.signIn("unused", "unused", false);
  const pending = service.resume(ref);
  await assert.rejects(service.resume(ref), /sessionBusy/);
  vault.revokeAccount(accountId);
  release();
  await assert.rejects(pending, /sessionUnavailable/);
  const another = await service.signIn("unused", "unused", false);
  verifiedId = AccountId.parse(randomUUID());
  await assert.rejects(service.resume(another), /sessionUnavailable/);
  assert.throws(() => vault.owner(another), /sessionUnavailable/);
});
