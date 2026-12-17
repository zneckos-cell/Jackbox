import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export type BrowserSession = { token: string; csrf: string; touched: number; roomId?: string; playerId?: string; accountId?: string;
  lastSessionId?: string; dismissedSessionId?: string };
const TTL = 86_400_000;

// Keep the signed API credential on the server side of an authenticated encrypted cookie.
export class LocalSessionCookie {
  private readonly key: Buffer;
  constructor(secret: string | undefined) {
    if (secret !== undefined && Buffer.byteLength(secret) < 32) throw new Error("webSecretTooShort");
    this.key = secret === undefined ? randomBytes(32) : createHash("sha256").update(secret).digest();
  }
  encode(session: BrowserSession) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const body = Buffer.concat([cipher.update(JSON.stringify(session), "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
  }
  decode(header: string | undefined, now = Date.now(), name: "jb_local" | "jb_guest" = "jb_local"): BrowserSession | null {
    const value = new RegExp(`(?:^|; )${name}=([A-Za-z0-9_-]{1,3800})(?:;|$)`).exec(header ?? "")?.[1];
    if (!value) return null;
    try {
      const bytes = Buffer.from(value, "base64url");
      if (bytes.length < 29) return null;
      const decipher = createDecipheriv("aes-256-gcm", this.key, bytes.subarray(0, 12));
      decipher.setAuthTag(bytes.subarray(12, 28));
      const raw = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
      const session = JSON.parse(raw) as BrowserSession;
      if (typeof session.token !== "string" || session.token.length > 1024 ||
        typeof session.csrf !== "string" || !/^[a-f0-9]{64}$/.test(session.csrf) ||
        !Number.isSafeInteger(session.touched) || session.touched > now || now - session.touched >= TTL ||
        (session.accountId !== undefined && !/^[a-f0-9-]{36}$/i.test(session.accountId)) ||
        (session.roomId !== undefined && !/^[a-f0-9-]{36}$/i.test(session.roomId)) ||
        (session.lastSessionId !== undefined && !/^[a-f0-9-]{36}$/i.test(session.lastSessionId)) ||
        (session.dismissedSessionId !== undefined && !/^[a-f0-9-]{36}$/i.test(session.dismissedSessionId)) ||
        (session.playerId !== undefined && !/^[a-f0-9-]{36}$/i.test(session.playerId))) return null;
      return session;
    } catch { return null; }
  }
  header(session: BrowserSession) {
    return `jb_local=${this.encode(session)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400`;
  }
  guestHeader(session: BrowserSession) {
    return `jb_guest=${this.encode(session)}; HttpOnly; SameSite=Strict; Path=/account; Max-Age=86400`;
  }
  clearGuestHeader() { return "jb_guest=; HttpOnly; SameSite=Strict; Path=/account; Max-Age=0"; }
  clearHeader() { return "jb_local=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"; }
  clearLegacyHeader() { return "jb_local=; HttpOnly; SameSite=Strict; Path=/play; Max-Age=0"; }
}
