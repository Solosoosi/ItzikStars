// Tries the Android app on a phone that is connected with adb, real or simulated.
//   node tools/try-app.ts path/to/ItzikStars.apk folder-for-pictures
// GitHub runs this by itself, see .github/workflows/try-app.yml

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createGameServer, type GameServer } from '../server/app.ts';
import { serveFiles } from '../server/files.ts';

const [apk, folder] = process.argv.slice(2);
const APP = 'io.github.solosoosi.itzikstars';
const DEBUG_PORT = 9333;
const SITE_PORT = 3055;
/** This computer, as the simulated phone sees it. */
const SITE = `http://10.0.2.2:${SITE_PORT}`;
const adbPath = process.env.ANDROID_HOME ? `${process.env.ANDROID_HOME}/platform-tools/adb` : 'adb';

const adb = (...args: string[]): string => execFileSync(adbPath, args, { maxBuffer: 1 << 28, timeout: 120_000 }).toString().trim();
const pause = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));
let failures = 0;

function check(what: string, ok: boolean, seen: unknown = ''): void {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${seen === '' ? '' : `  (${String(seen)})`}`);
}

function picture(name: string): void {
  writeFileSync(`${folder}/${name}.png`, execFileSync(adbPath, ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28, timeout: 60_000 }));
}

/** Runs a piece of JavaScript inside the game and returns the answer. */
async function ask<T>(code: string): Promise<T> {
  const pid = adb('shell', 'pidof', APP).split(' ')[0];
  adb('forward', `tcp:${DEBUG_PORT}`, `localabstract:webview_devtools_remote_${pid}`);
  const pages = (await (await fetch(`http://localhost:${DEBUG_PORT}/json`, { signal: AbortSignal.timeout(15_000) })).json()) as { type: string; webSocketDebuggerUrl: string }[];
  const target = pages.find((p) => p.type === 'page');
  if (!target) throw new Error('The app shows no page');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  try {
    return await new Promise<T>((resolve, reject) => {
      const giveUp = setTimeout(() => reject(new Error(`No answer to: ${code}`)), 20_000);
      socket.onerror = () => reject(new Error('Lost the line to the app'));
      socket.onopen = () =>
        socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: code, awaitPromise: true, returnByValue: true, userGesture: true } }));
      socket.onmessage = (event) => {
        const answer = JSON.parse(String(event.data)) as { id?: number; result: { result: { value: T }; exceptionDetails?: { exception?: { description?: string } } } };
        if (answer.id !== 1) return;
        clearTimeout(giveUp);
        const problem = answer.result.exceptionDetails;
        if (problem) reject(new Error(problem.exception?.description ?? 'Error in the page'));
        else resolve(answer.result.result.value);
      };
    });
  } finally {
    socket.close();
  }
}

/** Simulated phones without a graphics chip can take a few times longer than real ones. */
const SLOW = 3;

/** Waits until something is true inside the game. */
async function until(code: string, seconds: number): Promise<boolean> {
  const end = Date.now() + seconds * SLOW * 1000;
  while (Date.now() < end) {
    if (await ask<boolean>(`Boolean(${code})`).catch(() => false)) return true;
    await pause(0.5);
  }
  return false;
}

