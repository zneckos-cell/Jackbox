import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { AccountId, GuestId, Subject } from "@jackbox/types";

export class GuestIdentity {
  private readonly secret: string;
  constructor(secret: string) {
    this.secret = secret;
    if (Buffer.byteLength(secret) < 32) throw new Error("identitySecretTooShort");
  }
  private sign(value: string) {
    return createHmac("sha256", this.secret).update(value).digest("base64url");
  }
  issue(now = Date.now()) {
    const value = Buffer.from(JSON.stringify({ id: randomUUID(), exp: now + 86_400_000 })).toString("base64url");
    return `${value}.${this.sign(value)}`;
  }
  verify(token: string, now = Date.now()): string | null {
    if (token.length > 512) return null;
    const [value, signature, extra] = token.split(".");
    if (!value || !signature || extra !== undefined) return null;
    const expected = Buffer.from(this.sign(value));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
      if (typeof parsed.id !== "string" || !/^[0-9a-f-]{36}$/.test(parsed.id) ||
        !Number.isSafeInteger(parsed.exp) || parsed.exp <= now) return null;
      return parsed.id;
    } catch { return null; }
  }
}

// Account bearer tokens are process-local and bound to the verified session.
// The session reference itself never leaves the protected account cookie.
export class GameIdentity {
  private readonly tokens = new Map<string, { ref: string; accountId: AccountId; expires: number }>();
  private readonly guest: GuestIdentity;
  private readonly ownsSession: (ref: string, accountId: AccountId) => boolean;
  private readonly now: () => number;
  constructor(guest: GuestIdentity, ownsSession: (ref: string, accountId: AccountId) => boolean, now: () => number = Date.now) {
    this.guest = guest;
    this.ownsSession = ownsSession;
    this.now = now;
  }
  issue() { return this.guest.issue(this.now()); }
  private sweep() {
    for (const [token, entry] of this.tokens) {
      if (entry.expires <= this.now() || (this.tokens.size >= 4096 && !this.ownsSession(entry.ref, entry.accountId)))
        this.tokens.delete(token);
    }
  }
  issueAccount(ref: string, accountId: AccountId) {
    const id = AccountId.parse(accountId);
    if (!this.ownsSession(ref, id)) throw Error("sessionUnavailable");
    this.sweep();
    for (const [token, entry] of this.tokens) if (entry.ref === ref && entry.accountId === id) return token;
    if (this.tokens.size >= 4096) throw Error("gameTokenCapacity");
    const token = `a.${randomBytes(32).toString("base64url")}`;
    this.tokens.set(token, { ref, accountId: id, expires: this.now() + 86_400_000 });
    return token;
  }
  verify(token: string) {
    if (!token.startsWith("a.")) return this.guest.verify(token, this.now());
    if (!/^a\.[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const entry = this.tokens.get(token);
    if (!entry || entry.expires <= this.now() || !this.ownsSession(entry.ref, entry.accountId)) {
      this.tokens.delete(token);
      return null;
    }
    return `account:${entry.accountId}`;
  }
}

// Subject keys are created only after bearer verification, and are kept distinct
// even if an account and a guest happen to have the same UUID.
export function subjectFromKey(key: string): Subject {
  return key.startsWith("account:")
    ? Subject.parse({ kind: "account", accountId: AccountId.parse(key.slice(8)) })
    : Subject.parse({ kind: "guest", guestId: GuestId.parse(key) });
}
