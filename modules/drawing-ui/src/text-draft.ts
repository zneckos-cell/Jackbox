import type { EditorActionPoint } from "./tool-actions.js";

export type TextDraft = { point: EditorActionPoint; text: string };

export function bindTextDraft(options: {
  dialog: HTMLDialogElement;
  form: HTMLFormElement;
  input: HTMLInputElement | HTMLTextAreaElement;
  cancel: HTMLButtonElement;
  validate(text: string): boolean;
  onCommit(draft: TextDraft): void;
}) {
  const { dialog, form, input, cancel, validate, onCommit } = options;
  let point: EditorActionPoint | null = null;
  let previousFocus: HTMLElement | null = null;
  function close() {
    point = null;
    input.removeAttribute("aria-invalid");
    if (dialog.open) dialog.close();
    previousFocus?.focus();
    previousFocus = null;
  }
  function submit(event: Event) {
    event.preventDefault();
    if (!point) return;
    if (!validate(input.value)) {
      input.setAttribute("aria-invalid", "true");
      input.focus();
      return;
    }
    const draft = { point: { ...point }, text: input.value };
    close();
    onCommit(draft);
  }
  function cancelEvent(event: Event) {
    event.preventDefault();
    close();
  }
  function changed() { input.removeAttribute("aria-invalid"); }
  form.addEventListener("submit", submit);
  cancel.addEventListener("click", cancelEvent);
  dialog.addEventListener("cancel", cancelEvent);
  input.addEventListener("input", changed);
  return {
    open(at: EditorActionPoint, text: string) {
      if (point) return false;
      point = { ...at };
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      input.value = text;
      input.removeAttribute("aria-invalid");
      dialog.showModal();
      input.focus();
      return true;
    },
    close,
    destroy() {
      form.removeEventListener("submit", submit);
      cancel.removeEventListener("click", cancelEvent);
      dialog.removeEventListener("cancel", cancelEvent);
      input.removeEventListener("input", changed);
      close();
    },
  };
}
