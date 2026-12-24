// Tries playing with friends without a server, over the real internet: two browsers, the real
// meeting point, one room and one match.
//   SITE=https://... node tools/try-friends.mjs folder-for-pictures
// Without SITE it uses the website in `dist` (made with `VITE_PAGES=1 VITE_NO_SERVER=1 npm run build`).
// A website that knows a game server uses that one, and then the end of the test is different.
// Needs playwright-core and Chrome. GitHub runs this by itself, see .github/workflows/try-friends.yml

import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createGameServer } from '../server/app.ts';
import { serveFiles } from '../server/files.ts';
import { PATHFINDERS, SERVER } from '../shared/config.ts';

const folder = process.argv[2];
const PORT = 3056;
let failures = 0;

function check(what, ok, seen = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${seen === '' ? '' : `  (${String(seen)})`}`);
}

mkdirSync(folder, { recursive: true });
let site = process.env.SITE || '';
let server = null;
if (!site) {
  server = createGameServer(serveFiles(`${import.meta.dirname}/../dist`), {});
  await new Promise((resolve) => server.http.listen(PORT, resolve));
  site = `http://localhost:${PORT}/`;
}
console.log('     ', site);

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, channel: process.env.CHROME ? undefined : 'chrome' });
const until = (page, code, seconds, value) =>
  page.waitForFunction(code, value, { timeout: seconds * 1000, polling: 200 }).then(
    () => true,
    () => false,
  );
const tap = (page, selector, text) => page.locator(selector, text ? { hasText: text } : {}).first().click();
const people = (number) => [(n) => document.querySelectorAll('.lobby .seat:not(.free), .lobby li.spot .who').length === n, 30, number];

/** Everything that happened between the two, for when something fails. */
const letters = [];

async function open(name, address = site) {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, locale: 'en-US' });
  const page = await context.newPage();
  page.on('pageerror', (error) => check(`${name} sees no error`, false, error.message));
  // What they tell each other through the meeting point. Without addresses, this log is public.
  page.on('websocket', (socket) => {
    const note = (way) => ({ payload }) => {
      try {
        const { type, payload: inside } = JSON.parse(String(payload));
        if (type !== 'HEARTBEAT') letters.push(`${name} ${way} ${type} ${/ typ (\w+)/.exec(inside?.candidate?.candidate ?? '')?.[1] ?? ''}`.trim());
      } catch {}
    };
    letters.push(`${name} opens a line to ${new URL(socket.url()).host}`);
    socket.on('framesent', note('->'));
    socket.on('framereceived', note('<-'));
    socket.on('close', () => letters.push(`${name} closes the line`));
  });
  // And how the direct line is doing.
  page.on('console', (message) => message.text().startsWith('line:') && letters.push(`${name} ${message.text()}`));
  await page.addInitScript(() => {
    const Real = RTCPeerConnection;
    window.RTCPeerConnection = class extends Real {
      constructor(...all) {
        super(...all);
        for (const what of ['iceConnectionState', 'connectionState']) this.addEventListener(what.toLowerCase() + 'change', () => console.log('line:', what, this[what]));
        this.addEventListener('icecandidateerror', (e) => console.log('line: helper', e.url, e.errorCode, e.errorText));
      }
    };
  });
  await page.addInitScript((n) => {
    if (!localStorage.getItem('itzikstars')) localStorage.setItem('itzikstars', JSON.stringify({ name: n, quality: 'low', language: 'en' }));
  }, name);
  await page.goto(address);
  check(`${name} opens the game`, await until(page, () => document.body.dataset.ready, 60));
  return page;
}

