import assert from "node:assert/strict";
import { test } from "node:test";
import { createLocalAccounts } from "../src/local-accounts.ts";

test("local accounts require explicit complete loopback configuration", async () => {
  const env = {
    JACKBOX_ACCOUNT_ORIGIN: "http://127.0.0.1:4173",
    JACKBOX_ACCOUNT_DATABASE_URL: "postgresql://test:test@127.0.0.1:54322/postgres",
    JACKBOX_SUPABASE_URL: "http://127.0.0.1:54321",
    JACKBOX_SUPABASE_PUBLISHABLE_KEY: "test-key",
  };
  assert.equal(createLocalAccounts({}), null);
  assert.throws(() => createLocalAccounts({ JACKBOX_ACCOUNT_ORIGIN: env.JACKBOX_ACCOUNT_ORIGIN }));
  assert.throws(() => createLocalAccounts({ ...env, JACKBOX_SUPABASE_URL: "https://example.com" }));
  assert.throws(() => createLocalAccounts({ ...env, JACKBOX_ACCOUNT_DATABASE_URL: "postgresql://localhost/db?host=example.com" }));
  assert.throws(() => createLocalAccounts({ ...env, JACKBOX_ACCOUNT_ORIGIN: "https://example.com" }));
  const accounts = createLocalAccounts(env);
  assert.ok(accounts);
  assert.equal(typeof accounts.handle, "function");
  await accounts.close();
});
