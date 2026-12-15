import { GameView } from "@jackbox/types";
import { accountMessages } from "../../../modules/localization/index.ts";
import type { Locale } from "@jackbox/types";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function mountAccountHistory(root: HTMLElement, locale: Locale, accountId: string) {
  const t = accountMessages[locale];
  const doc = root.ownerDocument;
  const panel = doc.createElement("section");
  const title = doc.createElement("h2");
  title.textContent = t.historyTitle;
  const status = doc.createElement("p");
  status.setAttribute("role", "status");
  const list = doc.createElement("div");
  const details = doc.createElement("div");
  const linkTitle = doc.createElement("h3");
  linkTitle.textContent = t.linkGuest;
  const hint = doc.createElement("p");
  hint.textContent = t.linkHint;
  const button = (label: string, action: () => void) => {
    const element = doc.createElement("button");
    element.type = "button";
    element.textContent = label;
    element.addEventListener("click", action);
    return element;
  };
  async function send(path: string, body?: object) {
    const response = await fetch(`/account/${path}`, { method: body ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
      headers: { "x-jackbox-account-id": accountId, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!response.ok) throw Error(response.status === 404 ? "missing" : "failed");
    return response.json() as Promise<Record<string, unknown>>;
  }
  async function show(id: string) {
    details.replaceChildren();
    status.textContent = t.pending;
    try {
      const result = await send(`history/${id}`);
      const view = GameView.parse(result.view);
      if (view.sessionId !== id || !Array.isArray(result.drawings)) throw Error();
      if ((view.phase.phaseKey === "finalResults" || view.phase.phaseKey === "roundResults") && view.phase.presentation) {
        const results = doc.createElement("ul");
        for (const entry of view.phase.presentation.entries) {
          const item = doc.createElement("li");
          item.textContent = `${entry.playerId.slice(0, 8)} · ${t.historyPoints}: ${entry.points ?? "–"}`;
          results.append(item);
        }
        details.append(results);
      }
      const heading = doc.createElement("h3");
      heading.textContent = t.historyDrawings;
      details.append(heading);
      for (const drawing of result.drawings) {
        if (!drawing || typeof drawing !== "object" || typeof drawing.drawingId !== "string" || !uuid.test(drawing.drawingId)) throw Error();
        const figure = doc.createElement("figure");
        const image = doc.createElement("img");
        image.src = `/account/history/${id}/images/${drawing.drawingId}`;
        image.alt = t.historyDrawing;
        image.loading = "lazy";
        image.style.maxWidth = "100%";
        const caption = doc.createElement("figcaption");
        const galleryEntry = view.phase.phaseKey === "gallery" ? view.phase.presentation?.entries.find((entry) => entry.drawingId === drawing.drawingId) : undefined;
        const relayEntry = view.phase.phaseKey === "relayReveal" ? view.phase.presentation?.steps.find((entry) => entry.drawingId === drawing.drawingId) : undefined;
        if (typeof drawing.prompt === "string") {
          const score = drawing.score;
          caption.textContent = `${drawing.prompt}${score && Number.isFinite(score.sum) && Number.isSafeInteger(score.count) && score.count > 0
            ? ` · ${t.historyPoints}: ${score.sum / score.count}` : ""}`;
        } else if (galleryEntry) {
          caption.textContent = `${galleryEntry.prompt}${galleryEntry.score?.count ? ` · ${t.historyPoints}: ${galleryEntry.score.sum / galleryEntry.score.count}` : ""}`;
        } else if (relayEntry?.instruction) caption.textContent = relayEntry.instruction;
        figure.append(image, caption);
        details.append(figure);
      }
      status.textContent = "";
    } catch { details.replaceChildren(); status.textContent = t.error; }
  }
  async function refresh() {
    list.replaceChildren();
    details.replaceChildren();
    status.textContent = t.pending;
    try {
      const result = await send("history");
      if (!Array.isArray(result.sessions)) throw Error();
      for (const session of result.sessions) {
        if (!session || typeof session !== "object" || typeof session.sessionId !== "string" || !uuid.test(session.sessionId)) throw Error();
        list.append(button(`${t.historySession} ${session.sessionId.slice(0, 8)}`, () => { void show(session.sessionId); }));
      }
      status.textContent = result.sessions.length ? "" : t.historyEmpty;
    } catch { list.replaceChildren(); status.textContent = t.error; }
  }
  const linkArea = doc.createElement("div");
  const preview = button(t.linkPreview, () => { void (async () => {
    linkArea.replaceChildren(); status.textContent = t.pending;
    try {
      const result = await send("guest-link/preview", {});
      if (typeof result.proof !== "string" || typeof result.manifest !== "string" || !Number.isSafeInteger(result.rooms) || !Number.isSafeInteger(result.drawings)) throw Error();
      const counts = doc.createElement("p");
      counts.textContent = `${t.linkRooms}: ${result.rooms} · ${t.linkDrawings}: ${result.drawings}`;
      if (!Array.isArray(result.currentRooms)) throw Error();
      const currentRooms = doc.createElement("ul");
      for (const room of result.currentRooms) {
        if (!room || typeof room.roomCode !== "string" || !/^[A-Z0-9]{6}$/.test(room.roomCode)) throw Error();
        const item = doc.createElement("li");
        item.textContent = `${t.linkRooms}: ${room.roomCode}`;
        currentRooms.append(item);
      }
      if (!Array.isArray(result.sessions)) throw Error();
      for (const session of result.sessions) {
        if (!session || typeof session.roomCode !== "string" || !/^[A-Z0-9]{6}$/.test(session.roomCode) || !Number.isSafeInteger(session.drawings)) throw Error();
        const item = doc.createElement("li");
        item.textContent = `${t.historySession} ${session.roomCode} · ${t.linkDrawings}: ${session.drawings}`;
        currentRooms.append(item);
      }
      const label = doc.createElement("label");
      const check = doc.createElement("input"); check.type = "checkbox";
      label.append(check, t.linkConfirm);
      const confirm = button(t.linkAction, () => { void (async () => {
        confirm.disabled = true; status.textContent = t.pending;
        try {
          const linked = await send("guest-link", { confirm: true, proof: result.proof, manifest: result.manifest });
          if (linked.linked !== true) throw Error();
          linkArea.replaceChildren(); await refresh(); status.textContent = t.linkDone;
        } catch { status.textContent = t.linkFailed; confirm.disabled = !check.checked; }
      })(); });
      confirm.disabled = true;
      check.addEventListener("change", () => { confirm.disabled = !check.checked; });
      linkArea.append(counts, currentRooms, label, confirm); status.textContent = "";
    } catch (error) { status.textContent = error instanceof Error && error.message === "missing" ? t.linkMissing : t.linkFailed; }
  })(); });
  panel.append(title, button(t.historyRefresh, () => { void refresh(); }), list, details, linkTitle, hint, preview, linkArea, status);
  root.append(panel);
}
