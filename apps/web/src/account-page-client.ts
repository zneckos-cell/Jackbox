import { accountMessages } from "../../../modules/localization/index.ts";
import { createAccountHttpClient } from "./account-http-client.ts";
import { mountAccountPanel } from "./account-panel.ts";
import { mountAccountHistory } from "./account-history-panel.ts";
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
const { auth, security } = createAccountHttpClient(async () => { throw Error("separateGuestRequired"); });
function link(text: string, href: string) {
  const a = document.createElement("a");
  a.textContent = text;
  a.href = href;
  root?.append(a);
  return a;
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
} else if (location.pathname.endsWith("/profile") || location.pathname.endsWith("/security")) {
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  status.textContent = t.pending;
  root.append(status);
  void auth.resumeSession().then((subject) => {
    if (subject?.kind !== "account") { status.textContent = t.signedOut; return; }
    const bound = createAccountHttpClient(async () => { throw Error("separateGuestRequired"); }, fetch, subject.accountId);
    status.remove();
    if (location.pathname.endsWith("/profile")) mountProfilePanel(root, bound.profiles, locale);
    else void mountAccountSecurity(root, bound.auth, bound.security, locale);
  }, () => { status.textContent = t.error; });
  link(t.backToAccount, `/accounts/${locale}`);
} else {
  const heading = document.createElement("h1");
  heading.textContent = t.title;
  const intro = document.createElement("p");
  intro.textContent = t.intro;
  root.append(heading, intro);
  const history = document.createElement("div");
  mountAccountPanel(root, auth, locale, true, (id) => {
    history.replaceChildren();
    if (id) mountAccountHistory(history, locale, id);
  });
  root.append(history);
  link(t.profile, `/accounts/${locale}/profile`);
  link(t.security, `/accounts/${locale}/security`);
  const play = link(t.play, `/play/${locale}`);
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  root.append(status);
  play.addEventListener("click", (event) => {
    event.preventDefault();
    status.textContent = t.pending;
    void (async () => {
      try {
        const subject = await auth.resumeSession();
        if (subject?.kind === "account") {
          const response = await fetch("/account/game-session", {
            method: "POST", credentials: "same-origin", cache: "no-store",
            headers: { "content-type": "application/json" }, body: "{}",
          });
          if (!response.ok) throw Error();
        }
        location.assign(`/play/${locale}`);
      } catch { status.textContent = t.error; }
    })();
  });
}
