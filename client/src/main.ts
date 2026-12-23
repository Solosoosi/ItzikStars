import '@fontsource/lilita-one';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/900.css';
import './style/base.css';
import './style/menu.css';
import './style/match.css';
import type { ModeId } from '../../shared/modes/types.ts';
import { App } from './app.ts';
import { save } from './store.ts';
import { Sound } from './sound.ts';
import { codeFrom } from './ui/friends.ts';
import { dottedPaper } from './ui/paper.ts';
import { Portraits } from './view/portraits.ts';
import { Showcase } from './view/showcase.ts';
import { Screen } from './view/stage.ts';

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** The room code at the end of an invite link, such as example.com/#1234. */
const invite = (): string => (location.hash.length > 1 ? codeFrom(location.hash) : '');

async function start(): Promise<void> {
  // Shirts and signs in the 3D world are painted with these fonts, so they have to be here first.
  await Promise.race([
    Promise.all([document.fonts.load('40px "Lilita One"'), document.fonts.load('900 40px Rubik', 'אב')]),
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]).catch(() => {});

  let screen: Screen;
  try {
    screen = new Screen(find<HTMLCanvasElement>('view'));
  } catch {
    find('app').innerHTML =
      '<p class="loading">This browser cannot show 3D graphics. Try another browser, or update this one.</p>';
    return;
  }
  dottedPaper(find('paper'));
  const portraits = new Portraits();
  portraits.shoot(screen);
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
  await app.begin(invite());
  addEventListener('hashchange', () => invite() && app.invited(invite()));

  if (import.meta.env.DEV) {
    // Shortcuts while making the game:  /?play=football&brawler=luna&quality=high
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
