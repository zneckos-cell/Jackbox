import { createPenDocument, bindPenCanvas } from "@jackbox/drawing-engine";
import { loadPenJournal, savePenJournal } from "@jackbox/drawing-engine/journal";
import {
  DrawingId,
  LayerId,
  OperationId,
  DrawingOperation,
  type DrawingDocument,
} from "@jackbox/types/drawing";
import type { Locale } from "@jackbox/types";
import { drawingMessages, drawingTools } from "../../../modules/localization/index.ts";

function element<T extends HTMLElement>(selector: string) {
  const node = document.querySelector<T>(selector);
  if (!node) throw Error(selector);
  return node;
}

let locale: Locale = document.documentElement.lang === "en" ? "en" : "sv";
const canvas = element<HTMLCanvasElement>("canvas");
const color = element<HTMLInputElement>("#color");
const size = element<HTMLInputElement>("#size");
const output = element<HTMLOutputElement>('output[for="size"]');
const filled = element<HTMLInputElement>("#filled");
const tolerance = element<HTMLInputElement>("#tolerance");
const toleranceOutput = element<HTMLOutputElement>('output[for="tolerance"]');
const caption = element<HTMLInputElement>("#caption");
const textSize = element<HTMLInputElement>("#textSize");
const textError = element("#textError");
const hint = element("#toolHint");
const undo = element<HTMLButtonElement>("#undo");
const redo = element<HTMLButtonElement>("#redo");
const language = element<HTMLButtonElement>("#language");
// One local scratchpad per browser origin. Never share keys with a game room.
const scope = "web-playground";
const drawingId = DrawingId.parse("e990b8a8-88e6-40a0-81d0-c11a4d214123");
type Draft = {
  initial: DrawingDocument;
  engine: ReturnType<typeof createPenDocument>;
  operations: DrawingOperation[];
};
function newDocument(): Draft {
  const initial: DrawingDocument = {
    drawingId,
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
  };
  return { initial, engine: createPenDocument(initial), operations: [] };
}

