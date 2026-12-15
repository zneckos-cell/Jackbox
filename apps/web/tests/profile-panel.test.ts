import assert from "node:assert/strict";
import { test } from "node:test";
import { AccountId, type PrivateProfile, type Profiles } from "@jackbox/types";
import { mountProfilePanel } from "../src/profile-panel.ts";

class ElementDouble extends EventTarget {
  children: (ElementDouble | string)[] = [];
  attributes = new Map<string, string>();
  parent: ElementDouble | null = null;
  textContent = "";
  type = "";
  value = "";
  checked = false;
  disabled = false;
  hidden = false;
  readonly tag: string;
  readonly ownerDocument: DocumentDouble;
  constructor(tag: string, ownerDocument: DocumentDouble) {
    super();
    this.tag = tag;
    this.ownerDocument = ownerDocument;
  }
  append(...children: (ElementDouble | string)[]) {
    for (const child of children) {
      this.children.push(child);
      if (typeof child !== "string") child.parent = this;
    }
  }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this); }
  find(tag: string): ElementDouble | undefined {
    if (this.tag === tag) return this;
    for (const child of this.children) {
      if (typeof child !== "string") {
        const found = child.find(tag);
        if (found) return found;
      }
    }
    return undefined;
  }
}
class DocumentDouble {
  createElement(tag: string) { return new ElementDouble(tag, this); }
}
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

test("A04 private profile settings load and save without changing identity", async () => {
  let profile: PrivateProfile = {
    accountId: AccountId.parse("00000000-0000-4000-8000-000000000001"),
    profile: { nickname: "Artist" },
    locale: "sv", sound: true, drawingMode: "simple",
  };
  const updates: unknown[] = [];
  const profiles: Profiles = {
    async getMine() { return profile; },
    async updateMine(changes) { updates.push(changes); profile = { ...changes, accountId: profile.accountId }; return profile; },
  };
  const doc = new DocumentDouble();
  const root = doc.createElement("main");
  const panel = mountProfilePanel(root as unknown as HTMLElement, profiles, "en");
  await tick();
  const form = root.find("form");
  const nickname = root.find("input");
  const status = root.find("p");
  assert.ok(form && nickname && status);
  assert.equal(nickname.value, "Artist");
  nickname.value = "Painter";
  form.dispatchEvent(new Event("submit", { cancelable: true }));
  await tick();
  assert.equal(profile.profile?.nickname, "Painter");
  assert.equal(updates.length, 1);
  assert.equal(status.textContent, "Settings saved.");
  panel.destroy();
  assert.equal(root.children.length, 0);
});

test("A04 failed loading can be retried and failed saves retain the edits", async () => {
  let attempts = 0;
  const profile: PrivateProfile = {
    accountId: AccountId.parse("00000000-0000-4000-8000-000000000001"),
    locale: "sv", sound: false, drawingMode: "advanced",
  };
  const profiles: Profiles = {
    async getMine() { if (++attempts === 1) throw new Error("private"); return profile; },
    async updateMine() { throw new Error("private"); },
  };
  const root = new DocumentDouble().createElement("main");
  const panel = mountProfilePanel(root as unknown as HTMLElement, profiles, "sv");
  await tick();
  const form = root.find("form");
  const retry = root.find("section")?.children.find((child) => typeof child !== "string" && child.tag === "button");
  const status = root.find("p");
  const nickname = root.find("input");
  assert.ok(form && retry && typeof retry !== "string" && status && nickname);
  assert.equal(form.hidden, true);
  assert.equal(status.textContent, "Inställningarna kunde inte hämtas eller sparas.");
  retry.dispatchEvent(new Event("click"));
  await tick();
  assert.equal(form.hidden, false);
  nickname.value = "Artist";
  form.dispatchEvent(new Event("submit", { cancelable: true }));
  await tick();
  assert.equal(nickname.value, "Artist");
  assert.equal(status.textContent, "Inställningarna kunde inte hämtas eller sparas.");
  panel.destroy();
});

test("A04 mismatched account clears private fields and offers reload", async () => {
  const profile: PrivateProfile = {
    accountId: AccountId.parse("00000000-0000-4000-8000-000000000001"),
    profile: { nickname: "Artist" }, locale: "sv", sound: true, drawingMode: "simple",
  };
  const profiles: Profiles = {
    async getMine() { return profile; },
    async updateMine(changes) {
      return { ...changes, accountId: AccountId.parse("00000000-0000-4000-8000-000000000002") };
    },
  };
  const root = new DocumentDouble().createElement("main");
  const panel = mountProfilePanel(root as unknown as HTMLElement, profiles, "en");
  await tick();
  const form = root.find("form");
  const nickname = root.find("input");
  assert.ok(form && nickname);
  form.dispatchEvent(new Event("submit", { cancelable: true }));
  await tick();
  assert.equal(form.hidden, true);
  assert.equal(nickname.value, "");
  const section = root.find("section");
  const retry = section?.children.find((child) => typeof child !== "string" && child.tag === "button");
  assert.ok(retry && typeof retry !== "string");
  assert.equal(retry.hidden, false);
  retry.dispatchEvent(new Event("click"));
  await tick();
  assert.equal(form.hidden, false);
  assert.equal(nickname.value, "Artist");
  panel.destroy();
});
