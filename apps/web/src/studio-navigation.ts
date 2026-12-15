export function bindStudioNavigation(target: Pick<EventTarget, "addEventListener" | "removeEventListener">) {
  let dirty = false;
  let allowed = false;
  const beforeUnload: EventListener = (event) => {
    if (!dirty || allowed) return;
    event.preventDefault();
    (event as BeforeUnloadEvent).returnValue = "";
  };
  target.addEventListener("beforeunload", beforeUnload);
  return {
    markDirty() { dirty = true; },
    markClean() { dirty = false; },
    allowNavigation() { allowed = true; },
    destroy() { target.removeEventListener("beforeunload", beforeUnload); },
  };
}
