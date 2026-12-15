import { createPrivateProfiles, type ProfileStore } from "@jackbox/profiles";
import { type AccountId, Subject, type AuthGateway } from "@jackbox/types";
import type { AuthStorage } from "@jackbox/authentication/supabase";
import type { createAccountSessionVault, FlowPurpose } from "./account-session-vault.ts";

type Vault = ReturnType<typeof createAccountSessionVault>;
type ProviderFactory = (storage: AuthStorage, onPasswordReset: (id: ReturnType<typeof AccountId.parse>) => void) => AuthGateway;

// Server-only. References must be recovered from protected cookies by the caller.
export function createAccountService(vault: Vault, provider: ProviderFactory, store: ProfileStore) {
  const pending = new Set<string>();
  const providers = new Map<string, AuthGateway>();
  function gateway(ref: string, storage: AuthStorage) {
    for (const key of providers.keys()) if (!vault.has(key)) providers.delete(key);
    let auth = providers.get(ref);
    if (!auth) {
      auth = provider(storage, (id) => vault.revokeAccount(id));
      providers.set(ref, auth);
    }
    return auth;
  }
  async function exclusive<T>(ref: string, operation: () => Promise<T>): Promise<T> {
    if (pending.has(ref)) throw Error("sessionBusy");
    pending.add(ref);
    try { return await operation(); } finally { pending.delete(ref); }
  }
  function discardFlow(ref: string, purpose: FlowPurpose) {
    try { vault.consumeFlow(ref, purpose); } catch { /* Already expired or revoked. */ }
    providers.delete(ref);
  }
  function discardSession(ref: string) {
    try { vault.revoke(ref, "local"); } catch { /* Already expired or revoked. */ }
    providers.delete(ref);
  }
  async function resume(ref: string) {
    return exclusive(ref, async () => {
      const owner = vault.owner(ref);
      try {
        const subject = Subject.safeParse(await gateway(ref, vault.storage(ref)).resumeSession());
        if (vault.owner(ref) !== owner || !subject.success || subject.data.kind !== "account" || subject.data.accountId !== owner)
          throw Error("sessionMismatch");
        return subject.data;
      } catch { discardSession(ref); throw Error("sessionUnavailable"); }
    });
  }
  async function startFlow(purpose: "verification" | "reset", operation: (auth: AuthGateway) => Promise<void>) {
    const ref = vault.createFlow(purpose);
    try { await exclusive(ref, () => operation(gateway(ref, vault.flowStorage(ref, purpose)))); return ref; }
    catch (error) { discardFlow(ref, purpose); throw error; }
  }
  async function finishFlow(ref: string, purpose: "verification" | "reset", operation: (auth: AuthGateway) => Promise<void>) {
    return exclusive(ref, async () => {
      const storage = vault.flowStorage(ref, purpose);
      try { await operation(gateway(ref, storage)); } finally { discardFlow(ref, purpose); }
    });
  }
  return {
    async signIn(email: string, password: string, remember: boolean) {
      const ref = vault.createFlow("login");
      try {
        return await exclusive(ref, async () => {
          const subject = Subject.parse(await gateway(ref, vault.flowStorage(ref, "login")).signIn(email, password, remember));
          if (subject.kind !== "account") throw Error("verifiedAccountRequired");
          const session = vault.completeLogin(ref, subject.accountId, remember);
          providers.delete(ref);
          return session;
        });
      } catch (error) { discardFlow(ref, "login"); throw error; }
    },
    resume,
    async signOut(ref: string, scope: "local" | "all") {
      return exclusive(ref, async () => {
        const owner = vault.owner(ref);
        if (scope !== "local" && scope !== "all") throw Error("invalidRevocation");
        try {
          await gateway(ref, vault.storage(ref)).signOut(scope);
        } finally {
          if (scope === "all") vault.revokeAccount(owner);
          discardSession(ref);
        }
      });
    },
    startVerification: (email: string, password: string) => startFlow("verification", (auth) => auth.signUp(email, password)),
    startReset: (email: string) => startFlow("reset", (auth) => auth.resetPassword(email)),
    completeVerification: (ref: string, code: string) => finishFlow(ref, "verification", (auth) => auth.completeVerification(code)),
    completePasswordReset: (ref: string, code: string, password: string) =>
      finishFlow(ref, "reset", (auth) => auth.completePasswordReset(code, password)),
    profiles(ref: string) { return createPrivateProfiles(() => resume(ref), store); },
  };
}
