export type PanelLayer = { id: string; name: string; visible: boolean; locked: boolean; opacity: number };
export type LayerPanelLabels = Record<"layerLimit" | "activeLayerNamed" | "activeLayerHidden" | "layerVisible" | "layerHidden" | "hideLayerNamed" | "showLayerNamed" | "unlockLayer" | "lockLayer" | "unlockLayerNamed" | "lockLayerNamed" | "opacity" | "opacityForLayer" | "moveLayerUp" | "moveLayerDown" | "renameLayer" | "renameLayerNamed" | "saveLayerName", string>;
export type LayerPanelAction = "layerLock" | "layerOpacity" | "layerReorder" | "layerRename";
const panelIds = new WeakMap<HTMLUListElement, number>();
let nextPanelId = 0;
export function canMovePanelLayer(layers: readonly PanelLayer[], index: number, target: number) {
  if (!Number.isInteger(index) || !Number.isInteger(target) || index < 0 || target < 0 ||
      index >= layers.length || target >= layers.length || index === target) return false;
  return !layers.slice(Math.min(index, target), Math.max(index, target) + 1).some((layer) => layer.locked);
}
export type LayerPanelOptions = {
  layers: readonly PanelLayer[];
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
  const atLimit = layers.length >= 20;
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
  for (const { layer, index } of layers
    .map((layer, index) => ({ layer, index }))
    .reverse()) {
    const name = displayName(layer.name);
    const item = document.createElement("li");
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

    actions.append(lock, opacityLabel, reorder, renameLabel, renameSave);
    item.append(selectionLabel, visibilityLabel, actions);
    list.append(item);
  }
  const target = focusLayerId
    ? [...list.querySelectorAll<HTMLElement>("[data-layer-control]")].find(
        (control) => control.dataset.layerId === focusLayerId && control.dataset.layerControl === keepFocusControl,
      )
    : [...list.querySelectorAll<HTMLElement>("[data-layer-control]")].find(
        (control) => control.dataset.layerId === keepFocusId && control.dataset.layerControl === keepFocusControl,
      );
  target?.focus();
}

