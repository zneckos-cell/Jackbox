import { accountMessages } from "../../../modules/localization/index.ts";
import { createAccountHttpClient } from "./account-http-client.ts";
import { mountAccountPanel } from "./account-panel.ts";
import { mountAccountSecurity } from "./account-security-panel.ts";
import { mountProfilePanel } from "./profile-panel.ts";

const root = document.querySelector<HTMLElement>("main");
if (!root) throw Error("missingRoot");
const callback = location.pathname === "/accounts/callback";
const locale = callback ? (navigator.language.startsWith("sv") ? "sv" : "en") :
  location.pathname.split("/")[2] === "en" ? "en" : "sv";
document.documentElement.lang = locale;
const t = accountMessages[locale];
const params = new URLSearchParams(location.search);
const code = callback ? params.get("code") : null;
const flow = callback ? params.get("flow") : null;
if (callback) history.replaceState(null, "", "/accounts/callback");
const { auth, profiles, security } = createAccountHttpClient(async () => { throw Error("separateGuestRequired"); });
function link(text: string, href: string) {
  const a = document.createElement("a");
  a.textContent = text;
  a.href = href;
  root?.append(a);
}
if (callback) {
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  root.append(status);
  if (!code || (flow !== "verification" && flow !== "reset" && flow !== "email-change")) status.textContent = t.callbackError;
  else if (flow === "email-change") {
    status.textContent = t.pending;
    void security.completeEmailChange(code).then(() => { status.textContent = t.emailChanged; },
      () => { status.textContent = t.callbackError; });
  }
  else if (flow === "verification") {
    status.textContent = t.pending;
    void auth.completeVerification(code).then(() => { status.textContent = t.verified; },
      () => { status.textContent = t.callbackError; });
  } else {
    const form = document.createElement("form");
    const label = document.createElement("label");
    const password = document.createElement("input");
    password.type = "password";
    password.autocomplete = "new-password";
    password.required = true;
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = t.completeReset;
    label.append(t.newPassword, password);
    form.append(label, submit);
    root.append(form);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const value = password.value;
      password.value = "";
      submit.disabled = true;
      status.textContent = t.pending;
      void auth.completePasswordReset(code, value).then(() => {
        form.remove();
        status.textContent = t.passwordUpdated;
      }, () => {
        form.remove();
        status.textContent = t.callbackError;
      });
    });
  }
  link(t.backToAccount, `/accounts/${locale}`);
} else if (location.pathname.endsWith("/profile")) {
  mountProfilePanel(root, profiles, locale);
  link(t.backToAccount, `/accounts/${locale}`);
} else if (location.pathname.endsWith("/security")) {
  void mountAccountSecurity(root, auth, security, locale);
  link(t.backToAccount, `/accounts/${locale}`);
} else {
  mountAccountPanel(root, auth, locale, true);
  link(t.profile, `/accounts/${locale}/profile`);
  link(t.security, `/accounts/${locale}/security`);
  link(t.playAsGuest, `/play/${locale}`);
}
