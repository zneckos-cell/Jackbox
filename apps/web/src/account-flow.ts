import type { AuthGateway, Subject } from "@jackbox/types";

export type AccountAction = "resume" | "guest" | "signIn" | "signUp" | "reset" | "signOut" | "verify" | "completeReset";
export type AccountFlowState = {
  subject: Subject | null;
  pending: AccountAction | null;
  error: AccountAction | null;
  notice: "verificationRequested" | "resetRequested" | "verified" | "passwordUpdated" | null;
};

// Credentials are passed directly to the gateway and never retained in state.
export function createAccountFlow(gateway: AuthGateway) {
  let state: AccountFlowState = { subject: null, pending: null, error: null, notice: null };
  function snapshot(): AccountFlowState {
    return { ...state, subject: state.subject ? { ...state.subject } : null };
  }
  async function run(action: AccountAction, perform: () => Promise<void>): Promise<boolean> {
    if (state.pending) return false;
    state = { ...state, pending: action, error: null, notice: null };
    try {
      await perform();
      return true;
    } catch {
      state = { ...state, error: action };
      return false;
    } finally {
      state = { ...state, pending: null };
    }
  }
  return {
    getState: snapshot,
    resume: () => run("resume", async () => {
      // A failed session check must not leave a previously authenticated identity visible.
      state = { ...state, subject: null };
      state = { ...state, subject: await gateway.resumeSession() };
    }),
    startGuest: () => run("guest", async () => { state = { ...state, subject: await gateway.startGuest() }; }),
    signIn: (email: string, password: string, remember: boolean) => run("signIn", async () => {
      state = { ...state, subject: await gateway.signIn(email, password, remember) };
    }),
    signUp: (email: string, password: string) => run("signUp", async () => {
      await gateway.signUp(email, password);
      state = { ...state, notice: "verificationRequested" };
    }),
    resetPassword: (email: string) => run("reset", async () => {
      await gateway.resetPassword(email);
      state = { ...state, notice: "resetRequested" };
    }),
    completeVerification: (code: string) => run("verify", async () => {
      await gateway.completeVerification(code);
      state = { ...state, notice: "verified" };
    }),
    completePasswordReset: (code: string, password: string) => run("completeReset", async () => {
      await gateway.completePasswordReset(code, password);
      state = { ...state, notice: "passwordUpdated" };
    }),
    signOut: (scope: "local" | "all") => run("signOut", async () => {
      await gateway.signOut(scope);
      state = { ...state, subject: null };
    }),
  };
}
