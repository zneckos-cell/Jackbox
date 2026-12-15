export type LayerTransformValues = {
  center: { x: number; y: number };
  degrees: number;
  scale: number;
};

export const defaultLayerTransform: LayerTransformValues = {
  center: { x: 0.5, y: 0.5 }, degrees: 0, scale: 1,
};

export function parseLayerTransform(values: { x: string; y: string; degrees: string; scale: string }): LayerTransformValues | null {
  const number = (value: string) => value.trim() === "" ? Number.NaN : Number(value);
  const x = number(values.x), y = number(values.y);
  const degrees = number(values.degrees), scale = number(values.scale);
  if (![x, y, degrees, scale].every(Number.isFinite) ||
      x < 0 || x > 1 || y < 0 || y > 1 || degrees < -360 || degrees > 360 || scale < 0.01 || scale > 10) return null;
  return { center: { x, y }, degrees, scale };
}

// The host supplies labeled numeric inputs and owns visibility and document commits.
export function bindLayerTransformControls(options: {
  form: HTMLFormElement;
  x: HTMLInputElement;
  y: HTMLInputElement;
  degrees: HTMLInputElement;
  scale: HTMLInputElement;
  cancel: HTMLButtonElement;
  initial?: LayerTransformValues;
  onConfirm(values: LayerTransformValues): void;
  onCancel(): void;
}) {
  const { form, x, y, degrees, scale, cancel } = options;
  const inputs = [x, y, degrees, scale];
  function setValues(values: LayerTransformValues) {
    x.value = String(values.center.x);
    y.value = String(values.center.y);
    degrees.value = String(values.degrees);
    scale.value = String(values.scale);
    for (const input of inputs) input.removeAttribute("aria-invalid");
  }
  function submit(event: Event) {
    event.preventDefault();
    const values = parseLayerTransform({ x: x.value, y: y.value, degrees: degrees.value, scale: scale.value });
    for (const input of inputs) input.setAttribute("aria-invalid", String(!values));
    if (values) options.onConfirm(values);
    else x.focus();
  }
  function cancelClick() { options.onCancel(); }
  function changed(event: Event) {
    (event.currentTarget as HTMLInputElement).removeAttribute("aria-invalid");
  }
  setValues(options.initial ?? defaultLayerTransform);
  form.addEventListener("submit", submit);
  cancel.addEventListener("click", cancelClick);
  for (const input of inputs) input.addEventListener("input", changed);
  return {
    setValues,
    destroy() {
      form.removeEventListener("submit", submit);
      cancel.removeEventListener("click", cancelClick);
      for (const input of inputs) input.removeEventListener("input", changed);
    },
  };
}
