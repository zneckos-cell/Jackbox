import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = new URL("../migrations/20261214000100_private_profiles.sql", import.meta.url);
const alice = "00000000-0000-4000-8000-000000000001";
const bob = "00000000-0000-4000-8000-000000000002";
const guest = "00000000-0000-4000-8000-000000000003";

// Simulate Supabase roles and claim functions only in this ephemeral database.
const setup = `
  create role anon nologin nobypassrls;
  create role authenticated nologin nobypassrls;
  create schema auth;
  create table auth.users (id uuid primary key);
  insert into auth.users values ('${alice}'), ('${bob}'), ('${guest}');
  create function auth.jwt() returns jsonb language sql stable as $$
    select current_setting('request.jwt.claims', true)::jsonb
  $$;
  create function auth.uid() returns uuid language sql stable as $$
    select (auth.jwt() ->> 'sub')::uuid
  $$;
  grant usage on schema auth, public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`;

test("A04 / SEC01 / SEC04 private profile migration in isolated Postgres", async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });
  await db.exec(setup);
  await db.exec(await readFile(migration, "utf8"));

  async function identity(claims: Record<string, unknown>, role: "anon" | "authenticated" = "authenticated") {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(claims)]);
    await db.exec(`set role ${role}`);
  }
  const account = (sub: string) => identity({ sub, is_anonymous: false });
  const rows = async (sql: string) => (await db.query(sql)).rows;
  const denied = (sql: string) => assert.rejects(db.query(sql), { code: "42501" });
  const tables = ["profiles", "user_preferences"];
  const profile = "insert into profiles (nickname) values ('Sam')";
  const preferences = "insert into user_preferences (locale) values ('sv')";

  await t.test("permanent accounts create only their own rows with private defaults", async () => {
    for (const id of [alice, bob]) {
      await account(id);
      await assert.rejects(db.query(preferences), { code: "23503" });
      await db.query(profile);
      await db.query(preferences);
      assert.deepEqual(await rows("select account_id, nickname, visibility from profiles"), [
        { account_id: id, nickname: "Sam", visibility: "private" },
      ]);
      assert.deepEqual(await rows("select account_id,locale,sound,drawing_mode from user_preferences"), [
        { account_id: id, locale: "sv", sound: true, drawing_mode: "simple" },
      ]);
      for (const sql of [profile, preferences]) await assert.rejects(db.query(sql), { code: "23505" });
    }
  });

  await t.test("anon loses broad grants, including truncate and delete", async () => {
    await identity({}, "anon");
    for (const table of tables) {
      await denied(`select * from ${table}`);
      await denied(`delete from ${table}`);
    }
    await denied(profile);
    await denied(preferences);
    await denied("truncate user_preferences");
  });

  await t.test("anonymous or incomplete identities cannot read, change or create private rows", async () => {
    for (const claims of [
      { sub: guest, is_anonymous: true },
      { sub: alice, is_anonymous: true },
      { sub: alice },
      { sub: alice, is_anonymous: "false" },
      { is_anonymous: false },
      {},
    ]) {
      await identity(claims);
      for (const table of tables) assert.deepEqual(await rows(`select * from ${table}`), []);
      assert.deepEqual(await rows("update profiles set nickname='changed' returning account_id"), []);
      assert.deepEqual(await rows("update user_preferences set sound=false returning account_id"), []);
      await denied(profile);
      await denied(preferences);
    }
  });

  await t.test("host metadata has no effect, updates respect ownership and server timestamps", async () => {
    await identity({ sub: alice, is_anonymous: false, user_metadata: { isHost: true } });
    assert.deepEqual(
      await rows(`update profiles set nickname='other' where account_id='${bob}' returning account_id`),
      [],
    );
    const before = await rows("select updated_at::text from user_preferences");
    assert.deepEqual(await rows("update profiles set nickname='Alex' returning account_id"), [
      { account_id: alice },
    ]);
    assert.deepEqual(
      await rows(
        "update user_preferences set sound=false, locale='en', drawing_mode='advanced' returning account_id",
      ),
      [{ account_id: alice }],
    );
    assert.notDeepEqual(await rows("select updated_at::text from user_preferences"), before);
    await account(bob);
    assert.deepEqual(await rows("select nickname from profiles"), [{ nickname: "Sam" }]);
    assert.deepEqual(await rows("select sound from user_preferences"), [{ sound: true }]);
  });

  await t.test("foreign IDs, privileged fields and destructive operations are forbidden", async () => {
    await account(alice);
    for (const table of tables) {
      await denied(`update ${table} set account_id='${bob}'`);
      await denied(`insert into ${table}(account_id) values ('${bob}')`);
      await denied(`delete from ${table}`);
    }
    await denied("update profiles set visibility='private'");
    await denied("insert into profiles(created_at) values(now())");
    await denied("update profiles set created_at=now()");
    await denied("update user_preferences set updated_at=now()");
    await denied("insert into user_preferences(updated_at) values(now())");
    await denied("truncate user_preferences");
  });

  await t.test("nickname, locale, drawing mode and sound are bounded", async () => {
    await account(bob);
    for (const value of ["", " Sam", "Sam ", "<b>", "a\nb", "x".repeat(33)]) {
      await assert.rejects(db.query("update profiles set nickname=$1", [value]), { code: "23514" });
    }
    await db.query("update profiles set nickname=null");
    await assert.rejects(db.query("update user_preferences set locale='xx'"), { code: "23514" });
    await assert.rejects(db.query("update user_preferences set drawing_mode='other'"), { code: "23514" });
    await assert.rejects(db.query("update user_preferences set sound=null"), { code: "23502" });
  });

  await t.test("deleting an auth identity removes only its private rows", async () => {
    await db.exec("reset role");
    await db.query("delete from auth.users where id=$1", [alice]);
    for (const table of tables)
      assert.deepEqual(await rows(`select account_id from ${table}`), [{ account_id: bob }]);
  });
});
