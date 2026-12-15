import { createClient, type User } from "@supabase/supabase-js";
import { AccountId, Subject, type AccountSecurity, type AuthGateway } from "@jackbox/types";

export type AuthStorage = {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
};

export type LocalSupabaseAuthOptions = {
  url: string;
  publishableKey: string;
  fetch: typeof fetch;
  // A private, request/flow-scoped server store. Never use browser storage here.
  storage: AuthStorage;
  setRemember(remember: boolean): void | Promise<void>;
  onPasswordReset?(accountId: ReturnType<typeof AccountId.parse>): void | Promise<void>;
  startGuest: AuthGateway["startGuest"];
  callbackUrl: string;
};

function loopbackUrl(raw: string): URL {
  const url = new URL(raw);
  if (!["http:", "https:"].includes(url.protocol) || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    url.username || url.password || url.search || url.hash) throw new Error("localUrlRequired");
  return url;
}

function account(user: User | null) {
  if (user?.is_anonymous !== false || !user.email_confirmed_at || !user.email) throw new Error("verifiedAccountRequired");
  return { kind: "account" as const, accountId: AccountId.parse(user.id) };
}

// Local evaluation only. The caller owns storage isolation, expiry, CSRF and cookie issuance.
export function createLocalSupabaseAuth(options: LocalSupabaseAuthOptions): AuthGateway & AccountSecurity {
  const base = loopbackUrl(options.url);
  const callback = loopbackUrl(options.callbackUrl);
  if (base.pathname !== "/" || !options.publishableKey.trim()) throw new Error("invalidAuthConfiguration");
  function callbackFor(flow: "verification" | "reset" | "email-change") {
    const url = new URL(callback);
    url.searchParams.set("flow", flow);
    return url.href;
  }
  const guardedFetch: typeof fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== base.origin) return Promise.reject(new Error("localUrlRequired"));
    return options.fetch(input, { ...init, redirect: "error" });
  };
  const storageKey = "jackbox-local-auth";
  const client = createClient(base.origin, options.publishableKey, {
    global: { fetch: guardedFetch },
    auth: { storage: options.storage, storageKey, flowType: "pkce", persistSession: true,
      autoRefreshToken: false, detectSessionInUrl: false },
  });
  async function verified() {
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) throw new Error("authVerificationFailed");
    return account(data.user);
  }
  async function clearVerifiers() {
    // Supabase 2.120 stores PKCE verifiers in indexed slots as well as a legacy key.
    const indexKey = `${storageKey}-flows-code-verifier`;
    const raw = await options.storage.getItem(indexKey);
    if (raw) {
      let ids: unknown;
      try { ids = JSON.parse(raw); } catch { ids = []; }
      if (Array.isArray(ids)) for (const id of ids) {
        if (typeof id === "string" && /^[a-f0-9]{32}$/.test(id))
          await options.storage.removeItem(`${storageKey}-flow-${id}-code-verifier`);
      }
    }
    await options.storage.removeItem(indexKey);
    await options.storage.removeItem(`${storageKey}-code-verifier`);
  }
  async function clear() {
    await clearVerifiers();
    await options.storage.removeItem(storageKey);
  }
  async function complete(code: string, password?: string) {
    let exchanged = false;
    let changedPassword = false;
    let failed = false;
    try {
      if (typeof code !== "string" || !code.trim() || code.length > 2048) throw new Error("invalidCode");
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (error || !data.session) throw new Error("exchangeFailed");
      exchanged = true;
      const redirectType = "redirectType" in data ? data.redirectType : undefined;
      if (password === undefined ? redirectType !== null : redirectType !== "recovery")
        throw new Error("wrongFlow");
      const subject = await verified();
      if (password !== undefined) {
        const result = await client.auth.updateUser({ password });
        if (result.error) throw new Error("updateFailed");
        changedPassword = true;
        await options.onPasswordReset?.(subject.accountId);
      }
    } catch { failed = true; }
    try {
      if (exchanged) {
        const { error } = await client.auth.signOut({ scope: changedPassword ? "global" : "local" });
        if (error) failed = true;
      }
    } catch { failed = true; }
    finally { await clear(); }
    if (failed) throw new Error("completionFailed");
  }
  async function reauthenticate(currentPassword: string) {
    if (!currentPassword || currentPassword.length > 1024) throw Error();
    const { data: current, error } = await client.auth.getUser();
    if (error || !current.user) throw Error();
    const owner = account(current.user);
    // Reauthenticate independently so a server configuration that ignores
    // current_password cannot silently allow a stolen session to change it.
    const check = createClient(base.origin, options.publishableKey, {
      global: { fetch: guardedFetch },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    let signedOutOk = false;
    try {
      const signed = await check.auth.signInWithPassword({ email: current.user.email ?? "", password: currentPassword });
      if (signed.error) throw Error();
      const verified = await check.auth.getUser();
      if (verified.error || account(verified.data.user).accountId !== owner.accountId) throw Error();
    } finally {
      const signedOut = await check.auth.signOut({ scope: "local" });
      signedOutOk = !signedOut.error;
    }
    if (!signedOutOk) throw Error();
    if (!await options.storage.getItem(storageKey)) throw Error();
    return owner;
  }
  async function changePassword(currentPassword: string, newPassword: string) {
    if (!options.onPasswordReset || !newPassword || newPassword.length > 1024) throw Error("passwordChangeFailed");
    try {
      const owner = await reauthenticate(currentPassword);
      const updated = await client.auth.updateUser({ password: newPassword, current_password: currentPassword });
      if (updated.error) throw Error();
      try {
        const signedOut = await client.auth.signOut({ scope: "global" });
        if (signedOut.error) throw Error();
      } finally {
        try { await clear(); } finally { await options.onPasswordReset(owner.accountId); }
      }
    } catch { throw Error("passwordChangeFailed"); }
  }
  async function requestEmailChange(email: string, currentPassword: string) {
    try {
      await reauthenticate(currentPassword);
      await clearVerifiers();
      const result = await client.auth.updateUser({ email }, { emailRedirectTo: callbackFor("email-change") });
      if (result.error) throw Error();
    } catch { throw Error("emailChangeFailed"); }
  }
  async function completeEmailChange(code: string) {
    try {
      if (!code.trim() || code.length > 2048) throw Error();
      const owner = await verified();
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (error || !data.session || !("redirectType" in data) || data.redirectType !== null) throw Error();
      if ((await verified()).accountId !== owner.accountId) throw Error();
    } catch {
      await clear();
      throw Error("emailChangeFailed");
    }
  }
  return {
    changePassword,
    requestEmailChange,
    completeEmailChange,
    async startGuest() {
      const subject = Subject.parse(await options.startGuest());
      if (subject.kind !== "guest") throw new Error("guestRequired");
      return subject;
    },
    async signIn(email, password, remember) {
      await clear();
      if (typeof remember !== "boolean") throw new Error("invalidRemember");
      try {
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw new Error("signInFailed");
        const subject = await verified();
        await options.setRemember(remember);
        return subject;
      } catch { await clear(); throw new Error("signInFailed"); }
    },
    async signUp(email, password) {
      const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: callbackFor("verification") } });
      // Autoconfirm would create a session without the required verification flow.
      if (data.session) { await clear(); throw new Error("emailConfirmationRequired"); }
      if (error) throw new Error("signUpFailed");
    },
    async resetPassword(email) {
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: callbackFor("reset") });
      if (error) throw new Error("resetRequestFailed");
    },
    async completeVerification(code) {
      try { await complete(code); } catch { throw new Error("verificationFailed"); }
    },
    async completePasswordReset(code, password) {
      if (typeof password !== "string" || !password.length) { await clear(); throw new Error("passwordResetFailed"); }
      try { await complete(code, password); } catch { throw new Error("passwordResetFailed"); }
    },
    async signOut(scope) {
      try {
        const { error } = await client.auth.signOut({ scope: scope === "all" ? "global" : "local" });
        if (error) throw new Error("signOutFailed");
      } finally { await clear(); }
    },
    async resumeSession() {
      const { data } = await client.auth.getSession();
      if (!data.session) return null;
      try { return await verified(); } catch { await clear(); return null; }
    },
    async upgradeGuest() { throw new Error("guestLinkUnsupported"); },
  };
}
