import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { GameIdentity, GuestIdentity } from "../../src/identity.ts";
import { createGuestLinks } from "../../src/guest-links.ts";
import { authorizeGuestWrite, ServerDenied, SessionRepository } from "../../src/repository.ts";

const source = new URL(process.env.JACKBOX_REAL_DB_URL ?? "");
if (source.hostname !== "127.0.0.1" || !["postgres:", "postgresql:"].includes(source.protocol) ||
  source.search || source.hash) throw Error("localDatabaseRequired");
const admin = new Pool({ connectionString: source.href });
const name = `jackbox_lock_test_${randomBytes(12).toString("hex")}`;
const url = new URL(source.href);
url.pathname = `/${name}`;
const pool = new Pool({ connectionString: url.href, max: 4, connectionTimeoutMillis: 5000 });
let created = false;
let a;
let b;
async function begin(client) {
  await client.query("BEGIN");
  await client.query("SET LOCAL lock_timeout = '5s'");
}
async function waitForLock(pid) {
  for (let n = 0; n < 100; n++) {
    const row = (await pool.query("SELECT wait_event_type FROM pg_stat_activity WHERE pid=$1", [pid])).rows[0];
    if (row?.wait_event_type === "Lock") return;
    await delay(25);
  }
  throw Error("lockWaitMissing");
}
const exclusive = (client, guest) => client.query(
  "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`jb_guest_write:${guest}`]);
const insert = (client, guest) => client.query(
  "INSERT INTO jb_guest_links(guest_id,account_id,manifest,linked_at_ms) VALUES($1,$2,$3,$4)",
  [guest, randomUUID(), "a".repeat(64), Date.now()]);
try {
  await admin.query(`CREATE DATABASE "${name}"`);
  created = true;
  await new SessionRepository(pool).migrate();
  a = await pool.connect();
  b = await pool.connect();
  const pidA = (await a.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
  const pidB = (await b.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
  assert.notEqual(pidA, pidB);
  // An existing guest write holds the shared lock until its transaction commits.
  const first = randomUUID();
  await begin(a);
  await authorizeGuestWrite(a, first);
  await begin(b);
  const waitingLink = exclusive(b, first);
  await waitForLock(pidB);
  await a.query("COMMIT");
  await waitingLink;
  await insert(b, first);
  await b.query("COMMIT");
  await begin(a);
  await assert.rejects(authorizeGuestWrite(a, first), ServerDenied);
  await a.query("ROLLBACK");
  // A write arriving during a link must wait, then observe the committed revocation.
  const second = randomUUID();
  await begin(b);
  await exclusive(b, second);
  await insert(b, second);
  await begin(a);
  const waitingWrite = authorizeGuestWrite(a, second).then(() => null, (error) => error);
  await waitForLock(pidA);
  await b.query("COMMIT");
  assert.ok((await waitingWrite) instanceof ServerDenied);
  await a.query("ROLLBACK");
  // A rolled-back link must not revoke the guest or leave the lock held.
  const third = randomUUID();
  await begin(b);
  await exclusive(b, third);
  await insert(b, third);
  await begin(a);
  const afterRollback = authorizeGuestWrite(a, third);
  await waitForLock(pidA);
  await b.query("ROLLBACK");
  await afterRollback;
  await a.query("COMMIT");
  const signer = new GuestIdentity("test-only-secret-".repeat(4));
  const identity = new GameIdentity(signer, () => false);
  const links = createGuestLinks(pool, identity);
  const token = signer.issue();
  const guest = identity.verify(token);
  assert.ok(guest);
  let allowed = false;
  const req = { headers: { authorization: `Bearer ${token}` }, method: "GET", url: "/rooms/test" };
  const res = { writeHead(status) { assert.equal(status, 401); return this; }, end() {} };
  await links.guard(req, res, async () => { allowed = true; });
  assert.equal(allowed, true);
  await begin(b);
  await exclusive(b, guest);
  await insert(b, guest);
  await b.query("COMMIT");
  allowed = false;
  await links.guard(req, res, async () => { allowed = true; });
  assert.equal(allowed, false);
  console.log("PostgreSQL guest write ordering, rollback and request revocation passed.");
} finally {
  for (const client of [a, b]) {
    if (!client) continue;
    try { await client.query("ROLLBACK"); } finally { client.release(); }
  }
  await pool.end();
  try { if (created) await admin.query(`DROP DATABASE "${name}"`); } finally { await admin.end(); }
}
