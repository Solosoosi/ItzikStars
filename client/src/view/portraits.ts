// Small pictures of every brawler for cards, lists and the lobby. They are taken
// from the 3D models, so a new brawler gets one for free. Nobody waits for them:
// the ones on the screen come first, the others when there is nothing else to do.

import { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene } from 'three';
import { dummy, findFighter } from '../../../shared/brawlers/_dummy.ts';
import { BRAWLERS } from '../../../shared/brawlers/index.ts';
import type { BrawlerDef } from '../../../shared/brawlers/types.ts';
import { dress, skinsOf } from '../../../shared/skins.ts';
import { el } from '../ui/dom.ts';
import { Character, forgetModel } from './character.ts';
import type { Screen } from './stage.ts';

const SIZE = 384;
/** Matches use simpler models and the lobby rounder ones, so this one is only for the pictures. */
const DETAIL = 1.01;
const HEADING = (72 * Math.PI) / 180;

/** Where the pictures wait for the next visit. */
const SHELF = 'itzikstars-portraits';
/** Changes when the models are built in another way. Empty while making the game: then nothing is kept. */
const LOOKS = (import.meta.env.VITE_LOOKS as string | undefined) ?? '';

/** The address of a picture on the shelf. Somebody who looks different has another one. */
function addressOf({ id, look, color }: BrawlerDef): string {
  let sum = 5381;
  for (const letter of JSON.stringify([look, color])) sum = (Math.imul(sum, 33) ^ letter.charCodeAt(0)) >>> 0;
  return `/${LOOKS}/${id}/${sum.toString(36)}`;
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
  /** The addresses of the pictures that are ready. */
  private readonly pictures = new Map<string, string>();
  /** Somebody looks at an empty frame right now. The newest wish comes first. */
  private readonly wanted = new Map<string, { def: BrawlerDef; frames: Set<HTMLImageElement> }>();
  /** Everybody else, for later. */
  private later: BrawlerDef[] = [];
  private shelf: Cache | null = null;
  private readonly scene = studio().scene;
  private readonly camera = new PerspectiveCamera(22, 1, 0.1, 30);
  private readonly canvas = el('canvas', { attrs: { width: SIZE, height: SIZE } });
  private readonly pen = this.canvas.getContext('2d');

  /** Gets the pictures from the last visit, and throws away those of old versions. */
  async open(): Promise<void> {
    const everybody = [...BRAWLERS, dummy];
    if (LOOKS) {
      try {
        const shelf = (this.shelf = await caches.open(SHELF));
        const fetch = async (def: BrawlerDef) => {
          const picture = await (await shelf.match(addressOf(def)))?.blob();
          if (picture) this.pictures.set(def.id, URL.createObjectURL(picture));
        };
        await Promise.all(everybody.map(fetch));
        // Outfits can wait a moment.
        void shelf.keys().then((kept) => {
          const known = new Set(kept.map(({ url }) => new URL(url).pathname));
          for (const old of kept) if (!old.url.includes(`/${LOOKS}/`)) void shelf.delete(old);
          for (const def of BRAWLERS) {
            for (const [i] of skinsOf(def).entries()) {
              const other = dress(def, i + 1);
              if (known.has(addressOf(other))) void fetch(other);
            }
          }
        }).catch(() => {});
      } catch {
        // No shelf here. Then the pictures are made again every time.
      }
    }
    this.later = everybody.filter((def) => !this.pictures.has(def.id));
  }

  /** A picture of somebody. It fills itself when it is not ready yet. */
  image(brawler: string, skin = 0, className = ''): HTMLImageElement {
    const def = dress(findFighter(brawler) ?? dummy, skin);
    const ready = this.pictures.get(def.id);
    const image = el('img', { class: className, attrs: { src: ready, alt: '', draggable: 'false', decoding: 'async' } });
    if (!ready) {
      const wish = this.wanted.get(def.id);
      if (wish) wish.frames.add(image);
      else this.wanted.set(def.id, { def, frames: new Set([image]) });
    }
    return image;
  }

  /**
   * Takes the next picture, if there is one to take. `idle`: nothing else happens, so it may be one that nobody
   * needs yet. It borrows a corner of the screen: draw everything again when this says true.
   */
  work(screen: Screen, idle: boolean): boolean {
    const [wish] = this.wanted.values();
    const def = wish?.def ?? (idle ? this.later.shift() : undefined);
    if (!def) return false;
    this.wanted.delete(def.id);
    if (this.pictures.has(def.id)) return false;
    this.take(screen, def, wish?.frames);
    return true;
  }

  private take({ renderer, width, height }: Screen, def: BrawlerDef, frames?: Set<HTMLImageElement>): void {
    const { scene, camera, pen, canvas } = this;
    const character = new Character(def, { outline: 0.016, detail: DETAIL });
    character.face(HEADING);
    character.update(0.001, { speed: 0, heading: HEADING });
    scene.add(character.root);
    const eyes = character.height - 0.36;
    camera.position.set(0, eyes + 0.12, 3.5);
    camera.lookAt(0, eyes, 0);

    const { domElement: paper } = renderer;
    const side = Math.min(SIZE, paper.width, paper.height);
    const sharp = renderer.getPixelRatio();
    renderer.setClearColor(0x000000, 0);
    renderer.setViewport(0, 0, side / sharp, side / sharp);
    renderer.render(scene, camera);
    renderer.setViewport(0, 0, width, height);
    pen?.clearRect(0, 0, SIZE, SIZE);
    pen?.drawImage(paper, 0, paper.height - side, side, side, 0, 0, SIZE, SIZE);
    character.dispose();
    // Nobody needs this model again.
    forgetModel(def.id, DETAIL);

    canvas.toBlob(
      (picture) => {
        if (!picture) return;
        const url = URL.createObjectURL(picture);
        this.pictures.set(def.id, url);
        // Somebody may have asked again in the meantime.
        const more = this.wanted.get(def.id);
        this.wanted.delete(def.id);
        for (const frame of [...(frames ?? []), ...(more?.frames ?? [])]) frame.src = url;
        this.shelf?.put(addressOf(def), new Response(picture)).catch(() => {});
      },
      'image/webp',
      0.92,
    );
  }
}
