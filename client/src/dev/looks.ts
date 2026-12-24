// Every hairstyle, hat, shirt, weapon... in one place, with the names to write in a
// brawler's file. Open /looks.html while `npm run dev` runs.
//
// The pictures in docs/looks are screenshots of this page.
// Added a new style to shared/brawlers/types.ts? Then this file wants to hear about it too.

import '@fontsource/lilita-one';
import { Mesh, PerspectiveCamera, WebGLRenderer } from 'three';
import type {
  BeardStyle,
  BrawlerDef,
  ExtraStyle,
  FaceStyle,
  GlassesStyle,
  HairStyle,
  HatStyle,
  ItemStyle,
  Look,
  PantsStyle,
  PrintStyle,
  ProjectileShape,
  ShirtStyle,
} from '../../../shared/brawlers/types.ts';
import { template } from '../../../shared/brawlers/_template.ts';
import { gadgetLogo, LOGO_NAMES } from '../ui/logos.ts';
import { Character } from '../view/character.ts';
import { flyingThing } from '../view/flying.ts';
import { outlineMaterial, skinMaterial } from '../view/materials.ts';
import { studio } from '../view/portraits.ts';

const SIZE = 560;

/** Lists the names. The value is the color to show it in. Forgetting one is an error in the editor. */
const all = <Name extends string>(colors: Record<Name, string>) => Object.entries(colors) as [Name, string][];

const HAIR = '#6b3f22';
const plain: Look = {
  skin: '#e8b48c',
  face: 'happy',
  hair: { style: 'short', color: HAIR },
  shirt: { style: 'tshirt', color: '#2f7bff', accent: '#ffffff' },
  pants: { style: 'long', color: '#3a4260' },
  shoes: '#ffffff',
};

type View = 'head' | 'person' | 'thing';
type Shot = { name: string; look: Look; view?: View } | { name: string; thing: ProjectileShape; color: string };
interface Part {
  id: string;
  title: string;
  /** Where the name goes in a brawler's file. */
  code: string;
  view: View;
  shots: Shot[];
}

/** Holding a phone keeps the arms out of the picture. */
const DOWN = { style: 'phone', color: '#2b2b38' } as const;

