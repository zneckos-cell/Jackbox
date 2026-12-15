import assert from "node:assert/strict";
import { test } from "node:test";
import { type AuthGateway, GuestId, AccountId } from "@jackbox/types";
import { mountAccountPanel } from "../src/account-panel.ts";

class ElementDouble extends EventTarget {
  children: (ElementDouble | string)[] = [];
  attributes = new Map<string, string>();
  parent: ElementDouble | null = null;
  textContent = "";
  value = "";
  checked = false;
  disabled = false;
  hidden = false;
  type = "";
  readonly tag: string;
  readonly ownerDocument: DocumentDouble;
  constructor(tag: string, ownerDocument: DocumentDouble) { super(); this.tag = tag; this.ownerDocument = ownerDocument; }
  append(...children: (ElementDouble | string)[]) {
    for (const child of children) {
      this.children.push(child);
      if (typeof child !== "string") child.parent = this;
    }
  }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  reportValidity() { return true; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this); }
  find(predicate: (element: ElementDouble) => boolean): ElementDouble | undefined {
    if (predicate(this)) return this;
    for (const child of this.children) {
      if (typeof child !== "string") {
        const match = child.find(predicate);
        if (match) return match;
      }
    }
    return undefined;
  }
}
class DocumentDouble {
  createElement(tag: string) { return new ElementDouble(tag, this); }
}
const guest = { kind: "guest" as const, guestId: GuestId.parse("00000000-0000-4000-8000-000000000001") };
const account = { kind: "account" as const, accountId: AccountId.parse("00000000-0000-4000-8000-000000000002") };
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

test("account panel clears passwords, announces status and disposes listeners", async () => {
  const calls: unknown[][] = [];
  const gateway: AuthGateway = {
    async resumeSession() { return guest; },
    async startGuest() { return guest; },
    async signIn(email, password, remember) { calls.push([email, password, remember]); return account; },
    async signUp() {}, async resetPassword() {}, async signOut() {},
    async completeVerification() {}, async completePasswordReset() {},
    async upgradeGuest() {},
  };
  const doc = new DocumentDouble();
  const root = doc.createElement("main");
  const panel = mountAccountPanel(root as unknown as HTMLElement, gateway, "en");
  await tick();
  const find = (predicate: (element: ElementDouble) => boolean) => {
    const element = root.find(predicate);
    assert.ok(element);
    return element;
  };
  const email = find((el) => el.type === "email");
  const password = find((el) => el.type === "password");
  const remember = find((el) => el.type === "checkbox");
  const form = find((el) => el.tag === "form");
  const status = find((el) => el.attributes.get("role") === "status");
  assert.equal(status.textContent, "Guest");
  assert.match(remember.attributes.get("aria-describedby") ?? "", /^account-remember-hint-\d+$/);
  assert.ok(root.find((el) => el.textContent.includes("shared computer")));
  email.value = "example";
  password.value = "secret";
  remember.checked = true;
  form.dispatchEvent(new Event("submit", { cancelable: true }));
  assert.equal(password.value, "");
  await tick();
  assert.deepEqual(calls, [["example", "secret", true]]);
  assert.equal(status.textContent, "Signed in");
  assert.equal(form.hidden, true);
  assert.equal(await panel.completeVerification("verification-code"), true);
  assert.equal(status.textContent, "Email verified.");
  assert.equal(await panel.completePasswordReset("reset-code", "new-password"), true);
  assert.equal(status.textContent, "Password updated.");
  panel.destroy();
  assert.equal(await panel.completeVerification("unused"), false);
  assert.equal(root.children.length, 0);
  form.dispatchEvent(new Event("submit"));
  assert.equal(calls.length, 1);
});

test("account panel requests verification and reset without changing the guest", async () => {
  const calls: string[] = [];
  const gateway: AuthGateway = {
    async resumeSession() { return guest; },
    async startGuest() { calls.push("guest"); return guest; },
    async signIn() { return account; },
    async signUp() { calls.push("signUp"); },
    async resetPassword() { calls.push("reset"); },
    async completeVerification() {}, async completePasswordReset() {},
    async signOut(scope) { calls.push(scope); },
    async upgradeGuest() {},
  };
  const doc = new DocumentDouble();
  const root = doc.createElement("main");
  const panel = mountAccountPanel(root as unknown as HTMLElement, gateway, "sv");
  await tick();
  const button = (text: string) => {
    const element = root.find((el) => el.tag === "button" && el.textContent === text);
    assert.ok(element);
    return element;
  };
  const status = root.find((el) => el.attributes.get("role") === "status");
  assert.ok(status);
  button("Skapa konto").dispatchEvent(new Event("click"));
  await tick();
  assert.match(status.textContent, /verifiera/);
  button("Återställ lösenord").dispatchEvent(new Event("click"));
  await tick();
  assert.match(status.textContent, /återställa/);
  button("Logga ut").dispatchEvent(new Event("click"));
  await tick();
  assert.equal(status.textContent, "Utloggad");
  button("Fortsätt som gäst").dispatchEvent(new Event("click"));
  await tick();
  assert.equal(status.textContent, "Gäst");
  assert.deepEqual(calls, ["signUp", "reset", "local", "guest"]);
  panel.destroy();
});
