import type { FilterPanelPreset } from "./filter-panel.ts";

export type FilterSessionMessage = "ready" | "previewing" | "cancelled" | "applied" | "locked" | "hidden" | "stale" | "failed";
export type FilterSessionContext = {
  target: string;
  revision: number;
  availability: "available" | "locked" | "hidden";
};
export type FilterSessionSettings = { target: string; preset: FilterPanelPreset; intensity: number };

// The host owns rendering and committed-operation notifications.
export function createFilterSession(options: {
  getContext(): FilterSessionContext;
  getSettings(): Omit<FilterSessionSettings, "target">;
  preview(settings: FilterSessionSettings): { ok: boolean };
  cancel(): void;
  commit(): { ok: boolean };
  refresh(): void;
}) {
  let active: { target: string; revision: number } | undefined;
  let message: FilterSessionMessage = "ready";
  function reset(next: FilterSessionMessage, cancelEngine = true, refresh = true) {
    const hadPreview = active !== undefined;
    if (cancelEngine) options.cancel();
    active = undefined;
    message = next;
    if (hadPreview && refresh) options.refresh();
  }
  function matches(context: FilterSessionContext) {
    return active !== undefined && context.availability === "available" &&
      active.target === context.target && active.revision === context.revision;
  }
  function sync() {
    if (active && !matches(options.getContext())) reset("stale");
  }
  function preview() {
    const context = options.getContext();
    if (context.availability !== "available") {
      message = context.availability;
      return false;
    }
    if (active && !matches(context)) reset("stale");
    const result = options.preview({ target: context.target, ...options.getSettings() });
    if (!result.ok) {
      reset("failed");
      return false;
    }
    active = { target: context.target, revision: context.revision };
    message = "previewing";
    options.refresh();
    return true;
  }
  function commit() {
    if (!matches(options.getContext())) {
      reset("stale");
      return false;
    }
    // The host may synchronously reset this session during commit.
    const result = options.commit();
    if (!result.ok) {
      reset("failed");
      return false;
    }
    active = undefined;
    message = "applied";
    options.refresh();
    return true;
  }
  return {
    getTarget: () => active?.target,
    getMessage: () => message,
    setMessage: (next: FilterSessionMessage) => { message = next; },
    reset, sync, preview, commit,
  };
}
