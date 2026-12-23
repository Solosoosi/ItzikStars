// A page for whoever adds brawlers: shows everyone from the front, from the side
// and the way they look during a match. Open /gallery.html while `npm run dev` runs.
//   /gallery.html?id=boomer   shows a single brawler, big
//   /gallery.html?view=game   only the in-match angle

import '@fontsource/lilita-one';
import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { template } from '../../../shared/brawlers/_template.ts';
import { BRAWLERS } from '../../../shared/brawlers/index.ts';
import { Character } from '../view/character.ts';

const query = new URLSearchParams(location.search);
const id = query.get('id');
const everyone = [...BRAWLERS, template].filter((b) => !id || b.id === id);
const inGame = query.get('view') === 'game';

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

const cast = everyone.flatMap((def, i) => {
  const x = (i - (everyone.length - 1) / 2) * 1.35;
  const angles = inGame ? [90, 20, 250] : [90, 35, 250];
  return angles.map((degrees, row) => {
    const character = new Character(def, { outline: inGame ? 0.028 : 0.014 });
    character.root.position.set(x, inGame ? 0 : (1 - row) * 1.95, inGame ? (row - 1) * 2 : 0);
    character.face((degrees * Math.PI) / 180);
    scene.add(character.root);
    return { character, heading: (degrees * Math.PI) / 180, row };
  });
});

const camera = new PerspectiveCamera(inGame ? 32 : 24, innerWidth / innerHeight, 0.1, 100);
const span = Math.max(everyone.length * 1.35, inGame ? 7 : 6.2);
const tan = Math.tan((camera.fov * Math.PI) / 360);
const distance = Math.max(span / 2 / tan / camera.aspect, (inGame ? 2.7 : 3.0) / tan);
if (inGame) {
  const pitch = (56 * Math.PI) / 180;
  camera.position.set(0, Math.sin(pitch) * distance, Math.cos(pitch) * distance);
  camera.lookAt(0, 0.5, 0);
} else {
  camera.position.set(0, 0.9, distance);
  camera.lookAt(0, 0.75, 0);
}

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  for (const { character, heading, row } of cast) character.update(dt, { speed: row === 1 ? 2.6 : 0, heading });
  renderer.render(scene, camera);
  document.body.dataset.ready = 'yes';
});
