// A page for whoever adds brawlers: shows everyone from the front, from the side
// and the way they look during a match. Open /gallery.html while `npm run dev` runs.
//   /gallery.html?id=avinoam       shows a single brawler, big
//   /gallery.html?id=avinoam,rotem   or some of them
//   /gallery.html?id=avinoam,rotem&view=row   side by side on one line, to compare sizes
//   /gallery.html?view=game   only the in-match angle
//   /gallery.html?id=avinoam,rotem&view=front&skins   with all their outfits next to them

import '@fontsource/lilita-one';
import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { template } from '../../../shared/brawlers/_template.ts';
import { BRAWLERS } from '../../../shared/brawlers/index.ts';
import { dress, skinsOf } from '../../../shared/skins.ts';
import { Character } from '../view/character.ts';

const query = new URLSearchParams(location.search);
const ids = query.get('id')?.split(',');
const everyone = [...BRAWLERS, template].filter((b) => !ids || ids.includes(b.id)).flatMap((b) => (query.has('skins') ? [b, ...skinsOf(b).map((_, i) => dress(b, i + 1))] : [b]));
const inGame = query.get('view') === 'game';
const front = query.get('view') === 'front';
const inRow = query.get('view') === 'row' || front;

await document.fonts.load('40px "Lilita One"');
const renderer = new WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
document.body.append(renderer.domElement);

const scene = new Scene();
scene.background = new Color('#6fb4d8');
scene.add(new HemisphereLight('#ffffff', '#c9a58a', 1.7));
const sun = new DirectionalLight('#fff4dc', 1.75);
sun.position.set(-3, 7, 6);
scene.add(sun);

const close = ids !== undefined && !inGame && !inRow;
const apart = front ? 1.25 : inRow ? 1.75 : 1.35;
const columns = everyone.length > 3 ? 2 : 1;
const lines = Math.ceil(everyone.length / columns);

/** One brawler, big: from the front, running, from the back, and moving their arms. */
function closeUp(def: (typeof everyone)[number], n: number) {
  const [column, line] = [n % columns, Math.floor(n / columns)];
  return [70, 25, 262].map((degrees, i) => {
    const character = new Character(def, { outline: 0.01, detail: 2 });
    character.root.position.x = (i - 1 + (column - (columns - 1) / 2) * 3.1) * 1.25;
    character.root.position.y = ((lines - 1) / 2 - line) * 2.1;
    character.face((degrees * Math.PI) / 180);
    scene.add(character.root);
    return { character, heading: (degrees * Math.PI) / 180, row: i };
  });
}

const cast = everyone.flatMap((def, i) => {
  if (close) return closeUp(def, i);
  const x = (i - (everyone.length - 1) / 2) * apart;
  const angles = inGame ? [90, 20, 250] : front ? [72] : inRow ? [80, 35] : [90, 35, 250];
  return angles.map((degrees, row) => {
    const character = new Character(def, { outline: inRow ? 0.011 : 0.016, detail: inRow ? 2 : 1 });
    character.root.position.set(x, inGame ? 0 : ((angles.length - 1) / 2 - row) * (inRow ? 2.3 : 1.95), inGame ? (row - 1) * 2 : 0);
    character.face((degrees * Math.PI) / 180);
    scene.add(character.root);
    return { character, heading: (degrees * Math.PI) / 180, row };
  });
});

const camera = new PerspectiveCamera(inGame ? 32 : 24, innerWidth / innerHeight, 0.1, 100);
const span = close ? 3.7 * columns : Math.max(everyone.length * apart, inGame ? 7 : 6.2);
const tan = Math.tan((camera.fov * Math.PI) / 360);
const distance = Math.max(span / 2 / tan / camera.aspect, (close ? lines * 1.08 : inGame ? 2.7 : front ? 0.98 : inRow ? 2.25 : 3.0) / tan);
if (inGame) {
  const pitch = (56 * Math.PI) / 180;
  camera.position.set(0, Math.sin(pitch) * distance, Math.cos(pitch) * distance);
  camera.lookAt(0, 0.5, 0);
} else {
  camera.position.set(0, 0.95, distance);
  camera.lookAt(0, 0.8, 0);
}

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  for (const { character, heading, row } of cast) character.update(dt, { speed: row === 1 ? 2.6 : 0, heading });
  renderer.render(scene, camera);
  document.body.dataset.ready = 'yes';
});
