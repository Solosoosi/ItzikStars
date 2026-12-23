// Small pictures of every brawler for cards, lists and the lobby. They are taken
// from the 3D models when the game starts, so a new brawler gets one for free.

import { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene } from 'three';
import { dummy, findFighter } from '../../../shared/brawlers/_dummy.ts';
import { BRAWLERS } from '../../../shared/brawlers/index.ts';
import type { BrawlerDef } from '../../../shared/brawlers/types.ts';
import { dress } from '../../../shared/skins.ts';
import { Character, forgetModel } from './character.ts';
import type { Screen } from './stage.ts';

const SIZE = 384;
const EVERYBODY = [...BRAWLERS, dummy];

/** Where the pictures wait for the next start. They stay until there is a new version of the game. */
const SHELF = 'itzikstars-portraits';
const BUILD = import.meta.env.VITE_BUILD as string | undefined;

async function fromShelf(): Promise<Record<string, string> | null> {
  if (!BUILD) return null;
  try {
    const found = await (await caches.open(SHELF)).match(`/${BUILD}`);
    return found ? ((await found.json()) as Record<string, string>) : null;
  } catch {
    // No shelf here. Then the pictures are made again every time.
    return null;
  }
}

async function toShelf(pictures: Record<string, string>): Promise<void> {
  if (!BUILD) return;
  try {
    await caches.delete(SHELF);
    await (await caches.open(SHELF)).put(`/${BUILD}`, new Response(JSON.stringify(pictures)));
  } catch {
    // It works without.
  }
}

/** The light of the menus: soft and warm. */
export function studio(): { scene: Scene; sun: DirectionalLight } {
  const scene = new Scene();
  scene.add(new HemisphereLight('#ffffff', '#c9a58a', 1.75));
  const sun = new DirectionalLight('#fff4dc', 1.75);
  sun.position.set(-3, 6, 6);
  scene.add(sun);
  return { scene, sun };
}

export class Portraits {
  private readonly pictures = new Map<string, string>();
  private screen: Screen | null = null;

  /** Takes all pictures, behind the loading screen. Tells how much is done, from 0 to 1. */
  async shoot(screen: Screen, progress: (done: number) => void): Promise<void> {
    const before = await fromShelf();
    this.screen = screen;
    if (before && EVERYBODY.every(({ id }) => before[id])) {
      for (const [id, picture] of Object.entries(before)) this.pictures.set(id, picture);
      return;
    }
    const take = this.camera(screen);
    let rested = performance.now();
    for (const def of EVERYBODY) {
      take(def);
      if (performance.now() - rested > 60) {
        progress(this.pictures.size / EVERYBODY.length);
        await new Promise(requestAnimationFrame);
        rested = performance.now();
      }
    }
    screen.measure();
    void toShelf(Object.fromEntries(this.pictures));
  }

  /** Gets everything ready for pictures. The screen has to be measured again after the last one. */
  private camera({ renderer }: Screen): (def: BrawlerDef) => void {
    const { scene } = studio();
    const camera = new PerspectiveCamera(22, 1, 0.1, 30);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    renderer.setClearColor(0x000000, 0);
    return (def) => {
      const character = this.pose(def);
      scene.add(character.root);
      const eyes = character.height - 0.36;
      camera.position.set(0, eyes + 0.12, 3.5);
      camera.lookAt(0, eyes, 0);
      renderer.render(scene, camera);
      pen?.clearRect(0, 0, SIZE, SIZE);
      pen?.drawImage(renderer.domElement, 0, 0, SIZE, SIZE);
      this.pictures.set(def.id, canvas.toDataURL('image/png'));
      character.dispose();
      // Matches use simpler models and the lobby rounder ones. Nobody needs this one again.
      forgetModel(def.id);
    };
  }

  private pose(def: BrawlerDef): Character {
    const character = new Character(def, { outline: 0.016 });
    character.face((72 * Math.PI) / 180);
    character.update(0.001, { speed: 0, heading: (72 * Math.PI) / 180 });
    return character;
  }

  /** Takes the pictures of outfits that nobody has needed so far, all at once. */
  prepare(who: { brawler: string; skin?: number }[]): void {
    const missing = new Set(who.map(({ brawler, skin }) => dress(findFighter(brawler) ?? dummy, skin)).filter((def) => !this.pictures.has(def.id)));
    if (!missing.size || !this.screen) return;
    const take = this.camera(this.screen);
    for (const def of missing) take(def);
    this.screen.measure();
  }

  get(id: string, skin = 0): string {
    if (skin) this.prepare([{ brawler: id, skin }]);
    return this.pictures.get(skin ? `${id}~${skin}` : id) ?? this.pictures.get(id) ?? this.pictures.values().next().value ?? '';
  }
}