function mount({ initial, engine, operations }: Draft, canSave: boolean) {
  const tool = element<HTMLSelectElement>("#tool");
  const clear = element<HTMLButtonElement>("#clear");
  const clearDialog = element<HTMLDialogElement>("#clearDialog");
  const notice = element("#notice");
  type Status = "notice" | "restored" | "saving" | "saved" | "saveError" | "loadError";
  let currentStatus: Status = "notice";
  function status(value: Status) {
    currentStatus = value;
    notice.dataset.state = value;
    notice.textContent = drawingMessages[locale][value];
  }
  status(canSave ? (operations.length ? "restored" : "notice") : "loadError");
  let running = false;
  let dirty = false;
  async function save() {
    dirty = false;
    try {
      const result = await savePenJournal(scope, initial, operations);
      if (!dirty && result.revision === operations.length && !result.discarded) status("saved");
    } catch {
      status("saveError");
    } finally {
      running = false;
      if (dirty) queueSave();
    }
  }
  function queueSave() {
    if (!canSave) return;
    status("saving");
    dirty = true;
    if (running) return;
    running = true;
    window.setTimeout(save, 0);
  }
  let applied = 0,
    reverted = 0;
  function track(op: DrawingOperation) {
    if (
      op.kind === "clear" ||
      op.kind === "text" ||
      op.kind === "shape" ||
      op.kind === "fill" ||
      (op.kind === "stroke" && op.payload.last)
    ) {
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
  }
  for (const op of operations) track(op);
  const layer = engine.getDocumentMeta().orderedLayers[0];
  if (!layer) throw Error("missingLayer");
  const layerId = layer.id;
  undo.disabled = applied === 0;
  clear.disabled = applied === 0;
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
    for (const key of ["clear", "clearQuestion", "clearHint", "cancel", "confirmClear"] as const)
      element(`#${key}`).textContent = t[key];
    element("#textLabel").textContent = t.textLabel;
    element("#textSizeLabel").textContent = t.textSize;
    textError.textContent = t.textError;
    element("#colorLabel").textContent = t.color;
    element("#sizeLabel").textContent = t.width;
    element("#toolLabel").textContent = t.tool;
    element("#filledLabel").textContent = t.filled;
    element("#toleranceLabel").textContent = t.tolerance;
    updateHint();
    for (const key of drawingTools) element(`#${key}`).textContent = t[key];
    notice.textContent = t[currentStatus];
    canvas.setAttribute("aria-label", t.surface);
  };

  function updateHint() {
    const t = drawingMessages[locale];
    const selected = tool.value;
    const text =
      selected === "rectangle" ||
      selected === "ellipse" ||
      selected === "fill" ||
      selected === "line" ||
      selected === "picker" ||
      selected === "text"
        ? t[`${selected}Hint`]
        : "";
    hint.hidden = !text;
    hint.textContent = text;
  }
  let previousTool = "pen";
  let alpha = "ff";
  function updateTool() {
    const selected = drawingTools.find((key) => key === tool.value) ?? "pen";
    const canFill = selected === "rectangle" || selected === "ellipse";
    element("#filledControl").hidden = !canFill;
    element("#toleranceControl").hidden = selected !== "fill";
    element("#widthControl").hidden = selected === "fill" || selected === "text" || selected === "picker";
    element("#textControl").hidden = selected !== "text";
    element("#textSizeControl").hidden = selected !== "text";
    color.disabled = selected === "eraser";
    output.value = size.value;
    toleranceOutput.value = `${tolerance.value}%`;
    if (selected === "picker") return;
    previousTool = selected === "eraser" ? "pen" : selected;
    if (selected === "text") return;
    const common = { layerId, color: `${color.value}${alpha}` };
    const sizePx = size.valueAsNumber;
    if (selected === "fill") {
      engine.setTool({ tool: selected, ...common, tolerance: tolerance.valueAsNumber / 100 });
    } else if (selected === "line" || canFill) {
      engine.setTool({ tool: selected, ...common, sizePx, filled: canFill && filled.checked });
    } else {
      engine.setTool({ tool: selected, ...common, sizePx });
    }
  }
  textSize.oninput = () => {
    element<HTMLOutputElement>('output[for="textSize"]').value = textSize.value;
  };
  caption.oninput = () => {
    textError.hidden = true;
    caption.removeAttribute("aria-invalid");
  };
  // Consume text and eyedropper taps before the canvas adapter starts a stroke with the previous tool.
  canvas.addEventListener(
    "pointerdown",
    (event) => {
      if (tool.value !== "text" && tool.value !== "picker") return;
      event.stopImmediatePropagation();
      if (!event.isPrimary || event.button !== 0) return;
      const box = canvas.getBoundingClientRect();
      const at = {
        x: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
        y: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)),
        pressure: 1,
      };
      if (tool.value === "picker") {
        const picked = engine.sampleColor(at);
        color.value = picked.slice(0, 7);
        alpha = picked.slice(7);
        tool.value = previousTool;
        updateTool();
        updateHint();
        return;
      }
      const op = DrawingOperation.safeParse({
        formatVersion: 1,
        drawingId,
        opId: OperationId.parse(crypto.randomUUID()),
        baseRevision: engine.getDocumentMeta().revision,
        kind: "text",
        payload: {
          layerId,
          text: caption.value,
          color: `${color.value}${alpha}`,
          sizePx: textSize.valueAsNumber,
          font: "default",
          at,
        },
      });
      if (!op.success) {
        event.preventDefault();
        textError.hidden = false;
        caption.setAttribute("aria-invalid", "true");
        caption.focus();
        return;
      }
      if (engine.applyOperation(op.data).ok) view.refresh();
    },
    { capture: true },
  );
  tool.onchange = () => {
    textError.hidden = true;
    caption.removeAttribute("aria-invalid");
    updateTool();
    updateHint();
  };
  color.oninput = () => {
    alpha = "ff";
    updateTool();
  };
  for (const input of [size, tolerance, filled]) input.oninput = updateTool;
  updateTool();
  updateHint();
  // An active stroke locks the engine's tool. Retry any concurrent control change after release.
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
    canvas.addEventListener(event, updateTool);

  engine.onCommittedOperation((op) => {
    operations.push(op);
    if (op.kind === "stroke" && !op.payload.last) return;
    track(op);
    queueSave();
    undo.disabled = applied === 0;
    clear.disabled = applied === 0;
    redo.disabled = reverted === 0;
  });
  clear.onclick = () => clearDialog.showModal();
  element("#cancel").onclick = () => clearDialog.close();
  element("#confirmClear").onclick = () => {
    clearDialog.close();
    if (engine.clear().ok) view.refresh();
  };
  undo.onclick = () => {
    if (engine.undo().ok) view.refresh();
  };
  redo.onclick = () => {
    if (engine.redo().ok) view.refresh();
  };
  window.addEventListener("keydown", (event) => {
    if (
      clearDialog.open ||
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLSelectElement ||
      event.altKey ||
      !(event.ctrlKey || event.metaKey)
    )
      return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    event.preventDefault();
    (key === "y" || event.shiftKey ? redo : undo).click();
  });
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) view.dispose();
  });
}
let draft: Draft | null = null;
let canSave = true;
try {
  draft = await loadPenJournal(scope, drawingId);
} catch {
  // Protect unreadable data. Let the user keep drawing in memory.
  canSave = false;
}
mount(draft ?? newDocument(), canSave);
