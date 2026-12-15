import assert from "node:assert/strict";
import pg from "pg";
import { SessionRepository, ServerDenied } from "../../src/repository.ts";

const url = new URL(process.env.JACKBOX_TEST_PG_URL ?? "");
if (url.hostname !== "127.0.0.1" || url.protocol !== "postgresql:" || url.pathname !== "/postgres")
  throw Error("isolatedLoopbackDatabaseRequired");
const pool = new pg.Pool({ connectionString: url.href, max: 4 });
const other = new pg.Pool({ connectionString: url.href, max: 2 });
const sessions = new SessionRepository(pool);
const second = new SessionRepository(other);
const sessionId = "00000000-0000-4000-8000-000000000101";
const authorize = (_state, actor) => actor === "owner";
const decide = async (state, _now, client) => {
  await client.query("SELECT pg_sleep(0.05)");
  return { state: { ...state, data: { count: Number(state.data.count) + 1 } }, event: { kind: "changed" }, result: "ok" };
};
try {
  if (process.argv[2] === "write") {
    await sessions.migrate();
    await sessions.create({ sessionId, phaseKey: "draw", phaseRevision: 0,
      clock: { paused: false, deadlineMs: Date.now() + 600000 }, data: { count: 0 } });
    const results = await Promise.all([sessions, second].map((repo) =>
      repo.command(sessionId, "owner", "same-command", "same-payload", authorize, decide, () => null)));
    assert.deepEqual(results[0], results[1]);
    assert.equal((await sessions.read(sessionId, "owner", authorize)).state.data.count, 1);
    await assert.rejects(second.read(sessionId, "outsider", authorize), ServerDenied);
    console.log("Concurrent receipt and authorization verified");
  } else if (process.argv[2] === "read") {
    assert.equal((await second.read(sessionId, "owner", authorize)).state.data.count, 1);
    await pool.query("UPDATE jb_sessions SET state=jsonb_set(state,'{clock,deadlineMs}','0') WHERE id=$1", [sessionId]);
    await pool.query("DELETE FROM jb_deadlines WHERE session_id=$1", [sessionId]);
    await sessions.repair();
    const job = await sessions.claim();
    assert.ok(job);
    const expire = (state) => ({ state: { ...state, phaseKey: "voting", phaseRevision: 1,
      clock: { paused: false, deadlineMs: null } }, event: { kind: "expired" }, result: null });
    assert.equal(await sessions.runJob(job, expire), true);
    assert.equal(await second.runJob(job, expire), false);
    assert.equal((await second.read(sessionId, "owner", authorize)).state.phaseKey, "voting");
    console.log("Restart persistence and deadline recovery verified");
  } else throw Error("expectedWriteOrRead");
} finally {
  await Promise.all([pool.end(), other.end()]);
}
