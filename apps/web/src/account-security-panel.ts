import type { AccountSecurity, AuthGateway, Locale } from "@jackbox/types";
import { accountMessages } from "../../../modules/localization/index.ts";

export async function mountAccountSecurity(root: HTMLElement, auth: AuthGateway, security: AccountSecurity, locale: Locale) {
  const t = accountMessages[locale];
  const doc = root.ownerDocument;
  const status = doc.createElement("p");
  status.setAttribute("role", "status");
  status.textContent = t.pending;
  root.append(status);
  try {
    if ((await auth.resumeSession())?.kind !== "account") throw Error();
  } catch {
    status.textContent = t.signedOut;
    return;
  }
  const form = doc.createElement("form");
  function passwordField(text: string, autocomplete: "current-password" | "new-password") {
    const label = doc.createElement("label");
    const input = doc.createElement("input");
    input.type = "password";
    input.autocomplete = autocomplete;
    input.required = true;
    input.maxLength = 1024;
    label.append(text, input);
    form.append(label);
    return input;
  }
  const current = passwordField(t.currentPassword, "current-password");
  const next = passwordField(t.newPassword, "new-password");
  const submit = doc.createElement("button");
  submit.type = "submit";
  submit.textContent = t.changePassword;
  form.append(submit);
  const emailForm = doc.createElement("form");
  function emailField(text: string, type: "email" | "password", autocomplete: "email" | "current-password") {
    const label = doc.createElement("label");
    const input = doc.createElement("input");
    input.type = type;
    input.autocomplete = autocomplete;
    input.required = true;
    label.append(text, input);
    emailForm.append(label);
    return input;
  }
  const email = emailField(t.newEmail, "email", "email");
  const emailPassword = emailField(t.currentPassword, "password", "current-password");
  const request = doc.createElement("button");
  request.type = "submit";
  request.textContent = t.requestEmailChange;
  emailForm.append(request);
  root.prepend(form, emailForm);
  status.textContent = "";
  let busy = false;
  function pending(value: boolean) {
    busy = value;
    submit.disabled = value;
    request.disabled = value;
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy) return;
    const result = security.changePassword(current.value, next.value);
    current.value = "";
    next.value = "";
    pending(true);
    status.textContent = t.pending;
    void result.then(() => {
      form.remove();
      emailForm.remove();
      status.textContent = t.passwordChanged;
    }, (error: unknown) => {
      pending(false);
      status.textContent = error instanceof Error && error.message === "accountChanged" ? t.accountChanged : t.error;
    });
  });
  emailForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy) return;
    const result = security.requestEmailChange(email.value, emailPassword.value);
    emailPassword.value = "";
    pending(true);
    status.textContent = t.pending;
    void result.then(() => {
      emailForm.remove();
      pending(false);
      status.textContent = t.emailChangeRequested;
    }, (error: unknown) => {
      pending(false);
      status.textContent = error instanceof Error && error.message === "accountChanged" ? t.accountChanged : t.error;
    });
  });
}
