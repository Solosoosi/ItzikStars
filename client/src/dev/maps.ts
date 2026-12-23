// A page for whoever makes maps. Open /maps.html while `npm run dev` runs.
//   /maps.html?id=star-square       the way it looks during a match
//   /maps.html?id=star-square&whole shows the whole map at once
//   Move around with the mouse.

import { findBrawler } from '../../../shared/brawlers/index.ts';
import { findMap, MAPS } from '../../../shared/maps/index.ts';
import { Arena } from '../view/arena.ts';
import { Character } from '../view/character.ts';
import { Screen, Stage } from '../view/stage.ts';
import { THEMES } from '../view/themes.ts';

const query = new URLSearchParams(location.search);
const map = findMap(query.get('id') ?? '') ?? MAPS[0];
const flipped = query.has('flip');

const screen = new Screen(document.querySelector('canvas') as HTMLCanvasElement);
screen.setQuality('high');
const stage = new Stage(screen, THEMES[map.theme], map, flipped);
const arena = new Arena(map, []);
stage.add(arena.root);

const spots = map.teamSpawns[0].length ? map.teamSpawns[0] : map.soloSpawns.slice(0, 5);
const cast = ['omrezi', 'nitzan', 'avner', 'rotem', 'shaglil'].map((id, i) => {
  const def = findBrawler(id);
  if (!def || !spots[i]) return null;
  const character = new Character(def, { shadow: true, outline: 0.028 });
  character.root.position.set(spots[i].x, 0, spots[i].y);
  character.lean(-0.22 * stage.side);
  stage.add(character.root);
  return character;
});

const eye = { x: Number(query.get('x') ?? spots[0].x), y: Number(query.get('y') ?? spots[0].y) };
addEventListener('pointermove', (e) => {
  eye.x = (e.clientX / innerWidth) * map.width;
  eye.y = (e.clientY / innerHeight) * map.height;
});
if (query.has('storm')) arena.setSafeZone([5, 5, map.width - 5, map.height - 5]);

let last = performance.now();
let first = true;
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  stage.follow(eye.x, eye.y, dt, first);
  if (query.has('whole')) {
    stage.camera.position.set(map.width / 2, 78, map.height / 2 + 22);
    stage.camera.lookAt(map.width / 2, 0, map.height / 2);
  }
  arena.update(dt, [eye]);
  for (const character of cast) character?.update(dt, { speed: 2.6, heading: (-Math.PI / 2) * stage.side });
  stage.render();
  first = false;
  document.body.dataset.ready = 'yes';
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
