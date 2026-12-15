import type { AuthGateway, Locale } from "@jackbox/types";
import { accountMessages } from "../../../modules/localization/index.ts";
import { createAccountFlow } from "./account-flow.ts";

let nextAccountPanelId = 0;

export function mountAccountPanel(root: HTMLElement, gateway: AuthGateway, locale: Locale, hideGuest = false,
  onAccount?: (id: string | null) => void) {
  const flow = createAccountFlow(gateway);
  const t = accountMessages[locale];
  const doc = root.ownerDocument;
  const panel = doc.createElement("section");
  const heading = doc.createElement("h2");
  heading.textContent = t.title;
  const form = doc.createElement("form");
  const email = doc.createElement("input");
  email.type = "email";
  email.autocomplete = "email";
  email.required = true;
  const password = doc.createElement("input");
  password.type = "password";
  password.autocomplete = "current-password";
  password.required = true;
  const remember = doc.createElement("input");
  remember.type = "checkbox";
  const rememberHint = doc.createElement("p");
  rememberHint.id = `account-remember-hint-${++nextAccountPanelId}`;
  rememberHint.textContent = t.rememberHint;
  remember.setAttribute("aria-describedby", rememberHint.id);
  function label(text: string, input: HTMLInputElement) {
    const element = doc.createElement("label");
    element.append(text, input);
    return element;
  }
  function button(text: string, type: "button" | "submit" = "button") {
    const element = doc.createElement("button");
    element.type = type;
    element.textContent = text;
    return element;
  }
  const signIn = button(t.signIn, "submit");
  const signUp = button(t.signUp);
  const reset = button(t.reset);
  const guest = button(t.guest);
  const signOut = button(t.signOut);
  const signOutAll = button(t.signOutAll);
  const status = doc.createElement("p");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  form.append(label(t.email, email), label(t.password, password), label(t.remember, remember), rememberHint, signIn, signUp, reset);
  panel.append(heading, form, guest, signOut, signOutAll, status);
  root.append(panel);
  const listeners: [EventTarget, string, EventListener][] = [];
  let disposed = false;
  let accountId: string | null = null;
  function listen(target: EventTarget, name: string, listener: EventListener) {
    target.addEventListener(name, listener);
    listeners.push([target, name, listener]);
  }
  function render() {
    if (disposed) return;
    const state = flow.getState();
    const nextAccount = state.subject?.kind === "account" ? state.subject.accountId : null;
    if (accountId !== nextAccount) { accountId = nextAccount; onAccount?.(nextAccount); }
    for (const control of [email, password, remember, signIn, signUp, reset, guest, signOut, signOutAll]) control.disabled = state.pending !== null;
    form.hidden = state.subject?.kind === "account";
    guest.hidden = hideGuest || state.subject !== null;
    signOut.hidden = !state.subject;
    signOutAll.hidden = state.subject?.kind !== "account";
    status.textContent = state.pending ? t.pending : state.error ? t.error :
      state.notice === "verified" || state.notice === "passwordUpdated" ? t[state.notice] :
      state.notice ? t[state.notice] : state.subject?.kind === "account" ? t.account :
      state.subject?.kind === "guest" ? t.guestStatus : t.signedOut;
  }
  async function run(action: () => Promise<boolean>) {
    const result = action();
    password.value = "";
    render();
    const ok = await result;
    render();
    return ok;
  }
  listen(form, "submit", (event) => {
    event.preventDefault();
    if (form.reportValidity()) void run(() => flow.signIn(email.value, password.value, remember.checked));
  });
  listen(signUp, "click", () => {
    if (form.reportValidity()) void run(() => flow.signUp(email.value, password.value));
  });
  listen(reset, "click", () => {
    if (email.reportValidity()) void run(() => flow.resetPassword(email.value));
  });
  listen(guest, "click", () => { void run(flow.startGuest); });
  listen(signOut, "click", () => { void run(() => flow.signOut("local")); });
  listen(signOutAll, "click", () => { void run(() => flow.signOut("all")); });
  void run(flow.resume);
  return {
    // The host supplies a code from its verified callback flow. Nothing is persisted here.
    completeVerification: (code: string) => disposed ? Promise.resolve(false) : run(() => flow.completeVerification(code)),
    completePasswordReset: (code: string, newPassword: string) => disposed ? Promise.resolve(false) :
      run(() => flow.completePasswordReset(code, newPassword)),
    destroy() {
      disposed = true;
      password.value = "";
      for (const [target, name, listener] of listeners) target.removeEventListener(name, listener);
      panel.remove();
    },
  };
}
