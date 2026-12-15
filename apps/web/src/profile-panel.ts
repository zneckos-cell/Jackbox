import type { Locale, Profiles } from "@jackbox/types";
import { accountMessages, profileMessages } from "../../../modules/localization/index.ts";
import { createProfileFlow } from "./profile-flow.ts";

export function mountProfilePanel(root: HTMLElement, profiles: Profiles, locale: Locale) {
  const flow = createProfileFlow(profiles);
  const t = profileMessages[locale];
  const doc = root.ownerDocument;
  const panel = doc.createElement("section");
  const heading = doc.createElement("h2");
  heading.textContent = t.title;
  const form = doc.createElement("form");
  const nickname = doc.createElement("input");
  nickname.maxLength = 32;
  const language = doc.createElement("select");
  const mode = doc.createElement("select");
  const sound = doc.createElement("input");
  sound.type = "checkbox";
  function option(select: HTMLSelectElement, value: string, text: string) {
    const item = doc.createElement("option");
    item.value = value;
    item.textContent = text;
    select.append(item);
  }
  option(language, "sv", t.swedish);
  option(language, "en", t.english);
  option(mode, "simple", t.simple);
  option(mode, "advanced", t.advanced);
  function label(text: string, control: HTMLElement) {
    const item = doc.createElement("label");
    item.append(text, control);
    return item;
  }
  const save = doc.createElement("button");
  save.type = "submit";
  save.textContent = t.save;
  const retry = doc.createElement("button");
  retry.type = "button";
  retry.textContent = t.retry;
  const status = doc.createElement("p");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  form.append(label(t.nickname, nickname), label(t.language, language), label(t.mode, mode), label(t.sound, sound), save);
  panel.append(heading, form, retry, status);
  root.append(panel);
  let disposed = false;
  function render(saved = false, fill = false) {
    if (disposed) return;
    const state = flow.getState();
    form.hidden = !state.profile;
    retry.hidden = state.pending || state.profile !== null;
    retry.disabled = state.pending;
    for (const control of [nickname, language, mode, sound, save]) control.disabled = state.pending;
    if (!state.profile) {
      nickname.value = "";
      language.value = "";
      mode.value = "";
      sound.checked = false;
    }
    if (fill && state.profile) {
      nickname.value = state.profile.profile?.nickname ?? "";
      language.value = state.profile.locale;
      mode.value = state.profile.drawingMode;
      sound.checked = state.profile.sound;
    }
    status.textContent = state.pending ? t.pending : state.error ? (state.error === "accountChanged"
      ? accountMessages[locale].accountChanged : state.error === "invalid" ? t.invalid : t.error) : saved ? t.saved : "";
  }
  async function load() {
    const result = flow.load();
    render();
    const ok = await result;
    render(false, ok);
  }
  async function submit(event: Event) {
    event.preventDefault();
    const languageValue = language.value;
    const modeValue = mode.value;
    if ((languageValue !== "sv" && languageValue !== "en") || (modeValue !== "simple" && modeValue !== "advanced")) return;
    const result = flow.save({ nickname: nickname.value.trim() || null, locale: languageValue, drawingMode: modeValue, sound: sound.checked });
    render();
    const ok = await result;
    render(ok, ok);
  }
  form.addEventListener("submit", submit);
  retry.addEventListener("click", load);
  void load();
  return {
    destroy() {
      disposed = true;
      form.removeEventListener("submit", submit);
      retry.removeEventListener("click", load);
      panel.remove();
    },
  };
}
