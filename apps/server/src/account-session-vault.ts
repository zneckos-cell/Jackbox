import { randomBytes } from "node:crypto";
import { AccountId } from "@jackbox/types";
import type { AuthStorage } from "@jackbox/authentication/supabase";

type Entry = {
  expires: number;
  accountId: PrivateAccountId | null;
  purpose: FlowPurpose | null;
  items: Map<string, string>;
};
export type FlowPurpose = "login" | "verification" | "reset";
type PrivateAccountId = ReturnType<typeof AccountId.parse>;

// Process-local, deliberately nonpersistent. References are bearer credentials and
// must only be carried in protected server-managed cookies. Never log them.
export function createAccountSessionVault(options: { now?: () => number; capacity?: number } = {}) {
  const now = options.now ?? Date.now;
  const capacity = options.capacity ?? 1024;
  if (!Number.isSafeInteger(capacity) || capacity < 1) throw Error("invalidVaultCapacity");
  const entries = new Map<string, Entry>();
  const allowedKeys = new Set(["jackbox-local-auth", "jackbox-local-auth-code-verifier", "jackbox-local-auth-user",
    "jackbox-local-auth-flows-code-verifier"]);
  const verifierSlot = /^jackbox-local-auth-flow-[a-zA-Z0-9_-]{8,64}-code-verifier$/;
  function sweep() {
    const time = now();
    for (const [ref, entry] of entries) if (entry.expires <= time) entries.delete(ref);
  }
  function entry(ref: string) {
    sweep();
    const value = entries.get(ref);
    if (!value) throw Error("sessionUnavailable");
    return value;
  }
  function allocate(value: Entry) {
    sweep();
    if (entries.size >= capacity) throw Error("vaultFull");
    let ref: string;
    do { ref = randomBytes(32).toString("base64url"); } while (entries.has(ref));
    entries.set(ref, value);
    return ref;
  }
  function storage(ref: string): AuthStorage {
    entry(ref);
    const keyAllowed = (key: string) => {
      if (!allowedKeys.has(key) && !verifierSlot.test(key)) throw Error("invalidStorageKey");
    };
    return {
      getItem(key) { keyAllowed(key); return entry(ref).items.get(key) ?? null; },
      setItem(key, value) {
        keyAllowed(key);
        const limit = key.endsWith("-code-verifier") ? 1024 : 64 * 1024;
        if (typeof value !== "string" || Buffer.byteLength(value, "utf8") > limit) throw Error("invalidStorageValue");
        const items = entry(ref).items;
        const bytes = [...items].reduce((sum, [k, v]) => sum + (k === key ? 0 : Buffer.byteLength(v, "utf8")), 0);
        if ((!items.has(key) && items.size >= 9) || bytes + Buffer.byteLength(value, "utf8") > 160 * 1024)
          throw Error("invalidStorageValue");
        items.set(key, value);
      },
      removeItem(key) { keyAllowed(key); entry(ref).items.delete(key); },
    };
  }
  return {
    has(ref: string) { sweep(); return entries.has(ref); },
    owner(ref: string) {
      const owner = entry(ref).accountId;
      if (!owner) throw Error("authenticatedSessionRequired");
      return owner;
    },
    // Internal only. The ID must come from a verified provider response.
    revokeAccount(verifiedAccountId: PrivateAccountId) {
      const accountId = AccountId.parse(verifiedAccountId);
      sweep();
      for (const [ref, value] of entries) if (value.accountId === accountId) entries.delete(ref);
    },
    // Create a separate PKCE/login flow. Short lived and never authenticated.
    createFlow(purpose: FlowPurpose) {
      if (!["login", "verification", "reset"].includes(purpose)) throw Error("invalidFlowPurpose");
      return allocate({ expires: now() + 15 * 60_000, accountId: null, purpose, items: new Map() });
    },
    storage(ref: string) {
      if (!entry(ref).accountId) throw Error("authenticatedSessionRequired");
      return storage(ref);
    },
    flowStorage(ref: string, purpose: FlowPurpose) {
      const current = entry(ref);
      if (current.accountId || current.purpose !== purpose) throw Error("invalidFlowPurpose");
      return storage(ref);
    },
    // Call after processing a verification or recovery callback, including on failure.
    consumeFlow(ref: string, purpose: FlowPurpose) {
      const current = entry(ref);
      if (current.accountId || current.purpose !== purpose) throw Error("invalidFlowPurpose");
      entries.delete(ref);
    },
    // Only call after the SDK has verified the account. Rotate the bearer reference
    // while preserving SDK storage. The old storage handle becomes invalid.
    completeLogin(ref: string, verifiedAccountId: PrivateAccountId, remember: boolean) {
      const current = entry(ref);
      if (current.accountId !== null || current.purpose !== "login" || typeof remember !== "boolean") throw Error("invalidLoginFlow");
      const accountId = AccountId.parse(verifiedAccountId);
      let next: string;
      do { next = randomBytes(32).toString("base64url"); } while (entries.has(next));
      entries.delete(ref);
      entries.set(next, { accountId, purpose: null, expires: now() + (remember ? 30 * 24 : 12) * 60 * 60_000,
        items: new Map(current.items) });
      return next;
    },
    // Revocation derives ownership from the live reference, never a caller ID.
    revoke(ref: string, scope: "local" | "all") {
      const current = entry(ref);
      if (scope === "local") { entries.delete(ref); return; }
      if (scope !== "all" || !current.accountId) throw Error("invalidRevocation");
      for (const [key, value] of entries) if (value.accountId === current.accountId) entries.delete(key);
    },
  };
}
