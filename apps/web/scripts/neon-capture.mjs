import { once } from 'node:events';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium } from 'playwright-core';
import { roomFixture } from '../../../shared/types/src/testing.ts';
import { startPreview } from '../dist/apps/web/src/preview.js';

const stage = process.argv[2];
const verifyOnly = process.argv.includes('--verify');
if (!['before', 'after'].includes(stage)) throw new Error('Use before or after');
const output = new URL(`../../../docs/design/verification/neon-arcade/${stage}/`, import.meta.url);
await mkdir(output, { recursive: true });
const room = roomFixture();
room.players[0].nickname = 'Robin';
room.players[1].nickname = 'Sam';
const api = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  const command = body ? JSON.parse(body) : {};
  const json = (value) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(value));
  if (req.url === '/guest') return json({ token: 'visual-fixture' });
  if (req.url === '/commands' && command.kind === 'createRoom') return json({ room, playerId: room.hostPlayerId });
  if (req.url?.startsWith('/rooms/')) return json(room);
  res.writeHead(404).end();
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');
process.env.JACKBOX_API_URL = `http://127.0.0.1:${api.address().port}`;
const { server, url } = await startPreview();
let browser;
try {
  browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chrome', headless: true });
  for (const [size, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844], ['landscape', 844, 390]]) {
    for (const locale of ['sv', 'en']) {
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const shot = (view) => verifyOnly ? undefined : page.screenshot({ path: new URL(`${view}-${locale}-${size}.png`, output).pathname.replace(/^\/(\w:)/, '$1'), fullPage: true });
      const noHorizontalOverflow = async () => {
        const dimensions = await page.evaluate(() => {
          const width = document.documentElement.clientWidth;
          return {
            width, content: document.documentElement.scrollWidth,
            overflow: [...document.querySelectorAll('body *')].filter((element) => {
              const rect = element.getBoundingClientRect();
              return rect.width && rect.right > width + 1;
            }).slice(0, 8).map((element) => `${element.tagName}.${element.className}`),
          };
        });
        assert.ok(dimensions.content <= dimensions.width, JSON.stringify({ size, locale, ...dimensions }));
      };
      await page.goto(`${url}play/${locale}`);
      await noHorizontalOverflow();
      await shot('entry');
      await page.locator('[name=name]').fill('Robin');
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => {
        const element = document.activeElement;
        return element && getComputedStyle(element).outlineStyle !== 'none';
      });
      assert.ok(focused, 'Keyboard focus must remain visible');
      await page.locator('button[value=create]').click();
      await page.locator('.room-banner').waitFor();
      await noHorizontalOverflow();
      await shot('lobby');
      room.players[1].nickname = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ123456';
      await page.reload();
      await page.locator('#players').getByText(room.players[1].nickname, { exact: true }).waitFor();
      await noHorizontalOverflow();
      room.players[1].nickname = 'Sam';
      await page.goto(`${url}studio/${locale}`);
      await page.locator('canvas').waitFor();
      await noHorizontalOverflow();
      await shot('studio');
      await context.close();
    }
  }
} finally {
  await browser?.close();
  server.close();
  api.close();
}
