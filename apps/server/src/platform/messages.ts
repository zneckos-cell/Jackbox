import type { Dictionary, Locale } from "@jackbox/types";

const messages: Dictionary<"drawing"> = {
  sv: { drawing: "Ritning" },
  en: { drawing: "Drawing" },
};

export function drawingLabel(locale: Locale) {
  return messages[locale].drawing;
}