const PARTS: Part[] = [
  {
    id: 'hair',
    title: 'Hair',
    code: 'look.hair',
    view: 'head',
    shots: all<HairStyle>({
      short: HAIR, messy: HAIR, fringe: '#3b2417', bowl: HAIR, tousled: '#4e3220', crop: '#1f1715', trim: '#1f1715', shaggy: '#a87c3e', curtain: '#241a16', wavy: '#8a5a2c',
      curly: '#3b2417', 'curly top': HAIR, 'curly fringe': '#35231a', 'short curls': '#241a16', mop: '#3b2417', mullet: HAIR, buzz: HAIR, spiky: '#e8b53a', afro: '#2b1a12', side: HAIR,
      long: '#8a4a25', ponytail: '#e8b53a', bun: '#3b2417', mohawk: '#e5484d', 'bald on top': HAIR,
    }).map(([style, color]) => ({ name: style, look: { ...plain, hair: { style, color } } })),
  },
  {
    id: 'beard',
    title: 'Beards',
    code: 'look.beard',
    view: 'head',
    shots: all<BeardStyle>({ stubble: HAIR, mustache: HAIR, goatee: HAIR, full: HAIR, long: HAIR }).map(([style, color]) => ({
      name: style,
      look: { ...plain, beard: { style, color } },
    })),
  },
  {
    id: 'glasses',
    title: 'Glasses',
    code: 'look.glasses',
    view: 'head',
    shots: all<GlassesStyle>({ round: '#222222', square: '#222222', sunglasses: '#222222', shades: '#16161c', pixels: '#16161c', goggles: '#ff8a3d' }).map(([style, color]) => ({
      name: style,
      look: { ...plain, glasses: { style, color } },
    })),
  },
  {
    id: 'hat',
    title: 'Hats',
    code: 'look.hat',
    view: 'head',
    shots: all<HatStyle>({
      cap: '#e5484d', 'backwards cap': '#e5484d', beanie: '#2fa36b', bucket: '#f2d16b', kippah: '#3a4bb8', 'knitted cap': '#f4f1ea', chef: '#ffffff',
      crown: '#ffc93c', headband: '#e5484d', headphones: '#2b2b38', helmet: '#ffc93c', cowboy: '#a8713a', captain: '#ffffff', party: '#ff5fa2',
      'straw hat': '#f0cf7a', 'top hat': '#23232d', wizard: '#5a3fc4', viking: '#9aa6b8', spartan: '#e8b53a', pirate: '#23232d',
      'space helmet': '#ffffff', ninja: '#23232d', 'bear hood': '#a8713a', 'bunny ears': '#ffffff', 'flower crown': '#ff5f9e',
    }).map(([style, color]) => ({ name: style, look: { ...plain, hat: { style, color } } })),
  },
  {
    id: 'face',
    title: 'Faces',
    code: 'look.face',
    view: 'head',
    shots: all<FaceStyle>({ happy: '', laugh: '', smile: '', grin: '', goofy: '', cool: '', proud: '', pout: '', grumpy: '', angry: '', sleepy: '', surprised: '' }).map(([face]) => ({
      name: face,
      look: { ...plain, face },
    })),
  },
  {
    id: 'shirt',
    title: 'Shirts',
    code: 'look.shirt',
    view: 'person',
    shots: all<ShirtStyle>({
      tshirt: '#e5484d', polo: '#ffffff', 'long sleeves': '#2fa36b', 'tank top': '#ff8a3d', hoodie: '#7a42ea',
      jacket: '#33405e', jersey: '#2f7bff', suit: '#2b2b38', apron: '#ffffff', sweater: '#23232d', flannel: '#b8612e', fleece: '#6d7173',
    }).map(([style, color]) => ({
      name: style,
      look: { ...plain, item: DOWN, shirt: { style, color, accent: style === 'apron' ? '#e5484d' : style === 'flannel' ? '#2f3a5c' : style === 'fleece' ? '#26282b' : '#ffffff', text: style === 'jersey' ? '10' : undefined } },
    })),
  },
  {
    id: 'print',
    title: 'Drawings on shirts',
    code: 'look.shirt.print',
    view: 'person',
    shots: all<PrintStyle>({ hand: '#ffffff', tractor: '#8fc4dd', dancers: '#8a1f4b', badge: '#1d2c48', scribble: '#ccd0d8', poster: '#ffffff', frame: '#4a4852', target: '#f4e6c8' }).map(([print, color]) => ({
      name: print,
      look: { ...plain, item: DOWN, shirt: { style: 'tshirt', color, accent: print === 'frame' ? '#5fc3cf' : print === 'dancers' || print === 'badge' ? '#ffffff' : print === 'target' ? '#e0443e' : '#1d1a24', print } },
    })),
  },
  {
    id: 'pants',
    title: 'Pants',
    code: 'look.pants',
    view: 'person',
    shots: all<PantsStyle>({ long: '#3a4260', cargo: '#5a5d4a', shorts: '#ffffff', 'cargo shorts': '#c9b48a', skirt: '#ff5fa2' }).map(([style, color]) => ({
      name: style,
      look: { ...plain, item: DOWN, pants: { style, color } },
    })),
  },
  {
    id: 'item',
    title: 'Things to hold',
    code: 'look.item',
    view: 'person',
    shots: all<Exclude<ItemStyle, 'none'>>({
      blaster: '#ff8a3d', shotgun: '#8a5a33', sniper: '#2fa36b', gloves: '#e5484d', bat: '#c98f4e', bottle: '#2fa36b', pan: '#3b4152', guitar: '#c8502b',
      microphone: '#2b2b38', speaker: '#2b2b38', wrench: '#9aa6b8', phone: '#2b2b38', gamepad: '#ffffff', football: '#ffffff', book: '#e5484d',
      cart: '#9aa6b8', megaphone: '#e5484d', dumbbell: '#2b2b38', crate: '#c98f4e', cup: '#e5484d', sandwich: '#e0a860', paddle: '#e5484d', pitchfork: '#9aa6b8', hammer: '#9aa6b8',
    }).map(([style, color]) => ({ name: style, look: { ...plain, item: { style, color } } })),
  },
  {
    id: 'extras',
    title: 'Extras',
    code: 'look.extras',
    view: 'person',
    shots: all<ExtraStyle>({
      backpack: '#e5484d', cape: '#e5484d', scarf: '#ffc93c', chain: '#ffc93c', 'silver chains': '#ffc93c', beads: '#1d1a24', 'bead collar': '#ffc93c', belt: '#ffc93c', strap: '#1f1f27', pouch: '#d8432f', balloon: '#ff3f5e', watch: '#ffc93c', 'gold watch': '#ffc93c', earrings: '#ffc93c', freckles: '#ffc93c', moles: '#ffc93c', 'rock hand': '#ffc93c', blush: '#ffc93c', 'face paint': '#ffc93c',
      braces: '#ffc93c', barefoot: '#ffc93c', boots: '#ffc93c', wraps: '#ffc93c', sidelocks: '#ffc93c', flowers: '#ff5f9e',
    }).map(([extra, extrasColor]) => ({
      name: extra,
      look: { ...plain, item: DOWN, extras: [extra], extrasColor, ...(extra === 'braces' && { face: 'grin' }) },
      view: ['backpack', 'cape', 'belt', 'beads', 'strap', 'pouch', 'balloon', 'watch', 'barefoot', 'flowers'].includes(extra) ? 'person' : 'head',
    })),
  },
  {
    id: 'shots',
    title: 'Things that fly',
    code: 'attack.look.shape',
    view: 'thing',
    shots: all<ProjectileShape>({
      bullet: '#ffd23f', laser: '#ff4d6d', ball: '#2f7bff', football: '#ffffff', star: '#ffd23f', wave: '#b06bff', note: '#7a42ea',
      bottle: '#2fa36b', bomb: '#2b2b38', rocket: '#e5484d', card: '#ffffff', pizza: '#ffb347', book: '#e5484d',
      cloud: '#9fcf4a', head: '#8a6a42', sandal: '#b5763a', crate: '#c98f4e', carrot: '#ff8a2b', melon: '#4caf50', heart: '#ff4f7d', cup: '#e5484d', sandwich: '#e0a860', drop: '#3fa7e8', jelly: '#f0b340', milk: '#dbe39a', boulder: '#7d4e2a', rootbeer: '#f5b81c', headphones: '#e5484d', shirt: '#ff7ab8', jeans: '#4f7fc4', sock: '#ffd84a', sunshine: '#ffc928', javelin: '#6d3fc4', pistol: '#4b5263', water: '#c4e9ff', laptop: '#9aa6b8', snot: '#b6d93a', dumbbell: '#2b2b38', nail: '#aeb8cc', stone: '#9c9a94', balloon: '#ff3f5e', 'cloud stick': '#3fc8f0', hand: '#e3b08a', snowball: '#f2f8ff', barrel: '#a8672f', cart: '#aab6c6', flame: '#ff6a1f', friend: '#ffb3a7', 'bowling ball': '#5b3fd6', boomerang: '#ff8a2b', 'cricket bat': '#e0b878', sausage: '#a8482e', totem: '#b5763a',
      paddle: '#e5384b', guitar: '#c8502b', hammer: '#9aa6b8', cake: '#8a5a3a', anchor: '#5b6b80', garland: '#ff7ab8',
    }).map(([thing, color]) => ({ name: thing, thing, color })),
  },
];

