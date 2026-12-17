import type { Locale } from "@jackbox/types";

const labels = {
  sv: { title: "Spelinställningar", close: "Stäng panelen" },
  en: { title: "Game settings", close: "Close panel" },
};

export function hostDrawer(controls: string, locale: Locale): string {
  if (!controls) return "";
  const t = labels[locale];
  return `<button type="button" class="host-drawer-toggle" popovertarget="host-drawer">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M2 7h5m6 0h9M2 17h9m6 0h5"/><circle cx="10" cy="7" r="3"/><circle cx="14" cy="17" r="3"/>
    </svg>${t.title}</button>
    <aside id="host-drawer" popover="auto" aria-label="${t.title}">
      <button type="button" autofocus popovertarget="host-drawer" popovertargetaction="hide" aria-label="${t.close}">×</button>
      ${controls}
    </aside>`;
}
