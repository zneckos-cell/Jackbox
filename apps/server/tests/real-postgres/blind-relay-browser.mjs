import assert from "node:assert/strict";
import { createHash } from "node:crypto";

async function canvasHash(page) {
  const pixels = await page.locator("canvas").evaluate((canvas) => canvas.toDataURL());
  return createHash("sha256").update(pixels).digest("hex");
}

export async function testBlindRelay(browser, play) {
  const contexts = await Promise.all(Array.from({ length: 4 }, () => browser.newContext()));
  try {
    const pages = await Promise.all(contexts.map((context) => context.newPage()));
    const host = pages[0];
    await host.goto(play);
    await host.locator('[name="name"]').fill("Blind host");
    await host.getByRole("button", { name: "Create room" }).click();
    const code = new URL(await host.locator("#invite-link").inputValue(), play).searchParams.get("code");
    assert.ok(code);
    const settings = host.locator('form:has(select[name="gameKey"])');
    await settings.locator('[name="gameKey"]').selectOption("drawing-relay");
    await settings.locator('[name="mode"]').selectOption("blind");
    await settings.locator('[name="customPromptEnabled"]').check();
    await settings.getByRole("button", { name: "Save" }).click();
    for (let i = 1; i < pages.length; i++) {
      const page = pages[i];
      await page.goto(play);
      await page.locator('[name="name"]').fill(`Blind player ${i}`);
      await page.locator('[name="code"]').fill(code);
      await page.getByRole("button", { name: "Join", exact: true }).click();
    }
    for (const page of pages) {
      await page.goto(play);
      await page.getByRole("button", { name: "Ready", exact: true }).click();
    }
    for (const page of pages) {
      await page.goto(play);
      await page.getByRole("button", { name: "Confirm start" }).click();
    }
    for (const [i, page] of pages.entries()) {
      await page.goto(play);
      const form = page.locator('form:has([value="game-custom"])');
      await form.locator('[name="value"]').fill(`Secret drawing ${i}`);
      await form.locator('[value="game-custom"]').click();
    }
    let previous = [];
    for (let round = 0; round < pages.length; round++) {
      const saved = [];
      for (const [i, page] of pages.entries()) {
        await page.goto(play);
        await page.waitForURL("**/play/draw/en");
        await page.waitForFunction(() => !document.querySelector("#submit")?.disabled);
        if (round === 0) {
          assert.match(await page.locator("body").innerText(), new RegExp(`Secret drawing ${i}`));
        } else {
          assert.doesNotMatch(await page.locator("body").innerText(), /Secret drawing \d/);
          const pixels = await canvasHash(page);
          assert.equal(pixels, previous[(i + pages.length - 1) % pages.length], `round ${round + 1} rotation for player ${i}`);
          await page.locator("#modeSwitch").click();
          assert.ok(await page.locator('#layerList [data-layer-control="select"]:disabled').count());
        }
        await page.locator("canvas").click({ position: { x: 90 + i * 40, y: 90 + round * 40 } });
        await page.getByText("Saved", { exact: true }).waitFor();
        saved.push(await canvasHash(page));
        if (round === 1 && i === 0) {
          await page.reload();
          await page.waitForFunction(() => !document.querySelector("#submit")?.disabled);
          assert.equal(await canvasHash(page), saved.at(-1));
        }
        const submission = page.waitForResponse((response) => response.url().endsWith("/play/api/submit"), { timeout: 15000 });
        await page.locator("#submit").click();
        const response = await submission.catch(() => null);
        assert.ok(response, `no submission response in round ${round + 1} for player ${i}: ${await page.locator("body").innerText().then((text) => text.slice(-400))}`);
        assert.equal(response.status(), 200, `submission in round ${round + 1} for player ${i}`);
        await page.waitForURL(i === pages.length - 1 && round < pages.length - 1 ? "**/play/draw/en" : "**/play/en");
      }
      previous = saved;
    }
    await host.goto(play);
    const presentation = host.locator("[data-relay-presentation]");
    await presentation.waitFor();
    assert.equal(await presentation.locator("[data-relay-slide]").count(), 24);
    const slideAction = async (action) => {
      const response = host.waitForResponse((r) => r.url().endsWith("/play/api/relay-playback") && r.request().method() === "POST");
      await presentation.locator(`[data-slide-action="${action}"]`).click();
      assert.equal((await response).status(), 200);
    };
    await slideAction("toggle");
    await slideAction("toggle");
    await slideAction("next");
    const guest = pages[1];
    await guest.goto(play);
    await guest.locator('[data-relay-presentation][data-index="1"]').waitFor();
    assert.equal(await guest.locator('[data-slide-action="next"]').count(), 0);
    await slideAction("previous");
    await slideAction("replay");
    assert.match(await presentation.innerText(), /Secret drawing [0-3]/);
    const history = await presentation.textContent();
    for (let i = 0; i < 4; i++) assert.ok(history.includes(`Secret drawing ${i}`));
    await host.locator('[value="game-advance"]').click();
    await host.getByRole("heading", { name: /Game phase: Gallery/ }).waitFor({ timeout: 30000 });
    assert.equal(await host.locator("article").count(), 4);
    console.log("Four independent browser clients completed blind relay, rotation, reconnect, reveal and gallery");
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
}