try {
  const dana = await open('Dana');

  // Which ways lead out of this network? `host` is the device itself, `srflx` its address on the
  // internet, `relay` a helper that passes everything on.
  const more = process.env.HELPERS ? JSON.parse(process.env.HELPERS) : [];
  for (const helper of [...PATHFINDERS, ...more]) {
    const kinds = await dana.evaluate(async (iceServers) => {
      const line = new RTCPeerConnection({ iceServers });
      const found = new Set();
      line.onicecandidate = ({ candidate }) => candidate?.type && found.add(candidate.type);
      line.createDataChannel('x');
      await line.setLocalDescription();
      await new Promise((resolve) => setTimeout(resolve, 8000));
      line.close();
      return [...found].join(', ');
    }, [helper]);
    const wanted = helper.username ? 'relay' : 'srflx';
    // Helpers for strange networks belong to other people, so this is only worth a note.
    console.log(`${kinds.includes(wanted) ? 'ok  ' : 'NOTE'} ${helper.urls[0]} ${kinds.includes(wanted) ? 'helps' : 'does not help'}  (${kinds})`);
  }

  await tap(dana, '.ways .btn', 'Play with friends');
  await tap(dana, '.window .btn', 'Make a room');
  // A free server that is asleep needs up to a minute.
  check('a room opens', await until(dana, () => document.querySelector('.lobby'), 100));
  const code = await dana.locator('.room-code bdi').textContent();

  const omer = await open('Omer', `${site}#${code}`);
  check('the invite is shown', await until(omer, () => document.querySelector('.window')?.textContent.includes('You are invited'), 10));
  const began = Date.now();
  await tap(omer, '.window .btn', 'Join');
  const joined = await until(omer, ...people(2));
  check('the friend is in the room', joined, `${Date.now() - began} ms`);
  console.log(letters.map((letter) => `        ${letter}`).join('\n'));
  check('the one who made the room sees the friend', await until(dana, ...people(2)));
  await omer.screenshot({ path: `${folder}/1-room.png` });

  const inMatch = () => document.querySelector('.match') && !document.querySelector('.versus');
  await tap(dana, '.pad .btn', 'Ready!');
  check('the friend sees who is ready', await until(omer, () => document.querySelector('.pad .note'), 10), await omer.locator('.pad').textContent());
  check('nothing starts before everybody is ready', !(await omer.evaluate(() => document.querySelector('.match, .versus'))));
  await tap(omer, '.pad .btn', 'Ready!');
  check('both are in the match', (await until(dana, inMatch, 20)) && (await until(omer, inMatch, 20)));
  await omer.waitForTimeout(4000);
  await omer.keyboard.down('w');
  await omer.waitForTimeout(1500);
  await omer.keyboard.up('w');
  await omer.screenshot({ path: `${folder}/2-match.png` });

  await omer.reload();
  check('after loading the page again the friend is back in the match', await until(omer, inMatch, 40));
  await tap(dana, '.round.exit');
  await tap(dana, '.window .btn', 'Leave');
  check('whoever leaves the match is back in the same room', await until(dana, (n) => document.querySelector('.room-code bdi')?.textContent === n, 10, code));
  check('and sees that the friend still plays', await until(dana, () => document.querySelector('.pad .note')?.textContent.includes('Omer'), 10));
  await dana.screenshot({ path: `${folder}/3-back.png` });
  await dana.context().close();
  if (SERVER && letters.some((letter) => letter.endsWith(`opens a line to ${new URL(SERVER).host}`))) {
    console.log('      They played on the server.');
    await omer.waitForTimeout(8000);
    check('the match goes on when the one who made the room leaves', await omer.evaluate(() => Boolean(document.querySelector('.match')) && !document.body.innerText.includes('Reconnecting')));
    await browser.close();
    await server?.close();
    console.log(failures ? `\n${failures} problems` : '\nEverything works.');
    process.exit(failures ? 1 : 0);
  }
  // The owner may only have loaded the page again, so friends wait almost a minute and a half.
  check('the friend waits when the owner is gone', await until(omer, () => document.body.innerText.includes('Reconnecting'), 20));
  check('the match ends when the owner does not come back', await until(omer, () => document.querySelector('.home'), 110));
} catch (error) {
  failures++;
  console.log('FAIL', error);
} finally {
  await browser.close();
  await server?.close();
}
console.log(failures ? `\n${failures} problems` : '\nEverything works.');
process.exit(failures ? 1 : 0);
