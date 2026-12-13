import { createPenDocument, bindPenCanvas } from "@jackbox/drawing-engine";
import { DrawingId, LayerId } from "@jackbox/types/drawing";
import type { Locale } from "@jackbox/types";
import { drawingMessages } from "../../../modules/localization/index.ts";

function element<T extends HTMLElement>(selector: string) {
  const node = document.querySelector<T>(selector);
  if (!node) throw Error(selector);
  return node;
}

let locale: Locale = document.documentElement.lang === "en" ? "en" : "sv";
const canvas = element<HTMLCanvasElement>("canvas");
const color = element<HTMLInputElement>("#color");
const size = element<HTMLInputElement>("#size");
const output = element<HTMLOutputElement>("output");
const undo = element<HTMLButtonElement>("#undo");
const redo = element<HTMLButtonElement>("#redo");
const language = element<HTMLButtonElement>("#language");
function newDocument() {
  return createPenDocument({
    drawingId: DrawingId.parse(crypto.randomUUID()),
    width: 1920,
    height: 1080,
    formatVersion: 1,
    engineVersion: "0.1.0",
    revision: 0,
    background: "#ffffffff",
    orderedLayers: [
      {
        id: LayerId.parse(crypto.randomUUID()),
        name: drawingMessages[locale].layer,
        visible: true,
        opacity: 1,
        locked: false,
        blendMode: "normal",
      },
    ],
    committedFilters: [],
  });
}
function mount(engine: ReturnType<typeof createPenDocument>, applied = 0, reverted = 0) {
  const layer = engine.getDocumentMeta().orderedLayers[0];
  if (!layer) throw Error("missingLayer");
  const layerId = layer.id;
  undo.disabled = applied === 0;
  redo.disabled = reverted === 0;
  const view = bindPenCanvas(canvas, engine);
  element("#workspace").hidden = false;
  element("#unavailable").hidden = true;
  view.refresh();
  language.disabled = false;

  language.onclick = () => {
    locale = locale === "sv" ? "en" : "sv";
    document.documentElement.lang = locale;
    const t = drawingMessages[locale];
    document.title = t.title;
    element("h1").textContent = t.title;
    const back = element<HTMLAnchorElement>("#back");
    back.href = locale === "sv" ? "/" : "/?lang=en";
    back.textContent = t.back;
    language.textContent = t.language;
    language.lang = locale === "sv" ? "en" : "sv";
    undo.textContent = t.undo;
    redo.textContent = t.redo;
    element("#colorLabel").textContent = t.color;
    element("#sizeLabel").textContent = t.width;
    element("#notice").textContent = t.notice;
    canvas.setAttribute("aria-label", t.surface);
  };

  function updatePen() {
    output.value = size.value;
    engine.setTool({ tool: "pen", layerId, color: `${color.value}ff`, sizePx: size.valueAsNumber });
  }
  color.oninput = updatePen;
  size.oninput = updatePen;
  updatePen();
  // An active stroke locks the engine's tool. Retry any concurrent control change after release.
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
    canvas.addEventListener(event, updatePen);

  engine.onCommittedOperation((op) => {
    if (op.kind === "stroke" && op.payload.last) {
      applied++;
      reverted = 0;
    }
    if (op.kind === "undo") {
      applied--;
      reverted++;
    }
    if (op.kind === "redo") {
      applied++;
      reverted--;
    }
    undo.disabled = applied === 0;
    redo.disabled = reverted === 0;
  });
  undo.onclick = () => {
    if (engine.undo().ok) view.refresh();
  };
  redo.onclick = () => {
    if (engine.redo().ok) view.refresh();
  };
  window.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    event.preventDefault();
    (key === "y" || event.shiftKey ? redo : undo).click();
  });
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) view.dispose();
  });
}
mount(newDocument());