/** Things that you only see from behind. */
const FROM_BEHIND = new Set(['backpack', 'cape', 'ponytail', 'backwards cap', 'kippah']);

await document.fonts.load('40px "Lilita One"');
const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(SIZE, SIZE, false);

function photograph(shot: Shot, part: Part): HTMLCanvasElement {
  const { scene } = studio();
  const camera = new PerspectiveCamera(22, 1, 0.1, 200);
  if ('thing' in shot) {
    const shape = flyingThing({ shape: shot.thing, color: shot.color, friend: 'avner' }, 1);
    shape.computeBoundingSphere();
    const { center, radius } = shape.boundingSphere ?? { center: { x: 0, y: 0, z: 0 }, radius: 1 };
    const line = outlineMaterial(0.05 * radius);
    const model = new Mesh(shape, skinMaterial());
    model.add(new Mesh(shape, line));
    model.position.set(-center.x, -center.y, -center.z);
    scene.add(model);
    // From above, the way you see them in a match.
    camera.position.set(2.6 * radius, 5.2 * radius, 3.2 * radius);
    camera.lookAt(0, 0, 0);
  } else {
    const view = shot.view ?? part.view;
    const def: BrawlerDef = { ...template, id: `look-${part.id}-${shot.name}`, look: shot.look };
    const character = new Character(def, { outline: view === 'head' ? 0.014 : 0.018 });
    const heading = ((FROM_BEHIND.has(shot.name) ? -38 : 62) * Math.PI) / 180;
    character.face(heading);
    character.update(0.001, { speed: 0, heading });
    scene.add(character.root);
    const middle = view === 'head' ? character.height - (part.id === 'hat' ? 0.2 : 0.29) : character.height * 0.52;
    const far = view === 'person' ? 4.5 : part.id === 'hat' ? 3.7 : 3.3;
    camera.position.set(0, middle + far * 0.06, far);
    camera.lookAt(0, middle, 0);
  }
  renderer.render(scene, camera);
  const picture = document.createElement('canvas');
  picture.width = picture.height = SIZE;
  picture.getContext('2d')?.drawImage(renderer.domElement, 0, 0);
  return picture;
}

const only = new URLSearchParams(location.search).get('part');
for (const part of PARTS) {
  if (only && only !== part.id) continue;
  const section = document.createElement('section');
  section.id = part.id;
  const title = document.createElement('h2');
  title.append(part.title, Object.assign(document.createElement('code'), { textContent: part.code }));
  const grid = document.createElement('div');
  for (const shot of part.shots) {
    const figure = document.createElement('figure');
    figure.append(photograph(shot, part), Object.assign(document.createElement('figcaption'), { textContent: shot.name }));
    grid.append(figure);
  }
  section.append(title, grid);
  document.body.append(section);
}
if (!only || only === 'logos') {
  const section = Object.assign(document.createElement('section'), { id: 'logos' });
  const title = document.createElement('h2');
  title.append('Pictures for the green button', Object.assign(document.createElement('code'), { textContent: 'gadget.logo' }));
  const grid = document.createElement('div');
  for (const name of LOGO_NAMES) {
    const figure = document.createElement('figure');
    const picture = gadgetLogo(name);
    picture.style.cssText = 'display: block; padding: 13%; border-radius: 50%; background: radial-gradient(circle at 50% 28%, #b9f7a5, #2fb457 74%)';
    figure.append(picture, Object.assign(document.createElement('figcaption'), { textContent: name }));
    grid.append(figure);
  }
  section.append(title, grid);
  document.body.append(section);
}
document.body.dataset.ready = 'yes';
