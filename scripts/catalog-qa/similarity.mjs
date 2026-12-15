// Token-set Jaccard similarity. This is a review aid, not a semantic classifier.
const stopWords = {
  sv: new Set(["en", "ett", "den", "det", "de", "som", "och", "i", "på", "med", "av", "till"]),
  en: new Set(["a", "an", "the", "that", "and", "in", "on", "with", "of", "to", "at"]),
};

function tokens(text, locale) {
  if (typeof text !== "string") return new Set();
  return new Set((text.normalize("NFC").toLocaleLowerCase(locale).match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((word) => !stopWords[locale].has(word)));
}

export function findSimilar(catalog, limit = 30) {
  if (!Array.isArray(catalog) || !Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    throw Error("Invalid similarity input");
  const pairs = [];
  for (const locale of ["sv", "en"]) {
    const sets = catalog.map((entry) => tokens(entry?.[locale], locale));
    for (let i = 0; i < sets.length; i++) {
      if (sets[i].size < 3) continue;
      for (let j = i + 1; j < sets.length; j++) {
        if (sets[j].size < 3) continue;
        const shared = [...sets[i]].filter((word) => sets[j].has(word)).length;
        const score = shared / (sets[i].size + sets[j].size - shared);
        if (shared >= 3 && score >= 0.65) {
          pairs.push({ locale, first: i, second: j, score, firstId: catalog[i]?.id, secondId: catalog[j]?.id });
        }
      }
    }
  }
  pairs.sort((a, b) => b.score - a.score || (a.locale < b.locale ? -1 : a.locale > b.locale ? 1 : 0) ||
    a.first - b.first || a.second - b.second);
  return { total: pairs.length, pairs: pairs.slice(0, limit) };
}
