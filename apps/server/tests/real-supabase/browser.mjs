import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { chromium } from "playwright-core";

const mail = new URL(process.env.JACKBOX_REAL_MAIL_URL ?? "");
const auth = new URL(process.env.JACKBOX_REAL_AUTH_URL ?? "");
const db = new URL(process.env.JACKBOX_REAL_DB_URL ?? "");
if (mail.hostname !== "127.0.0.1" || auth.hostname !== "127.0.0.1" || db.hostname !== "127.0.0.1" || db.search)
  throw Error("localEndpointsRequired");
const pool = new Pool({ connectionString: db.href });
const email = `jackbox-browser-${randomUUID()}@example.test`;
const password = `Test-${randomUUID()}!`;
let browser;
let stage = "start";
try {
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:4173/accounts/en");
  stage = "signup";
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByText("If registration succeeded, you can verify your email.").waitFor();
  stage = "mail";
  let link;
  for (let attempt = 0; attempt < 40 && !link; attempt++) {
    const list = await (await fetch(`${mail.origin}/api/v1/messages?limit=100`)).json();
    const message = list.messages.find((m) => m.To?.some((to) => to.Address?.toLowerCase() === email));
    if (message) {
      const detail = await (await fetch(`${mail.origin}/api/v1/message/${encodeURIComponent(message.ID)}`)).json();
      const links = `${detail.HTML ?? ""} ${detail.Text ?? ""}`.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
      link = links.map((value) => value.replaceAll("&amp;", "&")).find((value) => value.startsWith(`${auth.origin}/auth/v1/verify?`));
    }
    if (!link) await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!link) throw Error("mailMissing");
  stage = "verification";
  await page.goto(link);
  await page.getByText(/Email verified\.|E-postadressen har verifierats\./).waitFor();
  stage = "login";
  await page.goto("http://127.0.0.1:4173/accounts/en");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Signed in", { exact: true }).waitFor();
  stage = "profile";
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await page.getByLabel("Nickname (optional)").fill("Browser test");
  await page.getByRole("button", { name: "Save settings" }).click();
  await page.getByText("Settings saved.").waitFor();
  console.log("Local Supabase Edge registration, email verification, login and profile passed.");
} catch {
  console.error(`Local Supabase browser test failed at ${stage}.`);
  process.exitCode = 1;
} finally {
  await browser?.close();
  try { await pool.query("delete from auth.users where email = $1", [email]); }
  finally { await pool.end(); }
}
