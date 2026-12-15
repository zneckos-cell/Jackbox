import { AccountId, GuestId, type AuthGateway, type Clock, type Subject } from "@jackbox/types";

const hour = 3600000;
type Session = { subject: Subject; expires: number; remember: boolean; generation: number };

async function unsupported(): Promise<never> {
  throw new Error("unsupportedInMock");
}

// Only a local fixture can simulate completion. No link, credentials or token leaves the process.
export type FixtureMessage = {
  kind: "verify" | "reset";
  code: string;
  complete(): boolean;
};
type FixtureMailbox = {
  registered: boolean;
  deliver(message: FixtureMessage): unknown;
};

// One synthetic account per isolated scenario, with multiple simulated devices.
export function createAuthFixture(clock: Clock, mailbox?: FixtureMailbox) {
  const accountId = AccountId.parse(crypto.randomUUID());
  let generation = 0;
  let registered = mailbox?.registered ?? true;
  let pending: FixtureMessage | undefined;

  async function send(kind: FixtureMessage["kind"]) {
    if (!mailbox) throw new Error("unsupportedInMock");
    const expires = clock.nowMs() + hour / 4;
    let delivered = false;
    const message: FixtureMessage = {
      kind,
      code: crypto.randomUUID(),
      complete() {
        if (!delivered || pending !== message || clock.nowMs() >= expires) return false;
        pending = undefined;
        if (kind === "verify") registered = true;
        else generation++;
        return true;
      },
    };
    pending = message;
    try {
      await mailbox.deliver(message);
      delivered = true;
    } catch {
      if (pending === message) pending = undefined;
      throw new Error("fixtureDeliveryFailed");
    }
  }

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
        if (!registered) throw new Error("unverifiedFixture");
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
      async signUp(email, password) {
        if (!mailbox) return unsupported();
        if (email !== "" || password !== "") throw new Error("fixtureOnly");
        if (!registered) await send("verify");
      },
      upgradeGuest: unsupported,
      async resetPassword(email) {
        if (!mailbox) return unsupported();
        if (registered && email === "") await send("reset");
      },
      async completeVerification(code) {
        if (pending?.kind !== "verify" || pending.code !== code || !pending.complete())
          throw new Error("invalidVerification");
      },
      async completePasswordReset(code, password) {
        if (password !== "" || !pending || pending.kind !== "reset" || pending.code !== code || !pending.complete())
          throw new Error("invalidReset");
      },
    };

    return {
      gateway,
      restartBrowser() {
        if (!current()?.remember) session = null;
      },
    };
  };
}
