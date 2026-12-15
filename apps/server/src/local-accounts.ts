import { Pool } from "pg";
import { createLocalSupabaseAuth } from "@jackbox/authentication/supabase";
import { createAccountHttp } from "./account-http.ts";
import { createAccountService } from "./account-service.ts";
import { createAccountSessionVault } from "./account-session-vault.ts";
import { createPostgresProfileStore } from "./profile-store.ts";
import type { GameIdentity } from "./identity.ts";
import type { createGuestLinks } from "./guest-links.ts";

// Explicit opt-in. The account database must already contain the profile migration
// and the local Supabase Auth schema. No migrations or external services are started.
export function createLocalAccounts(env: NodeJS.ProcessEnv, identity: GameIdentity, links?: ReturnType<typeof createGuestLinks>) {
  const origin = env.JACKBOX_ACCOUNT_ORIGIN;
  const database = env.JACKBOX_ACCOUNT_DATABASE_URL;
  const url = env.JACKBOX_SUPABASE_URL;
  const key = env.JACKBOX_SUPABASE_PUBLISHABLE_KEY;
  if (!origin && !database && !url && !key) return null;
  if (!origin || !database || !url || !key) throw Error("accountConfigurationRequired");
  const db = new URL(database);
  if (!["postgres:", "postgresql:"].includes(db.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) || db.search || db.hash)
    throw Error("localAccountDatabaseRequired");
  const auth = new URL(url);
  if (!["http:", "https:"].includes(auth.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(auth.hostname) ||
    auth.pathname !== "/" || auth.username || auth.password || auth.search || auth.hash || !key.trim())
    throw Error("localAuthRequired");
  const pool = new Pool({ connectionString: database, max: 5, connectionTimeoutMillis: 5000 });
  pool.on("error", () => { /* Do not log connection credentials. */ });
  const service = createAccountService(createAccountSessionVault(), (storage, onPasswordReset) =>
    createLocalSupabaseAuth({ url, publishableKey: key, fetch, storage, onPasswordReset,
      callbackUrl: new URL("/accounts/callback", origin).href,
      setRemember() {},
      startGuest: async () => { throw Error("separateGuestRequired"); },
    }), createPostgresProfileStore(pool));
  const accountHttp = createAccountHttp(service, origin, { issueGameToken: (ref, id) => identity.issueAccount(ref, id) });
  const handle = async (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) =>
    (links && await links.handle(req, res, service, origin)) || await accountHttp(req, res);
  return { handle, ownsSession: service.ownsSession, close: () => pool.end() };
}
