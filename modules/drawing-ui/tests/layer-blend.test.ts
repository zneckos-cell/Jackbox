import assert from "node:assert/strict";
import { test } from "node:test";
import { renderLayerPanel, type LayerPanelLabels } from "../src/layer-panel.ts";
class ElementStub extends EventTarget {
  dataset: Record<string, string> = {};
  children: ElementStub[] = [];
  attributes: Record<string, string> = {};
  disabled = false;
  value = "";
  textContent = "";
  readonly tag: string;
  readonly ownerDocument: DocumentStub;
  constructor(tag: string, ownerDocument: DocumentStub) { super(); this.tag = tag; this.ownerDocument = ownerDocument; }
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
  append(...nodes: ElementStub[]) { this.children.push(...nodes); }
  replaceChildren(...nodes: ElementStub[]) { this.children = nodes; }
  matches() { return this.disabled; }
  focus() { this.ownerDocument.activeElement = this; }
  querySelectorAll(): ElementStub[] {
    return this.children.flatMap((node) => [
      ...(node.dataset.layerControl ? [node] : []), ...node.querySelectorAll(),
    ]);
  }
}
class DocumentStub {
  activeElement: ElementStub | null = null;
  createElement(tag: string) { return new ElementStub(tag, this); }
}
test("layer blend controls respect locks and availability and retain focus", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "HTMLElement");
  Object.defineProperty(globalThis, "HTMLElement", { value: ElementStub, configurable: true });
  try {
    const doc = new DocumentStub();
    const list = doc.createElement("ul");
    const labels = new Proxy({}, { get: (_, key) => String(key) }) as LayerPanelLabels;
    const actions: unknown[][] = [];
    const layers = [
      { id: "a", name: "A", visible: true, locked: false, opacity: 1, blendMode: "multiply" as const },
      { id: "b", name: "B", visible: true, locked: true, opacity: 1 },
    ];
    const options = {
      layers, activeLayerId: "a", labels, list: list as unknown as HTMLUListElement,
      addLayer: doc.createElement("button") as unknown as HTMLButtonElement,
      limitHint: doc.createElement("p") as unknown as HTMLElement,
      status: doc.createElement("p") as unknown as HTMLElement,
      displayName: (name: string) => name,
      onSelect() {}, onVisibility() {},
      onAction(...args: unknown[]) { actions.push(args); },
      blend: { available: true, labels: { label: "Mode", forLayer: "Mode {name}", normal: "Normal",
        multiply: "Multiply", screen: "Screen", overlay: "Overlay" } },
    };
    renderLayerPanel(options);
    const controls = list.querySelectorAll().filter((node) => node.dataset.layerControl === "blend");
    const a = controls.find((node) => node.dataset.layerId === "a");
    const b = controls.find((node) => node.dataset.layerId === "b");
    assert.ok(a && b);
    assert.equal(a.value, "multiply");
    assert.equal(a.attributes["aria-label"], "Mode A");
    assert.equal(b.disabled, true);
    a.value = "screen";
    a.dispatchEvent(new Event("change"));
    assert.deepEqual(actions, [["layerBlend", { layerId: "a", blendMode: "screen" }, "a", "blend"]]);
    b.value = "overlay";
    b.dispatchEvent(new Event("change"));
    a.value = "invalid";
    a.dispatchEvent(new Event("change"));
    assert.equal(actions.length, 1);
    a.focus();
    renderLayerPanel(options);
    assert.equal(doc.activeElement?.dataset.layerControl, "blend");
    renderLayerPanel({ ...options, blend: { ...options.blend, available: false } });
    assert.ok(list.querySelectorAll().filter((node) => node.dataset.layerControl === "blend").every((node) => node.disabled));
  } finally {
    if (previous) Object.defineProperty(globalThis, "HTMLElement", previous);
    else Reflect.deleteProperty(globalThis, "HTMLElement");
  }
});