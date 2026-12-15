import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { RoomSnapshot } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import { createMockMembershipFixture, type MockMembershipCredential } from "../src/testing/reconnect.ts";

const clientPage = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body>
  <label>Room code <input id="code"></label>
  <label>Nickname <input id="nickname"></label>
  <button id="join">Join</button>
  <button id="ready" disabled>Ready</button>
  <button id="confirm" disabled>Confirm start</button>
  <output id="state" data-player-id="" data-connected="false" data-consensus="false"></output>
  <ul id="players"></ul>
  <script>
    let current;
    const state = document.querySelector("#state");
    const players = document.querySelector("#players");
    async function post(path, body) {
      const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      return response.json();
    }
    function render(result) {
      current = result?.ok ? result : undefined;
      const me = current?.room.players.find(player => player.playerId === current.playerId);
      state.dataset.playerId = me?.playerId ?? "";
      state.dataset.connected = String(!!me?.connected);
      state.dataset.consensus = String(!!current?.hasStartConsensus);
      state.dataset.revision = String(current?.room.lobbyRevision ?? "");
      state.textContent = current?.ok ? "connected" : (result?.errorCode ?? "not joined");
      players.replaceChildren();
      for (const player of current?.room.players ?? []) {
        const row = document.createElement("li");
        row.dataset.playerId = player.playerId;
        row.dataset.ready = String(player.ready);
        row.dataset.confirmed = String(player.startConfirmed);
        row.textContent = player.nickname;
        players.append(row);
      }
      document.querySelector("#ready").disabled = me?.role !== "active";
      document.querySelector("#confirm").disabled = me?.role !== "active" || !current.room.players.filter(p => p.role === "active").every(p => p.ready);
    }
    async function refresh(resume = false) {
      const credential = sessionStorage.getItem("credential");
      if (!credential) return render(undefined);
      render(await post(resume ? "/resume" : "/state", { credential }));
    }
    window.refresh = refresh;
    document.querySelector("#join").addEventListener("click", async () => {
      const result = await post("/join", { code: document.querySelector("#code").value, nickname: document.querySelector("#nickname").value });
      if (result.ok) sessionStorage.setItem("credential", result.membership.credential);
      render(result.ok ? { ...result, playerId: result.membership.playerId, hasStartConsensus: false } : result);
    });
    async function command(kind, payload) {
      if (!current) return;
      const credential = sessionStorage.getItem("credential");
      render(await post("/command", { credential, kind, payload, expectedLobbyRevision: current.room.lobbyRevision }));
    }
    document.querySelector("#ready").addEventListener("click", () => {
      const me = current.room.players.find(player => player.playerId === current.playerId);
      command("setReady", { ready: !me.ready });
    });
    document.querySelector("#confirm").addEventListener("click", () => command("confirmStart", {}));
    window.addEventListener("load", () => refresh(true));
  </script>
