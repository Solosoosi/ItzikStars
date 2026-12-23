import '@fontsource/lilita-one';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/900.css';
import './style/base.css';
import './style/menu.css';
import './style/match.css';
import type { ModeId } from '../../shared/modes/types.ts';
import { App } from './app.ts';
import { tameBrowser } from './browser.ts';
import { applyLanguage, t } from './lang/index.ts';
import { inApp } from './phone.ts';
import { save } from './store.ts';
import { Sound } from './sound.ts';
import { el } from './ui/dom.ts';
import { codeFrom } from './ui/friends.ts';
import { paintPaper } from './ui/paper.ts';
import { Portraits } from './view/portraits.ts';
import { Showcase } from './view/showcase.ts';
import { Screen } from './view/stage.ts';

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** The room code at the end of an invite link, such as example.com/#1234. */
const invite = (): string => (location.hash.length > 1 ? codeFrom(location.hash) : '');

/** The back button of a phone closes windows and leaves rooms before it leaves the game. */
function catchBackButton(app: App): void {
  if (inApp) {
    Object.assign(window, { goBack: () => app.back() });
    return;
  }
  // Inside another page the back button is not ours.
  if (window.top !== window) return;
  if (history.state !== 'inside') {
    history.replaceState('outside', '', location.pathname + location.search);
    history.pushState('inside', '');
  }
  addEventListener('popstate', (e) => {
    if (e.state !== 'outside') return;
    if (app.back()) history.pushState('inside', '');
    else history.back();
  });
}

async function start(): Promise<void> {
  applyLanguage();
  tameBrowser();
  // Shirts and signs in the 3D world are painted with these fonts, so they have to be here first.
  await Promise.race([
    Promise.all([document.fonts.load('40px "Lilita One"'), document.fonts.load('900 40px Rubik', 'אב')]),
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]).catch(() => {});

  let screen: Screen;
  try {
    screen = new Screen(find<HTMLCanvasElement>('view'));
  } catch {
    const sorry = el('p', { class: 'loading', text: t('This browser cannot show 3D graphics. Try another browser, or update this one.') });
    find('app').replaceChildren(sorry);
    return;
  }
  paintPaper(find('paper'));
  const portraits = new Portraits();
  // Until the pictures are ready the canvas is only a dark room for them.
  const [view, waiting] = [find('view'), document.querySelector<HTMLElement>('.loading')];
  view.style.visibility = 'hidden';
  await portraits.shoot(screen, (done) => waiting?.style.setProperty('--done', String(done)));
  view.style.visibility = '';
  const app = new App({
    root: find('app'),
    paper: find('paper'),
    screen,
    portraits,
    sound: new Sound(),
    showcase: new Showcase(screen),
  });

  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.25, Math.max(0, now - last) / 1000);
    last = now;
    app.frame(dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  const code = invite();
  catchBackButton(app);
  await app.begin(code);
  addEventListener('hashchange', () => invite() && app.invited(invite()));

  if (import.meta.env.DEV) {
    // Shortcuts while making the game:  /?play=football&brawler=rotem&quality=high
    const query = new URLSearchParams(location.search);
    const brawler = query.get('brawler');
    if (brawler) save({ brawler });
    if (query.has('quality')) app.setQuality(query.get('quality') as 'high');
    if (query.has('play')) app.playSolo(query.get('play') as ModeId);
    Object.assign(window, { app });
  }
  document.body.dataset.ready = 'yes';
}

void start();
