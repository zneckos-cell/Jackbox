import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { createLocalSupabaseAuth } from "@jackbox/authentication/supabase";
import { roomFixture } from "@jackbox/types/testing";
import { createAccountHttp } from "../../dist/src/account-http.js";
import { createAccountService } from "../../dist/src/account-service.js";
import { createAccountSessionVault } from "../../dist/src/account-session-vault.js";
import { createPostgresProfileStore } from "../../dist/src/profile-store.js";
import { GameIdentity, GuestIdentity } from "../../dist/src/identity.js";
import { createApi } from "../../dist/src/http.js";
import { createPlatform } from "../../dist/src/platform/index.js";
import { RoomRepository, SessionRepository } from "../../dist/src/repository.js";

const api = process.env.JACKBOX_REAL_AUTH_URL;
const mail = process.env.JACKBOX_REAL_MAIL_URL;
const database = process.env.JACKBOX_REAL_DB_URL;
const key = process.env.JACKBOX_REAL_KEY;
const local = (value) => {
  const url = new URL(value ?? "");
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1") throw Error("localEndpointsRequired");
  return url.origin;
};
if (!api || !mail || !database || !key) throw Error("configurationRequired");
const authOrigin = local(api);
const mailOrigin = local(mail);
const db = new URL(database);
if (!["postgres:", "postgresql:"].includes(db.protocol) || db.hostname !== "127.0.0.1" || db.search)
  throw Error("localDatabaseRequired");
