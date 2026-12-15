import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { findSimilar } from "./similarity.mjs";

const categories = new Set(["easy", "absurd", "situations", "fantasy", "games", "kids", "adult"]);
const normalize = (value) => value.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("en");
// These words only prioritize human review. They cannot establish suitability.
const reviewWords = /(?<![\p{L}\p{N}])(?:alcohol|beer|wine|drunk|blood|weapon|sword|gun|death|knife|öl|vin|berusad|blod|vapen|svärd|död|kniv)(?![\p{L}\p{N}])/iu;

export function auditCatalog(catalog) {
  const findings = [];
  const review = [];
  const report = (index, id, code, field) => findings.push({ index, id, code, field });
  if (!Array.isArray(catalog)) {
    report(null, null, "catalog-not-array", null);
    return { findings, review };
  }
  const seen = new Map(["id", "sv", "en"].map((key) => [key, new Map()]));
  for (const [index, raw] of catalog.entries()) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      report(index, null, "entry-not-object", null);
      continue;
    }
    const id = typeof raw.id === "string" ? raw.id : null;
    if (!id || !/^[a-z0-9-]{1,64}$/.test(id)) report(index, id, "invalid-id", "id");
    for (const key of ["id", "sv", "en"]) {
      const value = raw[key];
      if (typeof value !== "string" || !value.trim() || value.length > 200) {
        report(index, id, "invalid-text", key);
        continue;
      }
      if (value !== value.trim() || /\s{2,}/u.test(value) ||
          [...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127))
        report(index, id, "text-whitespace-or-control", key);
      const normalized = normalize(value);
      const previous = seen.get(key).get(normalized);
      if (previous !== undefined) report(index, id, `duplicate-of-${previous}`, key);
      else seen.get(key).set(normalized, index);
    }
    if (!Array.isArray(raw.categories) || !raw.categories.length || raw.categories.length > 16 ||
        raw.categories.some((category) => !categories.has(category)) ||
        new Set(raw.categories).size !== raw.categories.length) {
      report(index, id, "invalid-categories", "categories");
    }
    const adultCategory = Array.isArray(raw.categories) && raw.categories.includes("adult");
    if (typeof raw.adult !== "boolean" || raw.adult !== adultCategory ||
        (raw.adult && raw.categories?.includes?.("kids")))
      report(index, id, "adult-category-mismatch", "adult");
    const text = `${typeof raw.sv === "string" ? raw.sv : ""} ${typeof raw.en === "string" ? raw.en : ""}`;
    const reasons = ["language-and-suitability"];
    if (reviewWords.test(text)) reasons.push("content-word");
    if (typeof raw.sv === "string" && typeof raw.en === "string" && normalize(raw.sv) === normalize(raw.en))
      reasons.push("identical-translations");
    review.push({ index, id, sv: raw.sv, en: raw.en, adult: raw.adult, reasons });
  }
  return { findings, review };
}

async function main() {
  const catalog = JSON.parse(await readFile(resolve("apps/server/catalog.json"), "utf8"));
  const { findings, review } = auditCatalog(catalog);
  if (process.argv.includes("--similar")) {
    console.log(JSON.stringify({ warning: "Review suggestions only. Token overlap cannot determine meaning.",
      ...findSimilar(catalog) }, null, 2));
  } else if (process.argv.includes("--review")) {
    for (const item of review) console.log(JSON.stringify(item));
  } else {
    console.log(JSON.stringify({ entries: review.length, findings,
      prioritized: review.filter((item) => item.reasons.length > 1).map(({ index, id, reasons }) => ({ index, id, reasons })) }, null, 2));
  }
  if (findings.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
