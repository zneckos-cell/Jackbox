import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Findings contain rule names and locations only. Never print matched values.
export function scanText(text) {
  const findings = [];
  const rules = [
    ["private-key", /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/g],
    ["secret-key", /\bsb_secret_[A-Za-z0-9_-]{20,}/g],
    ["database-credential", /postgres(?:ql)?:\/\/[^\s"'/:]+:[^\s"'@]+@/gi],
    ["server-secret-literal", /\b(?:JACKBOX_GUEST_SECRET|JACKBOX_ACCOUNT_DATABASE_URL|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY|DATABASE_URL)\b\s*[:=]\s*["'][^"'\s]{8,}["']/g],
    ["server-env-access", /\bprocess\.env\.(?:JACKBOX_GUEST_SECRET|JACKBOX_ACCOUNT_DATABASE_URL|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY|DATABASE_URL)\b/g],
  ];
  for (const [rule, pattern] of rules) {
    for (const match of text.matchAll(pattern)) findings.push({ rule, offset: match.index });
  }
  for (const match of text.matchAll(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g)) {
    try {
      const payload = JSON.parse(Buffer.from(match[0].split(".")[1], "base64url").toString("utf8"));
      if (payload.role === "service_role" || payload.role === "supabase_admin")
        findings.push({ rule: "privileged-jwt", offset: match.index });
    } catch { /* Not a valid JWT payload. */ }
  }
  return findings;
}

async function files(root) {
  const info = await stat(root);
  if (info.isFile()) return /\.(?:m?js|css|html|map)$/.test(root) ? [root] : [];
  if (!info.isDirectory()) return [];
  const result = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) result.push(...await files(path));
    else if (entry.isFile() && /\.(?:m?js|css|html|map)$/.test(entry.name)) result.push(path);
  }
  return result;
}

async function main() {
  let roots = process.argv.slice(2);
  if (roots.length === 1 && roots[0] === "--web") {
    const source = await readFile("apps/web/src/drawing-page.ts", "utf8");
    const names = [...source.matchAll(/new URL\("\.\/([^"]+\.js)", import\.meta\.url\)/g)].map((match) => match[1]);
    if (!names.length) throw Error("No web assets selected.");
    roots = [...new Set(names)].map((name) => `apps/web/dist/apps/web/src/${name}`);
    roots.push("apps/web/dist/modules/localization", "modules/drawing-engine/dist", "modules/drawing-ui/dist",
      "games/drawing-studio/dist", "shared/types/dist");
  }
  if (!roots.length) throw Error("Provide one or more browser asset directories.");
  let count = 0;
  let failures = 0;
  for (const root of roots) {
    const paths = await files(resolve(root));
    if (!paths.length) throw Error("An asset directory contained no supported files.");
    for (const path of paths) {
      count++;
      for (const finding of scanText(await readFile(path, "utf8"))) {
        console.error(`${relative(process.cwd(), path)}: ${finding.rule} at offset ${finding.offset}`);
        failures++;
      }
    }
  }
  console.log(`Scanned ${count} assets, ${failures} findings.`);
  if (failures) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => { console.error("Asset scan failed. Check input directories."); process.exitCode = 1; });
}
