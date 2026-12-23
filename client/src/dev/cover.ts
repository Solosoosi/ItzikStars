// Draws the cover picture: the one people see when you send them the link.
// Open /cover.html while `npm run dev` runs, in a window of 1200 × 630, take a
// screenshot and save it as client/public/cover.jpg.
//   /cover.html?ids=bruno,zippy,boomer,luna,gizmo   chooses who is on it: middle, left, right, far left, far right

import '@fontsource/lilita-one';
import '../style/base.css';
import '../style/menu.css';
import { PerspectiveCamera, WebGLRenderer } from 'three';
import { BRAWLERS, findBrawler } from '../../../shared/brawlers/index.ts';
import { logo } from '../ui/home.ts';
import { dottedPaper } from '../ui/paper.ts';
import { Character } from '../view/character.ts';
import { studio } from '../view/portraits.ts';

const wanted = new URLSearchParams(location.search).get('ids')?.split(',');
const cast = (wanted?.map((id) => findBrawler(id)) ?? BRAWLERS).filter((b) => b !== undefined).slice(0, 5);

const find = (id: string) => document.getElementById(id) as HTMLElement;
document.head.append(
  Object.assign(document.createElement('style'), {
    textContent: `
      body { margin: 0; overflow: hidden; --world: #ff8a3d; background: var(--world); }
      #view { position: fixed; inset: 0; width: 100%; height: 100%; }
      #title { position: fixed; inset: 5vw 0 auto; display: grid; justify-items: center; }
      #title .logo { grid-area: auto; font-size: 14.5vw; --edge: 0.045em; margin: 0; rotate: -3deg; }
      #burst { position: fixed; inset: 0; width: 100%; height: 100%; }`,
  }),
);
dottedPaper(find('paper'));

/** The spiky shape behind everybody. */
const spikes = Array.from({ length: 40 }, (_, i) => {
  const angle = (i / 40) * Math.PI * 2 + 0.1;
  const away = i % 2 ? 0.76 : 1 + ((i * 7) % 5) * 0.035;
  return `${(600 + Math.cos(angle) * away * 600).toFixed()},${(330 + Math.sin(angle) * away * 345).toFixed()}`;
}).join(' ');
find('paper').insertAdjacentHTML(
  'beforeend',
  `<svg id="burst" viewBox="0 0 1200 630" preserveAspectRatio="xMidYMid slice" stroke="#1b1430" stroke-width="7" stroke-linejoin="round">
    <polygon points="${spikes}" fill="#1b1430" transform="translate(12 16)"/><polygon points="${spikes}" fill="#ffd9c4"/></svg>`,
);
find('title').append(logo());

await document.fonts.load('40px "Lilita One"');
const renderer = new WebGLRenderer({ canvas: find('view') as HTMLCanvasElement, antialias: true, alpha: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
const { scene } = studio();
const camera = new PerspectiveCamera(20, innerWidth / innerHeight, 0.1, 60);
camera.position.set(0, 0.85, 7.9);
camera.lookAt(0, 1.38, 1.3);

/** Where everybody stands: the first in the middle, the others next to them and further back. */
const PLACES = [
  { x: 0, z: 1.3, turn: 80 },
  { x: -1.02, z: 0.6, turn: 118 },
  { x: 1.05, z: 0.6, turn: 112 },
  { x: -2, z: -0.3, turn: 52 },
  { x: 2, z: -0.3, turn: 124 },
];
for (const [i, def] of cast.entries()) {
  const { x, z, turn } = PLACES[i];
  const heading = (turn * Math.PI) / 180;
  const character = new Character(def, { outline: 0.013 });
  character.root.position.set(x, 0, z);
  character.face(heading);
  // Caught in the middle of their attack. The two at the back cheer.
  if (i < 3) character.act(def.attack);
  for (let t = 0; t < 5; t++) character.update(1 / 60, { speed: 0, heading, cheering: i > 2 });
  scene.add(character.root);
}
renderer.render(scene, camera);
document.body.dataset.ready = 'yes';
