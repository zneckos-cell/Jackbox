import { PrivateProfile, Subject, type AccountSecurity, type AuthGateway, type Profiles } from "@jackbox/types";

function field(value: unknown, key: string): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
    Object.keys(value).length !== 1 || !Object.hasOwn(value, key)) throw Error("accountUnavailable");
  return (value as Record<string, unknown>)[key];
}

// The server owns the session and flow cookies. No credentials or tokens are retained here.
export function createAccountHttpClient(startGuest: AuthGateway["startGuest"], request: typeof fetch = fetch,
  expectedAccountId?: string):
  { auth: AuthGateway; profiles: Profiles; security: AccountSecurity } {
  async function send(path: string, body?: Record<string, unknown>): Promise<unknown> {
    try {
      const response = await request(`/account/${path}`, {
        method: body === undefined ? "GET" : "POST",
        credentials: "same-origin", cache: "no-store", redirect: "error",
        headers: { ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...(expectedAccountId && ["profile", "change-password", "email-change"].includes(path)
            ? { "x-jackbox-account-id": expectedAccountId } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (response.status === 409) throw Error("accountChanged");
      if (!response.ok) throw Error();
      return await response.json() as unknown;
    } catch (error) {
      if (error instanceof Error && error.message === "accountChanged") throw error;
      throw Error("accountUnavailable");
    }
  }
  async function command(path: string, body: Record<string, unknown>) {
    const result = await send(path, body);
    if (!result || typeof result !== "object" || Array.isArray(result) || Object.keys(result).length !== 0)
      throw Error("accountUnavailable");
  }
  function account(value: unknown) {
    const subject = Subject.safeParse(value);
    if (!subject.success || subject.data.kind !== "account") throw Error("accountUnavailable");
    return subject.data;
  }
  const auth: AuthGateway = {
    async startGuest() {
      const subject = Subject.parse(await startGuest());
      if (subject.kind !== "guest") throw Error("guestUnavailable");
      return subject;
    },
    async signIn(email, password, remember) {
      return account(field(await send("sign-in", { email, password, remember }), "subject"));
    },
    async resumeSession() {
      const subject = field(await send("session"), "subject");
      return subject === null ? null : account(subject);
    },
    signUp: (email, password) => command("sign-up", { email, password }),
    resetPassword: (email) => command("reset", { email }),
    completeVerification: (code) => command("verify", { code }),
    completePasswordReset: (code, password) => command("complete-reset", { code, password }),
    signOut: (scope) => command("sign-out", { scope }),
    async upgradeGuest() { throw Error("guestLinkUnsupported"); },
  };
  const profiles: Profiles = {
    async getMine() { return PrivateProfile.parse(field(await send("profile"), "profile")); },
    async updateMine(changes) {
      const parsed = PrivateProfile.omit({ accountId: true }).parse(changes);
      return PrivateProfile.parse(field(await send("profile", { changes: parsed }), "profile"));
    },
  };
  const security: AccountSecurity = {
    changePassword: (currentPassword, newPassword) => command("change-password", { currentPassword, newPassword }),
    requestEmailChange: (email, currentPassword) => command("email-change", { email, currentPassword }),
    completeEmailChange: (code) => command("complete-email-change", { code }),
  };
  return { auth, profiles, security };
}
