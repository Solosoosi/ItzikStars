// Tries the website in WebKit, the browser engine of every iPhone, with the screen of an iPhone.
// Not a real Safari, but it needs no Mac, so it can always run.
//   node tools/try-safari.mjs folder-for-pictures
// Uses the website in `dist` (made with `npm run build`). Needs playwright-core and its WebKit.
// GitHub runs this by itself, see .github/workflows/try-safari.yml

import { mkdirSync } from 'node:fs';
import * as playwright from 'playwright-core';
import { createGameServer } from '../server/app.ts';
import { serveFiles } from '../server/files.ts';

const folder = process.argv[2];
const engine = process.env.ENGINE || 'webkit';
const PORT = 3057;
const SITE = `http://localhost:${PORT}/`;
let failures = 0;

function check(what, ok, seen = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${seen === '' ? '' : `  (${String(seen)})`}`);
}

const until = (page, code, seconds) =>
  page.waitForFunction(code, undefined, { timeout: seconds * 1000, polling: 200 }).then(
    () => true,
    () => false,
  );

/** Everything that slides in has arrived. That takes a moment on a computer that draws without a graphics card. */
const arrived = (page) => until(page, () => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity), 20);

/** Buttons that stick out of the part of the page you can see. */
const outside = () =>
  [...document.querySelectorAll('.screen button, .screen input, .hud > button')]
    .filter((n) => {
      const b = n.getBoundingClientRect();
      return b.width && !n.closest('.cards, .maps, .rules, .teams') && (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > visualViewport.height + 1);
    })
    .map((n) => n.className)
    .join();

/** One thumb that goes down, moves and stays, or goes up again. Several can be down at once. */
const thumb = (page, id, kind, x, y) =>
  page.evaluate(
    ([id, kind, x, y]) => {
      const at = { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: id === 11, clientX: x, clientY: y };
      (document.elementFromPoint(x, y) ?? document.body).dispatchEvent(new PointerEvent(`pointer${kind}`, at));
    },
    [id, kind, x, y],
  );

async function tour(browser, shape, phone, brawler) {
  const context = await browser.newContext({ ...playwright.devices[phone], locale: 'en-US' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Thumbs that a script moves cannot be caught by the page.
  await page.addInitScript(() => {
    Element.prototype.setPointerCapture = () => {};
  });
  const picture = (name) => page.screenshot({ path: `${folder}/${shape}-${name}.jpg`, quality: 60, scale: 'css' });
  await page.goto(SITE);
  check(`${shape}: the game starts`, await until(page, () => document.body.dataset.ready, 90));
  await page.waitForTimeout(1000);
  await arrived(page);
  await picture('1-start');
  check(`${shape}: every button is on the screen`, (await page.evaluate(outside)) === '', await page.evaluate(outside));

  await page.tap('.tools .chip.words');
  check(`${shape}: Hebrew runs from right to left`, await until(page, () => document.documentElement.dir === 'rtl', 20));
  await arrived(page);
  check(`${shape}: every button is on the screen in Hebrew`, (await page.evaluate(outside)) === '', await page.evaluate(outside));

  await page.tap('.sign');
  check(`${shape}: the brawlers open`, await until(page, () => document.querySelector('.cards'), 20));
  await page.locator('.cards .card', { hasText: brawler }).first().tap();
  await page.waitForTimeout(1500);
  await picture('2-brawlers');
  await page.tap('.brawlers .decide .btn.ink');
  check(`${shape}: the training ground opens`, await until(page, () => document.querySelector('.hud.training'), 40));
  await page.waitForTimeout(2500);
  await picture('3-training');
  await page.tap('.exit');
  check(`${shape}: back to the brawlers without a question`, await until(page, () => document.querySelector('.brawlers'), 20));
  await page.tap('.brawlers .decide .btn.sun');
  await until(page, () => document.querySelector('.launch'), 20);

  await page.tap('.match-card');
  check(`${shape}: you can choose a map`, await until(page, () => document.querySelector('.matches .map-card:nth-child(2)'), 20));
  await page.tap('.kinds button:nth-child(2)');
  // The first card is a surprise, the second one is for drawing.
  await page.tap('.map-card:nth-child(4)');
  await picture('4-maps');
  check(`${shape}: every button is on the screen where you choose`, (await page.evaluate(outside)) === '', await page.evaluate(outside));
  await page.tap('.matches > .btn');
  await until(page, () => document.querySelector('.launch'), 20);

  // Draw a wall, zoom with two fingers, and then play on the new map.
  await page.tap('.match-card');
  await until(page, () => document.querySelector('.map-card.new'), 20);
  await page.tap('.map-card.new');
  check(`${shape}: the map maker opens`, await until(page, () => document.querySelector('.field-view canvas'), 20));
  await page.waitForTimeout(600);
  const undo = () => page.locator('.drawing .turns').first().isEnabled();
  const field = await page.locator('.field-view').boundingBox();
  const [middle, high] = [field.x + field.width / 2, field.y + field.height * 0.3];
  check(`${shape}: nothing is drawn yet`, !(await undo()));
  await thumb(page, 11, 'down', middle - 60, high);
  await thumb(page, 11, 'move', middle + 60, high);
  await thumb(page, 11, 'up', middle + 60, high);
  check(`${shape}: a finger draws`, await undo());
  const wide = () => page.evaluate(() => document.querySelector('.field-view canvas').getBoundingClientRect().width);
  const before = await wide();
  await thumb(page, 11, 'down', middle - 20, high);
  await thumb(page, 12, 'down', middle + 20, high);
  await thumb(page, 12, 'move', middle + 60, high);
  await thumb(page, 11, 'up', middle - 20, high);
  await thumb(page, 12, 'up', middle + 60, high);
  check(`${shape}: two fingers zoom`, (await wide()) > before * 1.5);
  await page.tap('.drawing .bar .chip:last-child');
  await page.waitForTimeout(400);
  await picture('5-draw');
  check(`${shape}: every button is on the screen while you draw`, (await page.evaluate(outside)) === '', await page.evaluate(outside));
  await page.tap('.drawing footer .sun');
  check(`${shape}: the new map is chosen`, await until(page, () => document.querySelector('.launch .where')?.textContent.includes('המפה שלי'), 20));

  await page.tap('.launch .btn.ink');
  check(`${shape}: a match starts`, await until(page, () => document.querySelector('.match'), 40));
  await page.waitForTimeout(6000);
  const { width: w, height: h } = page.viewportSize();
  await thumb(page, 11, 'down', w * 0.2, h * 0.75);
  await thumb(page, 11, 'move', w * 0.2, h * 0.75 - 45);
  check(`${shape}: the left thumb walks`, await until(page, () => document.querySelector('.walk.held'), 10));
  // Not on the button for the super.
  await thumb(page, 12, 'down', w * 0.88, h * 0.62);
  await thumb(page, 12, 'move', w * 0.88, h * 0.62 - 45);
  check(`${shape}: the right thumb aims at the same time`, await until(page, () => document.querySelector('.walk.held') && document.querySelector('.attack.held'), 10));
  await picture('6-aim');
  await thumb(page, 12, 'up', w * 0.88, h * 0.62 - 45);
  await page.waitForTimeout(2500);
  await thumb(page, 11, 'up', w * 0.2, h * 0.75 - 45);
  await picture('7-match');
  check(`${shape}: there is one button for a super and one for the gadget`, (await page.locator('.match .super').count()) === 1 && (await page.locator('.match .stick.gadget').count()) === 1);
  // Somebody who was just knocked out has to wait for a moment, so it tries more than once.
  // While it recharges, the button shows how many seconds are left.
  const left = () => page.evaluate(() => parseInt(document.querySelector('.stick.gadget b')?.textContent || '0', 10));
  const resting = await left();
  for (let i = 0; i < 12 && (await left()) === 0; i++) {
    const { x, y, width, height } = await page.locator('.stick.gadget').boundingBox();
    await thumb(page, 13, 'down', x + width / 2, y + height / 2);
    await thumb(page, 13, 'up', x + width / 2, y + height / 2);
    await page.waitForTimeout(1000);
  }
  check(`${shape}: a tap uses the gadget, and it recharges`, resting === 0 && (await left()) > 8, `${resting} -> ${await left()} s`);
  await picture('8-gadget');

  await page.tap('.exit');
  check(`${shape}: leaving asks first`, await until(page, () => document.querySelector('.window .btn.red'), 20));
  await page.tap('.window .btn.red');
  check(`${shape}: back home`, await until(page, () => document.querySelector('.home'), 30));
  check(`${shape}: nothing went wrong inside`, !errors.length, errors.join(' | '));
  await context.close();
}

mkdirSync(folder, { recursive: true });
const server = createGameServer(serveFiles(`${import.meta.dirname}/../dist`), {});
await new Promise((resolve) => server.http.listen(PORT, resolve));
const browser = await playwright[engine].launch({ executablePath: process.env.BROWSER || undefined });
console.log('     ', engine, browser.version());
for (const [shape, phone, brawler] of [['upright', 'iPhone 13', 'ים'], ['sideways', 'iPhone 13 landscape', 'ניצן']]) {
  try {
    await tour(browser, shape, phone, brawler);
  } catch (error) {
    check(`${shape}: the whole tour`, false, error);
  }
}
await browser.close();
await server.close();
console.log(failures ? `\n${failures} problems` : '\nEverything works.');
process.exit(failures ? 1 : 0);
