import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createPrivateProfiles } from "@jackbox/profiles";
import { AccountId } from "@jackbox/types";
import type { Pool } from "pg";
import { createPostgresProfileStore } from "../src/profile-store.ts";

test("private profile writes are atomic and scoped to verified accounts", async () => {
  const db = new PGlite();
  const alice = AccountId.parse("00000000-0000-4000-8000-000000000001");
  const bob = AccountId.parse("00000000-0000-4000-8000-000000000002");
  const query = (sql: string, args?: unknown[]) => db.query(sql, args);
  const client = { query, release() {} };
  const pool = { query, connect: async () => client } as unknown as Pool;
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
      insert into auth.users values ('${alice}'),('${bob}');`);
    const root = existsSync(resolve("supabase/migrations")) ? resolve(".") : resolve("../..");
    await db.exec(await readFile(resolve(root, "supabase/migrations/20261214000100_private_profiles.sql"), "utf8"));
    const store = createPostgresProfileStore(pool);
    let subject = alice;
    const profiles = createPrivateProfiles(async () => ({ kind: "account", accountId: subject }), store);
    const defaults = await profiles.getMine();
    assert.equal(defaults.profile, undefined);
    const changes = { profile: { nickname: "Alice" }, locale: "en" as const, sound: false, drawingMode: "advanced" as const };
    assert.equal((await profiles.updateMine(changes)).profile?.nickname, "Alice");
    subject = bob;
    assert.equal((await profiles.getMine()).profile, undefined);
    await profiles.updateMine({ ...changes, profile: { nickname: "Bob" } });
    subject = alice;
    await assert.rejects(profiles.updateMine({ ...changes, profile: { nickname: "Alice", avatarRef: bob as never } }), /unsupportedProfileAvatar/);
    await db.exec(`create function fail_preferences() returns trigger language plpgsql as $$
      begin raise exception 'test failure'; end; $$;
      create trigger fail_preferences before update on user_preferences for each row execute function fail_preferences();`);
    await assert.rejects(profiles.updateMine({ ...changes, profile: { nickname: "Changed" } }));
    assert.equal((await profiles.getMine()).profile?.nickname, "Alice");
    subject = bob;
    assert.equal((await profiles.getMine()).profile?.nickname, "Bob");
  } finally { await db.close(); }
});
