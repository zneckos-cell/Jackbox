import { MAX_DRAWING_LAYERS, type LayerMeta } from "@jackbox/types/drawing";

export type PanelLayer = { id: string; name: string; visible: boolean; locked: boolean; opacity: number; blendMode?: LayerMeta["blendMode"] };
export type LayerBlendLabels = Record<"label" | "forLayer" | "normal" | "multiply" | "screen" | "overlay", string>;
export type LayerPanelLabels = Record<"duplicateLayerNamed" | "removeLayerNamed" | "removeLayerQuestion" | "confirmRemoveLayer" | "cancelRemoveLayer", string> & Record<"layerLimit" | "activeLayerNamed" | "activeLayerHidden" | "layerVisible" | "layerHidden" | "hideLayerNamed" | "showLayerNamed" | "unlockLayer" | "lockLayer" | "unlockLayerNamed" | "lockLayerNamed" | "opacity" | "opacityForLayer" | "moveLayerUp" | "moveLayerDown" | "renameLayer" | "renameLayerNamed" | "saveLayerName", string>;
export type LayerPanelAction = "layerBlend" | "layerLock" | "layerOpacity" | "layerReorder" | "layerRename" | "layerDuplicate" | "layerRemove";
export function canDuplicatePanelLayer(layers: readonly PanelLayer[], id: string) {
  return layers.length < MAX_DRAWING_LAYERS && Boolean(layers.find((layer) => layer.id === id && !layer.locked));
}
export function canRemovePanelLayer(layers: readonly PanelLayer[], id: string) {
  return layers.length > 1 && Boolean(layers.find((layer) => layer.id === id && !layer.locked));
}
const panelIds = new WeakMap<HTMLUListElement, number>();
let nextPanelId = 0;
export function canMovePanelLayer(layers: readonly PanelLayer[], index: number, target: number) {
  if (!Number.isInteger(index) || !Number.isInteger(target) || index < 0 || target < 0 ||
      index >= layers.length || target >= layers.length || index === target) return false;
  return !layers.slice(Math.min(index, target), Math.max(index, target) + 1).some((layer) => layer.locked);
}
export function getPanelDragMove(layers: readonly PanelLayer[], sourceId: string | null, targetId: string) {
  if (!sourceId) return null;
  const index = layers.findIndex((layer) => layer.id === sourceId);
  const target = layers.findIndex((layer) => layer.id === targetId);
  return canMovePanelLayer(layers, index, target) ? { layerId: sourceId, index: target } : null;
}
export type LayerPanelOptions = {
  layers: readonly PanelLayer[];
  blend?: { available: boolean; labels: LayerBlendLabels };
  activeLayerId: string;
  labels: LayerPanelLabels;
  list: HTMLUListElement;
  addLayer: HTMLButtonElement;
  limitHint: HTMLElement;
  status: HTMLElement;
  displayName(name: string): string;
  onSelect(id: string): void;
  onVisibility(id: string, visible: boolean): void;
  onAction(kind: LayerPanelAction, payload: object, layerId: string, control: string, failureControl?: string): void;
};