const pool = new Pool({ connectionString: database });
const suffix = randomUUID();
const email = `jackbox-test-${suffix}@example.test`;
const nextEmail = `jackbox-next-${suffix}@example.test`;
const otherEmail = `jackbox-other-${suffix}@example.test`;
const password = `Test-${randomUUID()}!`;
const nextPassword = `Next-${randomUUID()}!`;
const origin = "http://127.0.0.1:4173";
let stage = "setup";
let server;
let gameDb;
function check(condition, message) { if (!condition) throw Error(message); }
async function messageLink(address, excluded = new Set()) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const list = await (await fetch(`${mailOrigin}/api/v1/messages?limit=100`)).json();
    const message = list.messages.find((m) => !excluded.has(m.ID) &&
      m.To?.some((to) => to.Address?.toLowerCase() === address));
    if (message) {
      excluded.add(message.ID);
      const detail = await (await fetch(`${mailOrigin}/api/v1/message/${encodeURIComponent(message.ID)}`)).json();
      const content = `${detail.HTML ?? ""} ${detail.Text ?? ""}`;
      const links = content.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
      const link = links.map((value) => value.replaceAll("&amp;", "&"))
        .find((value) => value.startsWith(`${authOrigin}/auth/v1/verify?`));
      check(link, "verificationLinkMissing");
      return link;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw Error("emailTimeout");
}
async function follow(link) {
  const response = await fetch(link, { redirect: "manual" });
  check([302, 303, 307].includes(response.status), "verificationRedirectMissing");
  const target = new URL(response.headers.get("location") ?? "");
  check(target.origin === origin && target.pathname === "/accounts/callback", "unexpectedRedirect");
  const code = target.searchParams.get("code");
  check(code, "verificationCodeMissing");
  return code;
}
try {
  const service = createAccountService(createAccountSessionVault(), (storage, onPasswordReset) =>
    createLocalSupabaseAuth({ url: authOrigin, publishableKey: key, fetch, storage, onPasswordReset,
      callbackUrl: `${origin}/accounts/callback`, setRemember() {},
      startGuest: async () => { throw Error("separateGuest"); },
    }), createPostgresProfileStore(pool));
  // Game state stays in an isolated in-memory database, never in the local game database.
  gameDb = new PGlite();
  const query = async (sql, args) => {
    if (sql.includes("CREATE TABLE")) { await gameDb.exec(sql); return { rows: [] }; }
    return gameDb.query(sql, args);
  };
  const client = { query, release() {} };
  const gamePool = { query, connect: async () => client };
  const sessions = new SessionRepository(gamePool);
  const platform = createPlatform(gamePool, sessions, new RoomRepository(gamePool, sessions));
  await sessions.migrate();
  const identity = new GameIdentity(new GuestIdentity(randomUUID()), (ref, id) => service.ownsSession(ref, id));
  const handler = createAccountHttp(service, origin, { issueGameToken: (ref, id) => identity.issueAccount(ref, id) });
  server = createApi(identity, platform.handle, platform.view, platform.drawings, undefined, handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  check(address && typeof address !== "string", "listenFailed");
  const base = `http://127.0.0.1:${address.port}/account`;
  const post = (path, body, cookie) => fetch(`${base}/${path}`, { method: "POST",
    headers: { origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body) });
  const cookie = (response) => response.headers.getSetCookie()[0]?.split(";")[0];
  stage = "registration";
  const signup = await post("sign-up", { email, password });
  check(signup.status === 200, "signupFailed");
  const used = new Set();
  const verifyCode = await follow(await messageLink(email, used));
  check((await post("verify", { code: verifyCode }, cookie(signup))).status === 200, "verificationFailed");
  stage = "login";
  const login = await post("sign-in", { email, password, remember: true });
  check(login.status === 200, "loginFailed");
  const session = cookie(login);
  stage = "game-access";
  const gameToken = async (sessionCookie) => {
    const response = await post("game-token", {}, sessionCookie);
    check(response.status === 200, "gameTokenFailed");
    const result = await response.json();
    check(typeof result.token === "string", "gameTokenMissing");
    return result.token;
  };
  const bearer = await gameToken(session);
  const gameBase = `http://127.0.0.1:${address.port}`;
  const command = (kind, payload, token) => fetch(`${gameBase}/commands`, {
    method: "POST", headers: { origin: gameBase, "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ schemaVersion: 1, commandId: randomUUID(), kind, payload }),
  });
  const created = await command("createRoom", { nickname: "Local test", settings: roomFixture().settings }, bearer);
  check(created.status === 200, "gameRoomFailed");
  const { room } = await created.json();
  const readRoom = (token) => fetch(`${gameBase}/rooms/${room.roomId}`, { headers: { authorization: `Bearer ${token}` } });
  check((await readRoom(await gameToken(session))).status === 200, "gameReconnectFailed");
  check((await readRoom(`${bearer}x`)).status === 401, "gameTokenTamperingAllowed");
  stage = "profile";
  const update = await post("profile", { changes: { profile: { nickname: "Local test" },
    locale: "en", sound: false, drawingMode: "advanced" } }, session);
  check(update.status === 200 && (await update.json()).profile.profile.nickname === "Local test", "profileFailed");
  stage = "row-security";
  const otherSignup = await post("sign-up", { email: otherEmail, password });
  check(otherSignup.status === 200, "otherSignupFailed");
  const otherCode = await follow(await messageLink(otherEmail, used));
  check((await post("verify", { code: otherCode }, cookie(otherSignup))).status === 200, "otherVerifyFailed");
  const otherLogin = await post("sign-in", { email: otherEmail, password, remember: false });
  check(otherLogin.status === 200, "otherLoginFailed");
  stage = "game-isolation";
  const otherBearer = await gameToken(cookie(otherLogin));
  check((await readRoom(otherBearer)).status === 403, "foreignGameReadAllowed");
  check((await command("join", { code: room.code, nickname: "Other test" }, otherBearer)).status === 200, "gameJoinFailed");
  check((await readRoom(otherBearer)).status === 200, "joinedGameReadFailed");
  stage = "row-security";
  const otherSubject = (await otherLogin.json()).subject;
  const otherUpdate = await post("profile", { changes: { profile: { nickname: "Other test" },
    locale: "sv", sound: true, drawingMode: "simple" } }, cookie(otherLogin));
  check(otherUpdate.status === 200, "otherProfileFailed");
  const tokenResponse = await fetch(`${authOrigin}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: key, "content-type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  check(tokenResponse.ok, "tokenFailed");
  const token = (await tokenResponse.json()).access_token;
  const headers = { apikey: key, authorization: `Bearer ${token}`, "content-type": "application/json",
    prefer: "return=representation" };
  const rows = await fetch(`${authOrigin}/rest/v1/profiles?select=account_id,nickname`, { headers });
  check(rows.ok, "profileReadFailed");
  const visible = await rows.json();
  check(visible.length === 1 && visible[0].nickname === "Local test" &&
    visible[0].account_id !== otherSubject.accountId, "profileIsolationFailed");
  const foreign = await fetch(`${authOrigin}/rest/v1/profiles?account_id=eq.${otherSubject.accountId}&select=account_id,nickname`,
    { method: "PATCH", headers, body: JSON.stringify({ nickname: "Forbidden" }) });
  check(foreign.ok && (await foreign.json()).length === 0, "foreignWriteAllowed");
  const anonymous = await fetch(`${authOrigin}/rest/v1/profiles?select=account_id,nickname`, { headers: { apikey: key } });
  check(!anonymous.ok || (await anonymous.json()).length === 0, "anonymousReadAllowed");
  stage = "email-change";
  check((await post("email-change", { email: nextEmail, currentPassword: password }, session)).status === 200, "emailRequestFailed");
  // Secure email change may send confirmations to both the old and new addresses.
  const oldLink = await messageLink(email, used);
  const newLink = await messageLink(nextEmail, used);
  let finalCode;
  for (const link of [oldLink, newLink]) {
    const response = await fetch(link, { redirect: "manual" });
    const location = response.headers.get("location");
    if (location) {
      const target = new URL(location);
      if (target.origin === origin && target.searchParams.get("code")) finalCode = target.searchParams.get("code");
      else if (target.searchParams.has("error")) throw Error("emailConfirmationFailed");
    } else check(response.ok, "emailConfirmationFailed");
  }
  check(finalCode, "emailCodeMissing");
  check((await post("complete-email-change", { code: finalCode }, session)).status === 200, "emailCompletionFailed");
  stage = "password-change";
  check((await post("change-password", { currentPassword: password, newPassword: nextPassword }, session)).status === 200,
    "passwordChangeFailed");
  check((await readRoom(bearer)).status === 401, "revokedGameTokenAllowed");
  check((await (await fetch(`${base}/session`, { headers: { cookie: session } })).json()).subject === null, "sessionNotRevoked");
  stage = "reset";
  const reset = await post("reset", { email: nextEmail });
  check(reset.status === 200, "resetRequestFailed");
  const resetCode = await follow(await messageLink(nextEmail, used));
  check((await post("complete-reset", { code: resetCode, password }, cookie(reset))).status === 200, "resetFailed");
  const finalLogin = await post("sign-in", { email: nextEmail, password, remember: false });
  check(finalLogin.status === 200, "finalLoginFailed");
  check((await post("sign-out", { scope: "all" }, cookie(finalLogin))).status === 200, "signOutFailed");
  console.log("Local Supabase registration, login, game access, profile, email change, password change, reset and sign-out passed.");
} catch (error) {
  const safe = error instanceof Error && /^[A-Za-z]+$/.test(error.message) ? error.message : "checkFailed";
  console.error(`Local Supabase test failed at ${stage}: ${safe}`);
  process.exitCode = 1;
} finally {
  server?.close();
  await gameDb?.close();
  try { await pool.query("delete from auth.users where email = any($1::text[])", [[email, nextEmail, otherEmail]]); }
  finally { await pool.end(); }
}
