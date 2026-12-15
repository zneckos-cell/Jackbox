import { Pool } from "pg";
import { createApi } from "./http.ts";
import { GameIdentity, GuestIdentity } from "./identity.ts";
import { RoomRepository, SessionRepository } from "./repository.ts";
import { createPlatform } from "./platform/index.ts";
import { DeadlineWorker } from "./worker.ts";
import { createLocalAccounts } from "./local-accounts.ts";
import { createGuestLinks } from "./guest-links.ts";

async function main() {
  const url = process.env.DATABASE_URL;
  const secret = process.env.JACKBOX_GUEST_SECRET;
  if (!url || !secret) throw new Error("configurationRequired");
  const parsed = new URL(url);
  if (!["postgres:", "postgresql:"].includes(parsed.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)) throw new Error("localDatabaseRequired");
  let accounts: ReturnType<typeof createLocalAccounts> = null;
  const identity = new GameIdentity(new GuestIdentity(secret), (ref, id) => accounts?.ownsSession(ref, id) ?? false);
  const pool = new Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 5000 });
  pool.on("error", () => { process.stderr.write("Database connection error\n"); });
  const repository = new SessionRepository(pool);
  if (process.argv.includes("--migrate")) {
    try { await repository.migrate(); } finally { await pool.end(); }
    return;
  }
  const links = createGuestLinks(pool, identity);
  try {
    await pool.query("SELECT 1 FROM jb_sessions LIMIT 1");
    accounts = createLocalAccounts(process.env, identity, links);
    const rooms = new RoomRepository(pool, repository);
    const platform = createPlatform(pool, repository, rooms);
    const worker = new DeadlineWorker(repository, platform.expire, () => process.stderr.write("Deadline worker error\n"),
      1000, platform.maintenance);
    const server = createApi(identity, platform.handle, platform.view, platform.drawings, undefined, accounts?.handle, links.guard);
    const port = Number(process.env.PORT ?? 3001);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("invalidPort");
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", resolve);
    });
    worker.start();
    let closing = false;
    const close = () => {
      if (closing) return;
      closing = true;
      server.close(() => { void worker.stop().then(async () => { await accounts?.close(); await pool.end(); }); });
    };
    process.once("SIGINT", close);
    process.once("SIGTERM", close);
  } catch (error) {
    await accounts?.close();
    await pool.end();
    throw error;
  }
}

await main().catch(() => {
  process.stderr.write("Local server startup failed. Check configuration and database availability.\n");
  process.exitCode = 1;
});
