import assert from "node:assert/strict";
import { test } from "node:test";
import { bindTextDraft } from "../src/text-draft.ts";

test("text draft validates before commit and cancellation leaves no operation", () => {
  class Element extends EventTarget {
    value = "";
    open = false;
    invalid = false;
    focus() {}
    showModal() { this.open = true; }
    close() { this.open = false; }
    setAttribute() { this.invalid = true; }
    removeAttribute() { this.invalid = false; }
  }
  const dialog = new Element(), form = new Element(), input = new Element(), cancel = new Element();
  const oldDocument = globalThis.document;
  const oldHTMLElement = globalThis.HTMLElement;
  Object.assign(globalThis, { document: { activeElement: null }, HTMLElement: Element });
  try {
    const commits: unknown[] = [];
    const draft = bindTextDraft({
      dialog: dialog as unknown as HTMLDialogElement,
      form: form as unknown as HTMLFormElement,
      input: input as unknown as HTMLInputElement,
      cancel: cancel as unknown as HTMLButtonElement,
      validate: (text) => text.length > 0,
      onCommit: (value) => commits.push(value),
    });
    const point = { x: 0.2, y: 0.4, pressure: 1 };
    assert.equal(draft.open(point, ""), true);
    assert.equal(draft.open(point, "other"), false);
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    assert.equal(input.invalid, true);
    input.value = "Edited";
    input.dispatchEvent(new Event("input"));
    assert.equal(input.invalid, false);
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    assert.deepEqual(commits, [{ point, text: "Edited" }]);
    draft.open(point, "cancelled");
    cancel.dispatchEvent(new Event("click", { cancelable: true }));
    assert.equal(dialog.open, false);
    draft.destroy();
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    assert.equal(commits.length, 1);
  } finally {
    Object.assign(globalThis, { document: oldDocument, HTMLElement: oldHTMLElement });
  }
});