/** Touches a button with a finger, like a person would. */
async function tap(selector: string, text = ''): Promise<void> {
  const [x, y] = await ask<[number, number]>(`(() => {
    const all = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const box = all.find((n) => n.textContent.includes(${JSON.stringify(text)})).getBoundingClientRect();
    return [(box.x + box.width / 2) * devicePixelRatio, (box.y + box.height / 2) * devicePixelRatio];
  })()`);
  adb('shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y)));
}

/** Whether fingers get as far as the page, and what is in the way if they do not. */
async function whereTapsGo(selector: string, text: string): Promise<void> {
  await ask(`(() => {
    if (window.fingers) return;
    window.fingers = [];
    for (const kind of ['pointerdown', 'pointerup', 'pointercancel', 'click']) addEventListener(kind, (e) => window.fingers.push(kind + ' ' + (e.target.className || e.target.tagName)), true);
  })()`);
  await tap(selector, text).catch((error) => console.log('      no such button:', String(error).slice(0, 120)));
  await pause(4);
  console.log('      the page felt:', await ask<string>("window.fingers.splice(0).join(', ') || 'nothing'"));
  const windows = adb('shell', 'dumpsys', 'window').split('\n').filter((line) => /mCurrentFocus|mFocusedApp|imeInputTarget|mInputShown/.test(line));
  console.log(`      ${windows.map((line) => line.trim()).join('\n      ')}`);
}

/** Taps until it helps, at most four times. A very slow phone sometimes misses a finger. */
async function press(selector: string, text: string, code: string, seconds: number): Promise<boolean> {
  for (let i = 0; i < 4; i++) {
    // The button may be gone because the tap before worked after all.
    await tap(selector, text).catch(() => {});
    if (await until(code, seconds / 4)) return true;
    console.log(`      tapping ${text || selector} again`);
    if (i === 2) await whereTapsGo(selector, text).catch((error) => console.log('      ', String(error).slice(0, 200)));
    if (await ask<boolean>(`Boolean(${code})`).catch(() => false)) return true;
  }
  return false;
}

const ready = () => until("document.body.dataset.ready && document.querySelector('.home')", 90);
const start = () => adb('shell', 'am', 'start', '-W', '-n', `${APP}/.MainActivity`);
const stop = () => adb('shell', 'am', 'force-stop', APP);
const inFront = () => adb('shell', 'dumpsys', 'activity', 'activities').split('\n').some((line) => /topResumedActivity|mResumedActivity/.test(line) && line.includes(APP));

async function website(build: string): Promise<GameServer> {
  const server = createGameServer(serveFiles(`${import.meta.dirname}/../dist`), { build });
  await new Promise<void>((resolve) => server.http.listen(SITE_PORT, resolve));
  return server;
}

mkdirSync(folder, { recursive: true });
// Never hang without a word: a picture and the list of what worked are worth more.
setTimeout(() => {
  console.log('FAIL the test takes too long');
  try {
    picture('too-long');
  } finally {
    process.exit(1);
  }
}, 25 * 60_000).unref();
let site: GameServer | null = null;
try {
  adb('install', '-r', apk);
  adb('logcat', '-c');
  // Android explains full screen apps once, right on top of the game.
  adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed');
  // When something else on a slow simulated phone hangs, Android asks about it on top of the game and takes the fingers away.
  adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1');

  // ---------------------------------------------- the copy inside the app
  const began = Date.now();
  start();
  check('the game starts', await ready(), `${((Date.now() - began) / 1000).toFixed(1)} s`);
  await pause(2);
  picture('1-start');
  console.log('     ', await ask('navigator.userAgent'));
  console.log('     ', await ask('[innerWidth, innerHeight, devicePixelRatio].join(" × ")'));
  check('it is the copy inside the app', (await ask<string>('location.href')).includes('appassets'));
  check('it is sideways and fills the screen', await ask<boolean>('innerWidth > innerHeight && innerWidth === screen.width && innerHeight === screen.height'), await ask('[screen.width, screen.height].join(" × ")'));
  check('it remembers things', (await ask<string>('ItzikApp.load()')).includes('token'));
  check('the phone draws WebGL', await ask<boolean>("document.querySelector('#view').getContext('webgl2') !== null"));

  // Simulated phones have no graphics chip and sometimes give up in a match. So the rest of the test
  // uses the simple picture on a screen with a quarter of the dots. Everything keeps its place.
  await ask(`ItzikApp.save(JSON.stringify({ ...JSON.parse(ItzikApp.load()), quality: 'low' }))`);
  // Android writes it down a moment later. Without the pause, `stop` is faster and it is gone.
  await pause(3);
  stop();
  if (adb('shell', 'getprop', 'ro.kernel.qemu') === '1' || adb('shell', 'getprop', 'ro.boot.qemu') === '1') {
    const [, wide, tall] = /(\d+)x(\d+)/.exec(adb('shell', 'wm', 'size'))!.map(Number);
    const dots = Number(/(\d+)/.exec(adb('shell', 'wm', 'density'))![1]);
    adb('shell', 'wm', 'size', `${wide / 2}x${tall / 2}`);
    adb('shell', 'wm', 'density', String(dots / 2));
    await pause(3);
  }
  start();
  await ready();
  await pause(2);
  // Without a website the app has only one button, and it starts a match against bots.
  check('a match against bots starts', await press('.launch .btn.ink, .launch .btn.sun', '', "document.querySelector('.match') && !document.querySelector('.versus')", 40));
  await pause(5);
  // Walk with the left thumb, then attack with the right one.
  const [w, h] = (await ask<string>('[screen.width * devicePixelRatio, screen.height * devicePixelRatio].join()')).split(',').map(Number);
  const swipe = (x: number, y: number, dx: number, dy: number, ms: number) =>
    adb('shell', 'input', 'swipe', ...[w * x, h * y, w * x + dx, h * y + dy, ms].map((n) => String(Math.round(n))));
  swipe(0.13, 0.75, 0, -200, 1500);
  swipe(0.89, 0.75, -150, -150, 500);
  picture('2-match');
  const frames = await ask<number>('new Promise((done) => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 3000 ? requestAnimationFrame(f) : done(Math.round(n / 3)); }; f(); })');
  console.log(`      ${frames} pictures per second (simulated phones are slow)`);
  adb('shell', 'input', 'keyevent', 'BACK');
  check('back asks before leaving a match', await until("document.querySelector('.window')?.textContent.includes('Leave the match?')", 15));
  await pause(2);
  picture('3-back');
  check('leaving works', await press('.window .btn', 'Leave', "document.querySelector('.home')", 40));
  adb('shell', 'input', 'keyevent', 'BACK');
  await pause(2);
  check('back on the start page leaves the app', !inFront());
  start();
  check('it is still there afterwards', await until("document.querySelector('.home')", 20));
  await pause(2);

  // ------------------------------------------------------------- typing
  await tap('.player .your-name');
  await pause(2);
  picture('4-typing');
  // A very slow phone loses keys that come before the field is ready for them.
  let typed = false;
  for (let i = 0; i < 4 && !typed; i++) {
    if (i) {
      console.log('      typing again');
      await tap('.player .your-name');
      await pause(3);
    }
    // Take away what is there already, and then one letter after the other.
    const there = (await ask<string>("document.querySelector('.your-name').value")).length;
    if (there) adb('shell', 'input', 'keyevent', 'MOVE_END', ...Array<string>(there).fill('DEL'));
    if (!i) adb('shell', 'input', 'text', 'Dana');
    else for (const letter of 'Dana') adb('shell', 'input', 'text', letter);
    await pause(1);
    adb('shell', 'input', 'keyevent', 'ENTER');
    typed = await until("JSON.parse(ItzikApp.load()).name === 'Dana'", 5);
    if (!typed) {
      const state = await ask<string>("JSON.stringify([document.querySelector('.your-name').value, document.activeElement.className, document.hasFocus(), JSON.parse(ItzikApp.load()).name])");
      console.log(`      not yet: ${state}`);
      picture(`4-typing-${i + 1}`);
    }
  }
  check('a name can be typed', typed);

  // -------------------------------------------- the website and playing online
  site = await website('newer');
  await ask(`ItzikApp.save(JSON.stringify({ ...JSON.parse(ItzikApp.load()), server: '${SITE}' }))`);
  await pause(3);
  stop();
  start();
  check('the app opens the website', await until(`location.href.startsWith('${SITE}') && document.body.dataset.ready`, 60));
  await pause(1);
  check('the website knows the name too', (await ask<string>("document.querySelector('.your-name').value")) === 'Dana');
  await press('.ways .btn', 'Play with friends', "document.querySelector('.window')", 20);
  await pause(1);
  check('a room opens', await press('.window .btn', 'Make a room', "document.querySelector('.lobby')", 20), await ask("document.querySelector('.room-code')?.textContent"));
  await pause(1);
  picture('5-room');
  // Going back before the window of the phone is there would leave the room instead.
  // The simulated phone swallows a tap now and then, so this one gets four chances too, like in press().
  let invited = false;
  for (let i = 0; i < 20 * SLOW && !invited; i++) {
    if (i % (5 * SLOW) === 0) {
      if (i > 0) console.log('      tapping Invite again');
      await tap('.lobby .btn', 'Invite');
    }
    await pause(1);
    invited = !inFront();
  }
  check('the phone asks who to invite', invited);
  await pause(2);
  picture('6-invite');
  adb('shell', 'input', 'keyevent', 'BACK');
  await pause(1);
  check('after the invite the room is still there', inFront() && (await until("document.querySelector('.lobby')", 5)));

  // ---------------------------------------------------- without the website
  await site.close();
  site = null;
  stop();
  start();
  check('without the website the copy in the app opens', await until("location.href.includes('appassets') && location.search === '?failed' && document.querySelector('.home')", 90));
  await pause(1);
  picture('7-no-website');
} catch (error) {
  failures++;
  console.log('FAIL', error);
  try {
    picture('failed');
  } catch {
    console.log('      The phone does not answer any more');
  }
} finally {
  await site?.close();
  let log = '';
  try {
    log = adb('logcat', '-d');
  } catch {}
  writeFileSync(`${folder}/phone.log`, log);
  check('the phone is still running', log !== '');
  // Which program it was stands one line below a crash, and in the same line when something hangs.
  const lines = log.split('\n');
  const problems = lines.map((line, i) => (/FATAL EXCEPTION|ANR in|chromium.*Uncaught/.test(line) ? `${line} ${/FATAL/.test(line) ? lines[i + 1] : ''}`.trim() : '')).filter(Boolean);
  const others = problems.filter((line) => /ANR in|Process: /.test(line) && !line.includes(APP));
  const ours = problems.filter((line) => !others.includes(line));
  check('the game did not crash', ours.length === 0, ours.slice(0, 5).join('\n'));
  if (others.length) console.log(`      but other programs of the phone did:\n${others.slice(0, 5).join('\n')}`);
}
console.log(failures ? `\n${failures} problems` : '\nEverything works.');
process.exit(failures ? 1 : 0);
