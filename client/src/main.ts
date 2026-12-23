import '@fontsource/lilita-one';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/900.css';
import './style/base.css';
import './style/match.css';
import { Game } from './game/game.ts';
import { SoloLink } from './net/link.ts';
import { Sound } from './sound.ts';
import { Portraits } from './view/portraits.ts';
import { Screen } from './view/stage.ts';

const q = new URLSearchParams(location.search);
await Promise.all([document.fonts.load('40px "Lilita One"'), document.fonts.load('900 40px Rubik', 'אב')]);
const screen = new Screen(document.querySelector('#view') as HTMLCanvasElement);
screen.setQuality((q.get('quality') as 'high') ?? 'auto');
const portraits = new Portraits();
portraits.shoot(screen);
const sound = new Sound();
let game: Game | null = null;
const link = new SoloLink(
  { name: 'Itzik', brawler: q.get('brawler') ?? 'boomer' },
  { mode: (q.get('mode') as 'starGrab') ?? 'starGrab', ...(q.get('map') && { map: q.get('map') as string }) },
  {
    message: (m) => {
      if (m.t === 'match') {
        game = new Game({ screen, sound, portraits, match: m.match, send: (c) => link.send(c), leave: () => location.reload() });
        document.querySelector('#app')?.append(game.node);
      } else if (m.t === 's') game?.receive(m);
      else if (m.t === 'end') game?.finish(m.results);
    },
  },
);
link.send({ t: 'start' });
let last = performance.now();
const frame = (now: number) => {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  link.tick(dt);
  game?.frame(dt);
  document.body.dataset.ready = 'yes';
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
Object.assign(window, { debug: { game: () => game, link } });
