// Small pictures of every brawler for cards, lists and the lobby. They are taken
// from the 3D models when the game starts, so a new brawler gets one for free.

import { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene } from 'three';
import { BRAWLERS } from '../../../shared/brawlers/index.ts';
import type { BrawlerDef } from '../../../shared/brawlers/types.ts';
import { Character, forgetModel } from './character.ts';
import type { Screen } from './stage.ts';

const SIZE = 384;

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

  /** Takes all pictures, behind the loading screen. Tells how much is done, from 0 to 1. */
  async shoot(screen: Screen, progress: (done: number) => void): Promise<void> {
    const { renderer } = screen;
    const { scene } = studio();
    const camera = new PerspectiveCamera(22, 1, 0.1, 30);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    if (!pen) return;
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    renderer.setClearColor(0x000000, 0);
    let rested = performance.now();
    for (const def of BRAWLERS) {
      const character = this.pose(def);
      scene.add(character.root);
      const eyes = character.height - 0.36;
      camera.position.set(0, eyes + 0.12, 3.5);
      camera.lookAt(0, eyes, 0);
      renderer.render(scene, camera);
      pen.clearRect(0, 0, SIZE, SIZE);
      pen.drawImage(renderer.domElement, 0, 0, SIZE, SIZE);
      this.pictures.set(def.id, canvas.toDataURL('image/png'));
      character.dispose();
      // Matches use simpler models and the lobby rounder ones. Nobody needs this one again.
      forgetModel(def.id);
      if (performance.now() - rested > 60) {
        progress(this.pictures.size / BRAWLERS.length);
        await new Promise(requestAnimationFrame);
        rested = performance.now();
      }
    }
    screen.measure();
  }

  private pose(def: BrawlerDef): Character {
    const character = new Character(def, { outline: 0.016 });
    character.face((72 * Math.PI) / 180);
    character.update(0.001, { speed: 0, heading: (72 * Math.PI) / 180 });
    return character;
  }

  get(id: string): string {
    return this.pictures.get(id) ?? this.pictures.values().next().value ?? '';
  }
}