</body></html>`;

test("two isolated browser clients share a mock lobby and reconnect with the same PlayerId", async (t) => {
  const fixtureRoom = roomFixture();
  const host = fixtureRoom.players.find((player) => player.playerId === fixtureRoom.hostPlayerId);
  assert.ok(host);
  const room = RoomSnapshot.parse({ ...fixtureRoom, players: [host] });
  const membership = createMockMembershipFixture(room);
  const hostSession = membership.credentialFor(room.hostPlayerId);
  assert.ok(hostSession);

  const server = createServer(async (request, response) => {
    response.setHeader("content-type", "application/json; charset=utf-8");
    try {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      if (request.method === "GET" && url.pathname === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(clientPage);
        return;
      }
      if (request.method !== "POST") return response.writeHead(404).end("{}");
      let raw = "";
      for await (const chunk of request) {
        raw += chunk;
        if (raw.length > 4096) return response.writeHead(413).end("{}");
      }
      const input = JSON.parse(raw) as Record<string, unknown>;
      let result: unknown;
      if (url.pathname === "/join") {
        result = membership.join(String(input.code ?? ""), String(input.nickname ?? ""));
      } else {
        const credential = String(input.credential ?? "") as MockMembershipCredential;
        if (url.pathname === "/state") result = membership.view(credential);
        else if (url.pathname === "/resume") result = membership.reconnect(credential);
        else if (url.pathname === "/disconnect") result = membership.disconnect(credential);
        else if (url.pathname === "/command") {
          const current = membership.snapshot();
          result = membership.command(credential, {
            schemaVersion: 1,
            commandId: crypto.randomUUID(),
            roomId: current.roomId,
            expectedLobbyRevision: input.expectedLobbyRevision,
            kind: input.kind,
            payload: input.payload,
          });
        } else return response.writeHead(404).end("{}");
      }
      response.writeHead(200).end(JSON.stringify(result));
    } catch {
      response.writeHead(400).end(JSON.stringify({ ok: false, errorCode: "invalid" }));
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/`;

  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  t.after(async () => {
    await hostContext.close();
    await guestContext.close();
  });
  await hostContext.addInitScript((credential) => sessionStorage.setItem("credential", credential), hostSession.credential);
  const hostPage = await hostContext.newPage();
  const guestPage = await guestContext.newPage();
  const pageErrors: string[] = [];
  hostPage.on("pageerror", (error) => pageErrors.push(error.message));
  guestPage.on("pageerror", (error) => pageErrors.push(error.message));

  await hostPage.goto(url);
  await hostPage.waitForFunction((id) => document.querySelector("#state")?.getAttribute("data-player-id") === id, room.hostPlayerId);
  await guestPage.goto(url);
  await guestPage.locator("#code").fill(room.code);
  await guestPage.locator("#nickname").fill("Mira");
  await guestPage.locator("#join").click();
  await guestPage.waitForFunction(() => !!document.querySelector("#state")?.getAttribute("data-player-id"));
  const guestPlayerId = await guestPage.locator("#state").getAttribute("data-player-id");
  assert.ok(guestPlayerId);
  assert.notEqual(guestPlayerId, room.hostPlayerId);
  await hostPage.evaluate(() => (window as typeof window & { refresh: () => Promise<void> }).refresh());
  assert.equal(await hostPage.locator("#players li").count(), 2);

  async function commitCommand(page: typeof hostPage, selector: "#ready" | "#confirm") {
    const previousRevision = Number(await page.locator("#state").getAttribute("data-revision"));
    await page.locator(selector).click();
    await page.waitForFunction(
      (revision) => Number(document.querySelector("#state")?.getAttribute("data-revision")) > revision,
      previousRevision,
    );
  }

  await commitCommand(hostPage, "#ready");
  await guestPage.evaluate(() => (window as typeof window & { refresh: () => Promise<void> }).refresh());
  await commitCommand(guestPage, "#ready");
  await hostPage.evaluate(() => (window as typeof window & { refresh: () => Promise<void> }).refresh());
  await guestPage.evaluate(() => (window as typeof window & { refresh: () => Promise<void> }).refresh());
  assert.equal(await hostPage.locator("#confirm").isEnabled(), true);
  assert.equal(await guestPage.locator("#confirm").isEnabled(), true);
  await commitCommand(guestPage, "#confirm");
  await hostPage.evaluate(() => (window as typeof window & { refresh: () => Promise<void> }).refresh());
  await commitCommand(hostPage, "#confirm");
  await hostPage.waitForFunction(() => document.querySelector("#state")?.getAttribute("data-consensus") === "true");

  const credential = await guestPage.evaluate(() => sessionStorage.getItem("credential"));
  assert.ok(credential);
  await guestPage.evaluate(async () => {
    const value = sessionStorage.getItem("credential");
    await fetch("/disconnect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ credential: value }) });
  });
  await guestPage.reload();
  await guestPage.waitForFunction((id) => document.querySelector("#state")?.getAttribute("data-player-id") === id && document.querySelector("#state")?.getAttribute("data-connected") === "true", guestPlayerId);
  assert.equal(await guestPage.locator("#players li").count(), 2);
  assert.equal(await guestPage.evaluate(() => sessionStorage.getItem("credential")), credential);
  assert.deepEqual(pageErrors, []);
});
