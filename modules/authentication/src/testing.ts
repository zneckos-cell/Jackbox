import { AccountId, GuestId, type AuthGateway, type Clock, type Subject } from "@jackbox/types";

const hour = 3600000;
type Session = { subject: Subject; expires: number; remember: boolean; generation: number };

async function unsupported(): Promise<never> {
  throw new Error("unsupportedInMock");
}

// One synthetic account per isolated scenario, with multiple simulated devices.
export function createAuthFixture(clock: Clock) {
  const accountId = AccountId.parse(crypto.randomUUID());
  let generation = 0;

  return function createDevice() {
    let session: Session | null = null;

    function current() {
      if (
        session &&
        (clock.nowMs() >= session.expires ||
          (session.subject.kind === "account" && session.generation !== generation))
      ) {
        session = null;
      }
      return session;
    }

    function start(subject: Subject, remember: boolean) {
      session = { subject, remember, generation, expires: clock.nowMs() + (remember ? 30 * 24 : 12) * hour };
      return { ...subject };
    }

    const gateway: AuthGateway = {
      async startGuest() {
        const subject = current()?.subject;
        if (subject?.kind === "account") throw new Error("alreadySignedIn");
        if (subject) return { ...subject };
        return start({ kind: "guest", guestId: GuestId.parse(crypto.randomUUID()) }, false);
      },
      async signIn(email, password, remember) {
        if (email !== "" || password !== "" || typeof remember !== "boolean") throw new Error("fixtureOnly");
        return start({ kind: "account", accountId }, remember);
      },
      async signOut(scope) {
        if (scope === "all" && current()?.subject.kind === "account") generation++;
        session = null;
      },
      async resumeSession() {
        const active = current();
        return active ? { ...active.subject } : null;
      },
      signUp: unsupported,
      upgradeGuest: unsupported,
      resetPassword: unsupported,
    };

    return {
      gateway,
      restartBrowser() {
        if (!current()?.remember) session = null;
      },
    };
  };
}
