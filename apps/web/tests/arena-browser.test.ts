import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { chromium } from "playwright-core";
import { roomFixture } from "@jackbox/types/testing";
import { startPreview } from "../src/preview.ts";

test("arena broadcasts only accepted reactions and shows votes across clients", async t => {
  const room = roomFixture();
  const host = room.players[0];
  assert.ok(host);
  const roster = Array.from({length:12},(_,i) => i === 0 ? host : {...host, playerId:randomUUID() as typeof host.playerId, nickname:`Guest ${i}`,isHost:false});
  room.players = roster.slice(0,3);
  const sessionId = randomUUID();
  const drawingId = randomUUID();
  const deadlineMs = Date.now()+60000;
  let reveal = false;
  let awardDeadline = 0;
  let results: "roundResults" | "finalResults" | "awards" | "gallery" | undefined;
  let tie = false;
  let reacted = false;
  let voted = false;
  let guests = 0;
  const api = createServer(async (req,res) => {
    let raw = "";
    for await (const chunk of req) raw += String(chunk);
    const input = raw ? JSON.parse(raw) : {};
    const json = (value:unknown) => res.writeHead(200,{"content-type":"application/json"}).end(JSON.stringify(value));
    if (req.url === "/guest") return json({token:`guest${++guests}`});
    const first = req.headers.authorization === "Bearer guest1";
    const phaseKey = results ?? (reveal ? "reveal" : "voting");
    const phaseRevision = reveal ? 2 : 1;
    const snapshot = {...room,activeSessionSummary:{sessionId,phaseKey,phaseRevision}};
    if (req.url === "/commands") {
      if (input.kind === "createRoom") return json({room:snapshot,playerId:roster[first ? 0 : 1]?.playerId});
      if (input.kind === "vote") voted = input.payload.rating === 8;
      if (input.kind === "toggleReaction") reacted = !reacted;
      return json({schemaVersion:1,commandId:input.commandId,ok:true,latestRevision:1});
    }
    if (req.url?.startsWith("/rooms/")) return json(snapshot);
    if (req.url?.startsWith("/images/")) return res.writeHead(200,{"content-type":"image/png"}).end(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=","base64"));
    if (results === "awards" && req.url?.startsWith("/sessions/")) {
      const presentation = [
        {scope:"player",awardType:"player-laugh",subjectIds:[host.playerId],value:12},
        {scope:"image",awardType:"image-masterpiece",subjectIds:[host.playerId],value:9.5},
        {scope:"player",awardType:"player-creative",subjectIds:room.players.map(p=>p.playerId),value:4},
      ];
      return json({schemaVersion:1,roomId:room.roomId,sessionId,gameKey:"draw-and-vote",phaseRevision,serverTimeMs:Date.now(),
        clock:{paused:false,deadlineMs:awardDeadline},ownPermissions:[],phase:{phaseKey,presentation}});
    }
    if(results==="gallery" && req.url?.startsWith("/sessions/")){
      const entries=room.players.map(({playerId},i)=>({drawingId:playerId,imageRef:playerId,authorId:playerId,prompt:"Picture "+i,score:{sum:9,count:1},reactions:[]}));
      return json({schemaVersion:1,roomId:room.roomId,sessionId,gameKey:"draw-and-vote",phaseRevision,serverTimeMs:Date.now(),
        clock:{paused:false,deadlineMs:null},ownPermissions:[],phase:{phaseKey,presentation:{entries,page:0,pageCount:1}}});
    }
    if (results && req.url?.startsWith("/sessions/")) {
      const entries = room.players.map(({playerId},i) => {
        const rank = tie && i === 1 ? 1 : i+1;
        const missing = tie && i === 3;
        const points = missing ? 0 : (20-rank)/2;
        const ref = missing ? null : playerId;
        return {playerId,rank,points,...(results === "roundResults" ? {drawingId:ref,imageRef:ref,
          score:missing ? null : {sum:points*2,count:2}} : {})};
      });
      return json({schemaVersion:1,roomId:room.roomId,sessionId,gameKey:"draw-and-vote",phaseRevision,serverTimeMs:Date.now(),
        clock:{paused:false,deadlineMs:null},ownPermissions:[],phase:{phaseKey,presentation:{entries,...(results==="roundResults"?{round:1}:{})}}});
    }
    if (req.url?.startsWith("/sessions/")) return json({schemaVersion:1,roomId:room.roomId,sessionId,gameKey:"draw-and-vote",phaseRevision,serverTimeMs:Date.now(),
      clock:{paused:false,deadlineMs},ownPermissions:[],phase:{phaseKey,drawingId,imageRef:drawingId,prompt:"Race",
      canReact:true,reactions:[{type:"heart",count:reacted?1:0}],ownReactions:first && reacted?["heart"]:[],
      ...(reveal ? {authorId:roster[2]?.playerId,score:{sum:8,count:1}} : {canVote:!first || !voted})}});
    res.writeHead(404).end();
  });
  api.listen(0,"127.0.0.1");
  await once(api,"listening");
  const address = api.address();
  assert.ok(address && typeof address !== "string");
  const previous = process.env.JACKBOX_API_URL;
  process.env.JACKBOX_API_URL = `http://127.0.0.1:${address.port}`;
  t.after(()=>{api.close();if(previous===undefined)delete process.env.JACKBOX_API_URL;else process.env.JACKBOX_API_URL=previous;});
  const {server,url} = await startPreview();
  t.after(()=>server.close());
  const browser = await chromium.launch({channel:process.platform==="win32"?"msedge":"chrome",headless:true});
  t.after(()=>browser.close());
  const a = await browser.newPage();
  const b = await browser.newPage();
  for(const page of [a,b]) {
    page.setDefaultTimeout(6000);
    await page.goto(new URL("/play/en",url).href);
    await page.locator('[name="name"]').fill("Robin");
    await page.getByRole("button",{name:"Create room"}).click();
    assert.equal(await page.locator(".audience img").count(),3,await page.locator("body").innerText());
  }
  await a.getByRole("button",{name:"Rate 8",exact:true}).click();
  await b.locator(".audience b:visible").waitFor();
  assert.ok(voted);
  await a.locator('[value="game-reaction"]').click();
  await Promise.all([a,b].map(page=>page.locator(".flying-reaction").waitFor()));
  assert.ok(reacted);
  await a.locator('[value="game-reaction"]').click();
  await b.locator(".cheers small").filter({hasText:"0"}).waitFor();
  await b.locator(".flying-reaction").waitFor({state:"detached"});
  for(let size=4;size<=12;size++) {
    room.players = roster.slice(0,size);
    await b.reload();
    assert.equal(await b.locator(".audience img").count(),size);
    assert.equal(await b.locator(".score-keys button").count(),10);
  }
  assert.equal(await b.locator(".flying-reaction").count(),0);
  for(const width of [390,1280,1920]){
    await b.setViewportSize({width,height:900});
    assert.ok(await b.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  }
  reveal = true;
  await b.locator(".winner").waitFor();
  assert.match(await b.locator(".winner").innerText(),/Guest 2.*8/);
  assert.ok(await b.locator(".arena-confetti").count());
  await a.goto("about:blank");
  results = "roundResults";
  for(let size=3;size<=12;size++) {
    room.players = roster.slice(0,size);
    await b.reload();
    assert.equal(await b.locator(".podium .placing").count(),3,await b.locator("body").innerText());
    assert.equal(await b.locator(".standings .placing").count(),size-3);
    assert.equal(await b.locator(".prize-art").count(),size);
    if(size===3) {
      await b.locator(".arena-confetti").first().waitFor({state:"attached"});
      await b.locator(".podium [data-points]").first().filter({hasText:"9.5"}).waitFor();
    }
  }
  for(const width of [1550,390]) {
    await b.setViewportSize({width,height:900});
    assert.ok(await b.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    for(const entry of [b.locator(".prize-art").first(),b.locator(".prize-art").last()]) {
      await entry.click();
      const zoom = b.getByRole("dialog");
      await zoom.waitFor();
      assert.equal(await zoom.locator("img").evaluate((img:HTMLImageElement)=>img.src),await entry.locator("img").evaluate((img:HTMLImageElement)=>img.src));
      await b.keyboard.press("Escape");
      await zoom.waitFor({state:"hidden"});
    }
  }
  tie = true;
  await b.reload();
  assert.equal(await b.locator('.podium [data-rank="1"]').count(),2);
  assert.equal(await b.locator(".no-art").count(),1);
  results = "finalResults";
  await b.reload();
  assert.equal(await b.locator(".placing").count(),12);
  assert.equal(await b.locator(".prize-art").count(),0);
  awardDeadline = Date.now()+15000;
  results = "awards";
  await b.setViewportSize({width:1550,height:900});
  await b.reload();
  await b.locator(".gala-stage .gala-cup").waitFor();
  await b.locator(".gala-grid .awarded").first().waitFor();
  await b.locator(".gala-skip").click();
  await b.reload();
  await b.locator(".gala-stage").waitFor({state:"hidden",timeout:10000});
  assert.equal(await b.locator(".gala-grid .awarded").count(),3);
  assert.equal(await b.locator(".gala-grid .gala-card:visible").count(),3);
  assert.match(await b.locator(".gala-card").nth(1).innerText(),/Robin/);
  await b.emulateMedia({reducedMotion:"reduce"});
  for(let size=3;size<=12;size++) {
    room.players = roster.slice(0,size);
    await b.setViewportSize({width:size%2 ? 1550 : 390,height:900});
    await b.reload();
    assert.equal(await b.locator(".gala-stage:visible").count(),0);
    assert.equal(await b.locator(".gala-card").last().locator("img").count(),size);
    assert.ok(await b.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  }

  results="gallery";
  for(let size=3;size<=12;size++){
    room.players=roster.slice(0,size);
    await b.setViewportSize({width:size%2?1550:390,height:900});
    await b.reload();
    assert.equal(await b.locator(".art-tile:visible").count(),Math.min(size,6));
    assert.ok(await b.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  }
  await a.goto(new URL("/play/en",url).href);
  for(const page of [a,b]) await page.locator(".art-open").first().click({timeout:4000});
  assert.equal(await b.locator("[data-feedback]").count(),room.settings.reactionTypes.length);
  assert.ok(await a.locator("[data-feedback]").first().isDisabled());
  await b.locator("[data-feedback]").first().click();
  for(const page of [a,b]) await page.locator('[data-feedback] span:text-is("1")').first().waitFor({timeout:5000});
  await b.keyboard.press("ArrowRight");
  assert.equal(await b.locator(".art-focus").innerText(),"Picture 1");
  await b.keyboard.press("Escape");
  assert.equal(await b.locator(".art-award").count(),1);
  await b.bringToFront();
  await b.locator("[data-forward]").click();
  await b.locator("[data-show]").click();
  await b.locator(".art-focus").getByText("Picture 7").waitFor({timeout:7000});
});
