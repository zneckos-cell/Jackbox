import assert from "node:assert/strict";
import { test } from "node:test";
import { createLocalAccounts } from "../src/local-accounts.ts";
import { GameIdentity, GuestIdentity } from "../src/identity.ts";

test("local accounts require explicit complete loopback configuration", async () => {
  const identity = new GameIdentity(new GuestIdentity("x".repeat(32)), () => false);
  const env = {
    JACKBOX_ACCOUNT_ORIGIN: "http://127.0.0.1:4173",
    JACKBOX_ACCOUNT_DATABASE_URL: "postgresql://test:test@127.0.0.1:54322/postgres",
    JACKBOX_SUPABASE_URL: "http://127.0.0.1:54321",
    JACKBOX_SUPABASE_PUBLISHABLE_KEY: "test-key",
  };
  assert.equal(createLocalAccounts({}, identity), null);
  assert.throws(() => createLocalAccounts({ JACKBOX_ACCOUNT_ORIGIN: env.JACKBOX_ACCOUNT_ORIGIN }, identity));
  assert.throws(() => createLocalAccounts({ ...env, JACKBOX_SUPABASE_URL: "https://example.com" }, identity));
  assert.throws(() => createLocalAccounts({ ...env, JACKBOX_ACCOUNT_DATABASE_URL: "postgresql://localhost/db?host=example.com" }, identity));
  assert.throws(() => createLocalAccounts({ ...env, JACKBOX_ACCOUNT_ORIGIN: "https://example.com" }, identity));
  const accounts = createLocalAccounts(env, identity);
  assert.ok(accounts);
  assert.equal(typeof accounts.handle, "function");
  await accounts.close();
});
