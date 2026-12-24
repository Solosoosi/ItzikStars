// Tries the website in Safari on a simulated iPhone. Needs a Mac with Xcode.
//   PHONE=<id of a running simulator> node tools/try-iphone.ts folder-for-pictures
// GitHub runs this by itself, see .github/workflows/try-iphone.yml

import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createGameServer } from '../server/app.ts';
import { serveFiles } from '../server/files.ts';

const folder = process.argv[2];
const phone = process.env.PHONE ?? 'booted';
const SITE_PORT = 3055;
const DRIVER_PORT = 4455;
const SITE = `http://localhost:${SITE_PORT}/`;
const pause = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));
let failures = 0;

function check(what: string, ok: boolean, seen: unknown = ''): void {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${seen === '' ? '' : `  (${String(seen)})`}`);
}

const picture = (name: string) => execFileSync('xcrun', ['simctl', 'io', phone, 'screenshot', `${folder}/${name}.png`], { stdio: 'ignore' });

// ------------------------------------------------------------ remote control

let session = '';
async function driver<T>(method: string, path: string, body?: unknown): Promise<T> {
  const answer = await fetch(`http://localhost:${DRIVER_PORT}/session${session}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const { value } = (await answer.json()) as { value: T };
  if (!answer.ok) throw new Error(`${method} ${path}: ${JSON.stringify(value)}`);
  return value;
}

/** Runs a piece of JavaScript in the page and returns the answer. */
const ask = <T>(code: string): Promise<T> => driver('POST', '/execute/sync', { script: `return (${code})`, args: [] });

async function until(code: string, seconds: number): Promise<boolean> {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    if (await ask<boolean>(`Boolean(${code})`).catch(() => false)) return true;
    await pause(0.4);
  }
  return false;
}

/** Safari cannot be touched in every way in every version. The first one that works on an empty page is used. */
type Way = 'element' | 'touch' | 'mouse';
let tapping: Way = 'element';
let holding: 'touch' | 'mouse' = 'touch';

/** One finger on the screen. Without `up` it stays there. */
async function finger(x: number, y: number, dx = 0, dy = 0, up = true): Promise<void> {
  const at = (px: number, py: number, duration: number) => ({ type: 'pointerMove', duration, x: Math.round(px), y: Math.round(py) });
  await driver('POST', '/actions', {
    actions: [
      {
        type: 'pointer',
        id: 'finger',
        parameters: { pointerType: holding },
        actions: [at(x, y, 0), { type: 'pointerDown', button: 0 }, at(x + dx, y + dy, 200), ...(up ? [{ type: 'pointerUp', button: 0 }] : [])],
      },
    ],
  });
}

