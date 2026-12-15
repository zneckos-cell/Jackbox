import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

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