export function renderLayerPanel(options: LayerPanelOptions, statusMessage?: string, focusLayerId?: string, focusControl?: string) {
  const { layers, activeLayerId, labels: t, list, addLayer, limitHint, status, displayName, onSelect, onVisibility, onAction } = options;
  const document = list.ownerDocument;
  let panelId = panelIds.get(list);
  if (panelId === undefined) {
    panelId = ++nextPanelId;
    panelIds.set(list, panelId);
  }
  const activeIndex = layers.findIndex((layer) => layer.id === activeLayerId);
  const activeLayer = layers[activeIndex];
  const atLimit = layers.length >= MAX_DRAWING_LAYERS;
  addLayer.disabled = atLimit;
  limitHint.hidden = !atLimit;
  status.textContent =
    statusMessage ??
    (atLimit
      ? t.layerLimit
      : activeLayer
        ? (activeLayer.visible ? t.activeLayerNamed : t.activeLayerHidden).replace(
            "{name}",
            displayName(activeLayer.name),
          )
        : "");

  const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const keepFocusId = focusLayerId ?? focused?.dataset.layerId;
  const keepFocusControl = focusControl ?? focused?.dataset.layerControl ?? (focusLayerId ? "select" : undefined);
  list.replaceChildren();
  // Only drags initiated by this render of this list can reorder its layers.
  let draggedId: string | null = null;
  for (const { layer, index } of layers
    .map((layer, index) => ({ layer, index }))
    .reverse()) {
    const name = displayName(layer.name);
    const item = document.createElement("li");
    const handle = document.createElement("span");
    handle.className = "layer-drag-handle";
    handle.textContent = "⠿";
    handle.setAttribute("aria-hidden", "true");
    handle.draggable = !layer.locked;
    handle.addEventListener("dragstart", (event) => {
      if (layer.locked || !event.dataTransfer) { event.preventDefault(); return; }
      draggedId = layer.id;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", layer.id);
    });
    handle.addEventListener("dragend", () => { draggedId = null; });
    item.addEventListener("dragover", (event) => {
      if (!getPanelDragMove(layers, draggedId, layer.id)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    });
    item.addEventListener("drop", (event) => {
      const move = getPanelDragMove(layers, draggedId, layer.id);
      draggedId = null;
      if (!move) return;
      event.preventDefault();
      onAction("layerReorder", move, move.layerId, "select");
    });
    const selectionLabel = document.createElement("label");
    const selection = document.createElement("input");
    selection.type = "radio";
    selection.name = `activeLayer-${panelId}`;
    selection.value = layer.id;
    selection.checked = layer.id === activeLayerId;
    selection.disabled = layer.locked;
    selection.dataset.layerId = layer.id;
    selection.dataset.layerControl = "select";
    selection.addEventListener("change", () => {
      onSelect(layer.id);
    });
    const nameNode = document.createElement("span");
    nameNode.textContent = name;
    const visibilityState = document.createElement("span");
    visibilityState.className = "layer-visibility-state";
    visibilityState.id = `layer-state-${panelId}-${index}`;
    visibilityState.textContent = layer.visible ? t.layerVisible : t.layerHidden;
    selection.setAttribute("aria-describedby", visibilityState.id);
    selectionLabel.append(selection, nameNode, visibilityState);

    const visibilityLabel = document.createElement("label");
    visibilityLabel.className = "layer-visibility";
    const visibility = document.createElement("input");
    visibility.type = "checkbox";
    visibility.checked = layer.visible;
    visibility.disabled = layer.locked;
    visibility.dataset.layerId = layer.id;
    visibility.dataset.layerControl = "visibility";
    visibility.setAttribute(
      "aria-label",
      (layer.visible ? t.hideLayerNamed : t.showLayerNamed).replace("{name}", name),
    );
    visibility.addEventListener("change", () => {
      onVisibility(layer.id, visibility.checked);
    });
    const visibilityText = document.createElement("span");
    visibilityText.textContent = layer.visible ? t.layerVisible : t.layerHidden;
    visibilityLabel.append(visibility, visibilityText);

    const actions = document.createElement("div");
    actions.className = "layer-actions";

    const lock = document.createElement("button");
    lock.type = "button";
    lock.textContent = layer.locked ? t.unlockLayer : t.lockLayer;
    lock.setAttribute("aria-label", (layer.locked ? t.unlockLayerNamed : t.lockLayerNamed).replace("{name}", name));
    lock.setAttribute("aria-pressed", String(layer.locked));
    lock.dataset.layerId = layer.id;
    lock.dataset.layerControl = "lock";
    lock.addEventListener("click", () => {
      onAction("layerLock", { layerId: layer.id, locked: !layer.locked }, layer.id, "lock");
    });

    const opacityLabel = document.createElement("label");
    opacityLabel.className = "layer-opacity";
    const opacityText = document.createElement("span");
    opacityText.textContent = t.opacity;
    const opacity = document.createElement("input");
    opacity.type = "range";
    opacity.min = "0";
    opacity.max = "100";
    opacity.step = "1";
    opacity.value = String(Math.round(layer.opacity * 100));
    opacity.disabled = layer.locked;
    opacity.setAttribute("aria-label", t.opacityForLayer.replace("{name}", name));
    opacity.dataset.layerId = layer.id;
    opacity.dataset.layerControl = "opacity";
    const opacityValue = document.createElement("output");
    opacityValue.value = `${opacity.value}%`;
    opacityValue.textContent = opacityValue.value;
    opacity.addEventListener("input", () => {
      opacityValue.value = `${opacity.value}%`;
      opacityValue.textContent = opacityValue.value;
    });
    opacity.addEventListener("change", () => {
      const nextOpacity = opacity.valueAsNumber / 100;
      if (nextOpacity !== layer.opacity)
        onAction("layerOpacity", { layerId: layer.id, opacity: nextOpacity }, layer.id, "opacity");
    });
    opacityLabel.append(opacityText, opacity, opacityValue);

    const blendLabel = document.createElement("label");
    if (options.blend) {
      blendLabel.className = "layer-blend";
      const caption = document.createElement("span");
      caption.textContent = options.blend.labels.label;
      const select = document.createElement("select");
      select.disabled = layer.locked || !options.blend.available;
      select.dataset.layerId = layer.id;
      select.dataset.layerControl = "blend";
      select.setAttribute("aria-label", options.blend.labels.forLayer.replace("{name}", name));
      const modes = ["normal", "multiply", "screen", "overlay"] as const;
      for (const mode of modes) {
        const option = document.createElement("option");
        option.value = mode;
        option.textContent = options.blend.labels[mode];
        select.append(option);
      }
      select.value = layer.blendMode ?? "normal";
      select.addEventListener("change", () => {
        const mode = modes.find((entry) => entry === select.value);
        if (!select.disabled && mode && mode !== (layer.blendMode ?? "normal"))
          onAction("layerBlend", { layerId: layer.id, blendMode: mode }, layer.id, "blend");
      });
      blendLabel.append(caption, select);
    }

    const reorder = document.createElement("div");
    reorder.className = "layer-reorder";
    const canMove = (targetIndex: number) => canMovePanelLayer(layers, index, targetIndex);
    for (const direction of ["up", "down"] as const) {
      const button = document.createElement("button");
      button.type = "button";
      const targetIndex = index + (direction === "up" ? 1 : -1);
      button.textContent = direction === "up" ? "↑" : "↓";
      button.disabled = !canMove(targetIndex);
      const label = (direction === "up" ? t.moveLayerUp : t.moveLayerDown).replace("{name}", name);
      button.setAttribute("aria-label", label);
      button.title = label;
      button.dataset.layerId = layer.id;
      button.dataset.layerControl = `move-${direction}`;
      button.addEventListener("click", () => {
        if (canMove(targetIndex))
          onAction("layerReorder", { layerId: layer.id, index: targetIndex }, layer.id, `move-${direction}`);
      });
      reorder.append(button);
    }

    const renameLabel = document.createElement("label");
    renameLabel.className = "layer-rename";
    const renameCaption = document.createElement("span");
    renameCaption.textContent = t.renameLayer;
    const renameInput = document.createElement("input");
    renameInput.type = "text";
    renameInput.maxLength = 64;
    renameInput.value = displayName(layer.name);
    renameInput.disabled = layer.locked;
    renameInput.setAttribute("aria-label", t.renameLayerNamed.replace("{name}", name));
    renameInput.dataset.layerId = layer.id;
    renameInput.dataset.layerControl = "rename";
    const renameSave = document.createElement("button");
    renameSave.type = "button";
    renameSave.textContent = t.saveLayerName;
    renameSave.disabled = layer.locked;
    renameSave.dataset.layerId = layer.id;
    renameSave.dataset.layerControl = "save-rename";
    renameSave.addEventListener("click", () => {
      onAction("layerRename", { layerId: layer.id, name: renameInput.value }, layer.id, "save-rename", "rename");
    });
    renameLabel.append(renameCaption, renameInput);

    const duplicate = document.createElement("button");
    duplicate.type = "button";
    duplicate.textContent = t.duplicateLayerNamed.replace("{name}", name);
    duplicate.disabled = !canDuplicatePanelLayer(layers, layer.id);
    duplicate.dataset.layerId = layer.id;
    duplicate.dataset.layerControl = "duplicate";
    duplicate.addEventListener("click", () => {
      if (canDuplicatePanelLayer(layers, layer.id)) onAction("layerDuplicate", { layerId: layer.id }, layer.id, "duplicate");
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = t.removeLayerNamed.replace("{name}", name);
    remove.disabled = !canRemovePanelLayer(layers, layer.id);
    remove.dataset.layerId = layer.id;
    remove.dataset.layerControl = "remove";
    const confirmation = document.createElement("div");
    confirmation.id = `remove-layer-${panelId}-${index}`;
    confirmation.setAttribute("role", "group");
    remove.setAttribute("aria-controls", confirmation.id);
    remove.setAttribute("aria-expanded", "false");
    confirmation.hidden = true;
    const question = document.createElement("p");
    question.id = `${confirmation.id}-question`;
    confirmation.setAttribute("aria-labelledby", question.id);
    question.textContent = t.removeLayerQuestion.replace("{name}", name);
    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.textContent = t.confirmRemoveLayer;
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = t.cancelRemoveLayer;
    remove.addEventListener("click", () => { confirmation.hidden = false; remove.setAttribute("aria-expanded", "true"); cancel.focus(); });
    cancel.addEventListener("click", () => { confirmation.hidden = true; remove.setAttribute("aria-expanded", "false"); remove.focus(); });
    confirm.addEventListener("click", () => {
      confirmation.hidden = true;
      remove.setAttribute("aria-expanded", "false");
      if (canRemovePanelLayer(layers, layer.id)) onAction("layerRemove", { layerId: layer.id }, layer.id, "select");
    });
    confirmation.append(question, cancel, confirm);
    actions.append(lock, opacityLabel);
    if (options.blend) actions.append(blendLabel);
    actions.append(reorder, renameLabel, renameSave, duplicate, remove, confirmation);
    item.append(handle, selectionLabel, visibilityLabel, actions);
    list.append(item);
  }
  const target = focusLayerId
    ? [...list.querySelectorAll<HTMLElement>("[data-layer-control]")].find(
        (control) => control.dataset.layerId === focusLayerId && control.dataset.layerControl === keepFocusControl,
      )
    : [...list.querySelectorAll<HTMLElement>("[data-layer-control]")].find(
        (control) => control.dataset.layerId === keepFocusId && control.dataset.layerControl === keepFocusControl,
      );
  if (target && !target.matches(":disabled")) {
    target.focus();
  } else if (keepFocusId) {
    // A move can reach an edge and disable its own button after rendering.
    const controls = [...list.querySelectorAll<HTMLElement>("[data-layer-control]")];
    const fallback = controls.find((control) => control.dataset.layerId === keepFocusId && control.dataset.layerControl === "select" && !control.matches(":disabled"))
      ?? controls.find((control) => control.dataset.layerId === keepFocusId && control.dataset.layerControl === "lock");
    fallback?.focus();
  }
}