async function tap(selector: string, way = tapping): Promise<void> {
  if (way === 'element') {
    const found = await driver<Record<string, string>>('POST', '/element', { using: 'css selector', value: selector });
    await driver('POST', `/element/${Object.values(found)[0]}/click`, {});
    return;
  }
  holding = way;
  const [x, y] = await ask<[number, number]>(`(() => { const b = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
  await finger(x, y);
}

/** Taps until something happens. The first tap may only close a hint from Safari, and slow phones miss some. */
async function press(selector: string, code: string): Promise<boolean> {
  for (let i = 0; i < 5; i++) {
    // The button may be gone because the tap before worked after all.
    await tap(selector).catch(() => {});
    if (await until(code, 8)) return true;
    console.log(`      tapping ${selector} again. The page felt: ${await felt().catch(String)}`);
  }
  return false;
}

/** Writes down everything a finger does in the page. */
const FEEL = `(() => {
  window.felt = [];
  for (const kind of ['touchstart', 'touchend', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click'])
    addEventListener(kind, (e) => window.felt.at(-1) !== kind && window.felt.push(kind), { capture: true, passive: true });
})()`;
const felt = () => ask<string>("(window.felt ?? []).splice(0).join(' ') || 'nothing'");

/** Tries the fingers on an empty page. So a tap that gets lost there is not the fault of the game. */
async function warmUp(): Promise<void> {
  await driver('POST', '/url', { url: `${SITE}health` });
  await ask(`(() => { document.body.innerHTML = '<button style="position:fixed;left:60px;top:200px;width:200px;height:160px">Tap</button>'; document.querySelector('button').onclick = () => (window.tapped = true); })()`);
  await ask(FEEL);
  const works: Way[] = [];
  for (const way of ['element', 'touch', 'mouse'] as const) {
    await ask('void (window.tapped = false)');
    const problem = await tap('button', way).then(() => '', (error) => String(error).slice(0, 200));
    if (await until('window.tapped', 5)) works.push(way);
    console.log(`      an empty page and ${way}: ${await felt()} ${problem}`);
    if (way !== 'element') await driver('DELETE', '/actions').catch((error) => console.log('      letting go:', String(error).slice(0, 200)));
  }
  tapping = works[0] ?? 'element';
  holding = works.includes('touch') || !works.includes('mouse') ? 'touch' : 'mouse';
  check('taps arrive on an empty page', works.length > 0, works.join());
}

/** Buttons that stick out of the part of the page you can see. */
const outside = `[...document.querySelectorAll('.screen button, .screen input, .hud > button')].filter((n) => {
  const b = n.getBoundingClientRect();
  return b.width && !n.closest('.cards, .maps, .rules, .teams') && (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > visualViewport.height + 1);
}).map((n) => n.className).join()`;

async function tour(shape: string): Promise<void> {
  await driver('POST', '/url', { url: SITE });
  check(`${shape}: the game starts`, await until('document.body.dataset.ready', 60));
  await ask(FEEL);
  await pause(2);
  console.log('     ', await ask('[innerWidth, innerHeight, devicePixelRatio].join(" × ")'));
  picture(`${shape}-1-start`);
  check(`${shape}: every button is on the screen`, (await ask(outside)) === '', await ask(outside));

  check(`${shape}: Hebrew runs from right to left`, await press('html:not([dir=rtl]) .tools .chip.words', "document.documentElement.dir === 'rtl' && document.querySelector('.launch .sun').textContent.includes('שחקו')"));
  await pause(1);
  picture(`${shape}-2-hebrew`);
  check(`${shape}: every button is on the screen in Hebrew`, (await ask(outside)) === '', await ask(outside));

  check(`${shape}: the brawlers open`, await press('.sign', "document.querySelector('.cards')"));
  await pause(1.2);
  picture(`${shape}-3-brawlers`);
  await press('.brawlers .decide .btn.sun', "document.querySelector('.launch')");

  await until("document.querySelector('.launch')", 15);
  await pause(0.5);
  check(`${shape}: a match starts`, await press('.launch .btn.ink', "document.querySelector('.match, .versus')"));
  await until("document.querySelector('.match') && !document.querySelector('.versus')", 40);
  await pause(5);
  const [w, h] = await ask<[number, number]>('[innerWidth, innerHeight]');
  await finger(w * 0.2, h * 0.75, 0, -40, false);
  check(`${shape}: the left thumb walks`, await until("document.querySelector('.walk.held')", 10));
  console.log('      the page felt:', await felt());
  picture(`${shape}-4-match`);
  await driver('DELETE', '/actions');
  await finger(w * 0.8, h * 0.75, 0, -40, false);
  check(`${shape}: the right thumb aims`, await until("document.querySelector('.attack.held')", 10));
  console.log('      the page felt:', await felt());
  picture(`${shape}-5-aim`);
  await driver('DELETE', '/actions');
  check(`${shape}: the page did not move or zoom`, await ask('scrollX === 0 && scrollY === 0 && visualViewport.scale === 1'), await ask('[scrollX, scrollY, visualViewport.scale].join()'));
  const frames = await driver<number>('POST', '/execute/async', {
    script: 'const done = arguments[0]; let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 3000 ? requestAnimationFrame(f) : done(Math.round(n / 3)); }; f();',
    args: [],
  });
  console.log(`      ${frames} pictures per second (simulated phones are slow)`);
  check(`${shape}: leaving asks first`, await press('.exit', "document.querySelector('.window .btn.red')"));
  check(`${shape}: back home`, await press('.window .btn.red', "document.querySelector('.home')"));
  // The next round starts in English again.
  await ask("localStorage.removeItem('itzikstars')");
}

/** One tour. When something breaks, the next one still gets its chance. */
async function round(shape: string): Promise<void> {
  try {
    await tour(shape);
  } catch (error) {
    check(`${shape}: the whole tour`, false, error);
    picture(`${shape}-failed`);
    await driver('DELETE', '/actions').catch(() => {});
  }
}

/** Opens Safari on the phone. The first start takes a while on a busy Mac. */
async function open(): Promise<void> {
  const begin = Date.now();
  while (!(await fetch(`http://localhost:${DRIVER_PORT}/status`).then((answer) => answer.ok, () => false))) {
    if (Date.now() - begin > 120_000) throw new Error('safaridriver does not answer');
    await pause(1);
  }
  for (let tries = 1; ; tries++) {
    try {
      const made = await driver<{ sessionId: string; capabilities: unknown }>('POST', '', {
        capabilities: { alwaysMatch: { browserName: 'safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': phone } },
      });
      session = `/${made.sessionId}`;
      console.log(`      Safari opened after ${Math.round((Date.now() - begin) / 1000)} s`, JSON.stringify(made.capabilities));
      return;
    } catch (error) {
      console.log(`      Safari did not open (${tries}):`, String(error));
      if (tries === 4) throw error;
      await pause(10);
    }
  }
}

/** The simulator can only be turned with its menu. */
function turn(): boolean {
  try {
    execFileSync('osascript', ['-e', 'tell application "Simulator" to activate', '-e', 'delay 1', '-e', 'tell application "System Events" to key code 123 using command down'], { timeout: 20_000 });
    return true;
  } catch (error) {
    console.log('      Could not turn the phone:', String(error).split('\n')[0]);
    return false;
  }
}

mkdirSync(folder, { recursive: true });
const server = createGameServer(serveFiles(`${import.meta.dirname}/../dist`), {});
await new Promise<void>((resolve) => server.http.listen(SITE_PORT, resolve));
const safari = spawn('safaridriver', ['-p', String(DRIVER_PORT)], { stdio: 'inherit' });
safari.on('exit', (code) => console.log('      safaridriver stopped', code ?? ''));
try {
  await open();
  await warmUp();
  await round('upright');
  if (turn()) {
    await pause(3);
    if (await ask<boolean>('innerWidth > innerHeight')) await round('sideways');
    else console.log('      The phone did not turn');
  }
} catch (error) {
  failures++;
  console.log('FAIL', error);
  picture('failed');
} finally {
  if (session) await driver('DELETE', '').catch(() => {});
  safari.kill();
  await server.close();
}
console.log(failures ? `\n${failures} problems` : '\nEverything works.');
process.exit(failures ? 1 : 0);
