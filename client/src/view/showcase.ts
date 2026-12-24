// Your brawler on a little stage in the menus. Drag to turn, tap to see an attack.

import {
  BufferAttribute,
  CircleGeometry,
  type DirectionalLight,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  type Scene,
  ShadowMaterial,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three';
import type { BrawlerDef } from '../../../shared/brawlers/types.ts';
import { Character } from './character.ts';
import { outlineMaterial, toon } from './materials.ts';
import { studio } from './portraits.ts';
import { lighter, Sculpture, tube } from './sculpt.ts';
import type { Screen } from './stage.ts';

const FRONT = Math.PI / 2;
/** Everybody looks a little to the side. That is friendlier than straight at you. */
const RESTING = FRONT - 0.3;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export type Mood = 'normal' | 'happy' | 'sad';

/** Rays of light behind the brawler. */
function rays(): ShapeGeometry {
  const count = 14;
  const shapes = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const half = (Math.PI / count) * 0.52;
    const shape = new Shape();
    shape.moveTo(0, 0);
    shape.lineTo(Math.cos(angle - half), Math.sin(angle - half));
    shape.lineTo(Math.cos(angle + half), Math.sin(angle + half));
    return shape;
  });
  const geometry = new ShapeGeometry(shapes);
  // They fade out towards the end.
  const at = geometry.getAttribute('position');
  const colors = new Float32Array(at.count * 4);
  for (let i = 0; i < at.count; i++) colors.set([1, 1, 1, Math.hypot(at.getX(i), at.getY(i)) < 0.5 ? 1 : 0], i * 4);
  geometry.setAttribute('color', new BufferAttribute(colors, 4));
  return geometry;
}

/** Where the friends of the winner stand: a step behind, left and right. */
const BESIDE = [
  { x: -1.12, z: -0.7, turn: 0.22 },
  { x: 1.12, z: -0.7, turn: -0.22 },
];

export class Showcase {
  private readonly screen: Screen;
  private readonly scene: Scene;
  private readonly sun: DirectionalLight;
  private readonly camera = new PerspectiveCamera(24, 1, 0.1, 60);
  private readonly holder = new Group();
  private readonly plinth = new Group();
  private readonly backdrop = new Group();
  private readonly light = new MeshBasicMaterial({ color: '#ffffff', vertexColors: true, transparent: true, opacity: 0.34, depthTest: false, depthWrite: false });
  private character: Character | null = null;
  private friends: Character[] = [];
  private mood: Mood = 'normal';
  /** Keeps places for friends free, although nobody stands there yet. */
  private wide = false;
  /** Where the feet are, in pixels of the page. Signs with names hang there. */
  private readonly spots = { beside: 0, feet: 0, 'feet-beside': 0 };
  private turn = RESTING;
  private wantedTurn = RESTING;
  /** 0 when a brawler just jumped onto the stage, 1 when they stand. */
  private entry = 1;
  private nextShow = 5;
  private turns = 0;
  private spin = 0;
  /** The element on the page the brawler stands in. */
  private place: HTMLElement | null = null;
  /** Seconds since the last picture, and the longest wait in between. */
  private since = 0;
  private slowest = 0;
  /** The picture has to be drawn again right now. */
  private stale = true;

  constructor(screen: Screen) {
    this.screen = screen;
    // A new size empties the picture.
    screen.onChange(() => (this.stale = true));
    ({ scene: this.scene, sun: this.sun } = studio());
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -2.2, right: 2.2, top: 2, bottom: -1.6, near: 1, far: 16 });
    this.sun.shadow.radius = 4;
    this.sun.shadow.normalBias = 0.03;

    const beams = new Mesh(rays(), this.light);
    beams.renderOrder = -10;
    this.backdrop.add(beams);
    this.scene.add(this.backdrop, this.holder, this.plinth);
  }

  /** Puts a brawler on the stage, and their team next to them. */
  show(def: BrawlerDef, mood: Mood = 'normal', friends: BrawlerDef[] = [], wide = friends.length > 0): void {
    this.mood = mood;
    this.wide = wide;
    // Everybody gets floor to stand on.
    this.plinth.scale.set(wide ? 2.05 : 1, 1, wide ? 1.6 : 1);
    this.stale = true;
    const same = friends.length === this.friends.length && friends.every((f, i) => f === this.friends[i].def);
    if (!same) {
      for (const friend of this.friends) friend.dispose();
      this.friends = friends.map((friend, i) => {
        const character = new Character(friend, { shadow: true, outline: 0.013 });
        character.root.position.set(BESIDE[i].x, 0, BESIDE[i].z);
        character.face(RESTING + BESIDE[i].turn);
        this.holder.add(character.root);
        return character;
      });
      this.entry = 0;
    }
    if (this.character?.def === def) return;
    this.character?.dispose();
    this.character = new Character(def, { shadow: true, outline: 0.012, detail: 2 });
    // Big ones are a bit bigger here, too.
    this.character.root.scale.setScalar(1 + ((def.size ?? 1) - 1) * 0.45);
    this.holder.add(this.character.root);
    this.entry = 0;
    this.nextShow = 4;
    this.wantedTurn = RESTING;
    this.buildPlinth(def.color);
  }

  private buildPlinth(color: string): void {
    for (const part of [...this.plinth.children]) {
      part.removeFromParent();
      if (part instanceof Mesh) {
        part.geometry.dispose();
        part.material.dispose();
      }
    }
    const disc = new Sculpture()
      .add(0, tube(0.74, 0.8, 0.16, 44), lighter(color, 0.35), { at: [0, -0.1, 0] })
      .add(0, tube(0.86, 0.9, 0.12, 44), '#ffffff', { at: [0, -0.22, 0] })
      .build();
    const shade = new Mesh(new CircleGeometry(0.73, 40), new ShadowMaterial({ opacity: 0.32 }));
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = -0.015;
    shade.receiveShadow = true;
    this.plinth.add(new Mesh(disc, toon()), new Mesh(disc, outlineMaterial(0.016)), shade);
  }

  /** Shows the brawler inside this part of the page. */
  standIn(place: HTMLElement): void {
    this.stale = true;
    this.place = place;
    let from = 0;
    let startTurn = 0;
    let moved = 0;
    place.addEventListener('pointerdown', (e) => {
      place.setPointerCapture(e.pointerId);
      from = e.clientX;
      startTurn = this.wantedTurn;
      moved = 0;
    });
    place.addEventListener('pointermove', (e) => {
      if (!place.hasPointerCapture(e.pointerId)) return;
      moved = Math.max(moved, Math.abs(e.clientX - from));
      this.wantedTurn = startTurn - (e.clientX - from) / 90;
    });
    place.addEventListener('pointerup', () => {
      if (moved < 8) this.perform();
    });
  }

  /** Shows off the attacks, the supers and the gadget. */
  private perform(): void {
    if (!this.character) return;
    const { def } = this.character;
    const show = [def.attack, def.secondAttack ?? def.attack, def.super, def.gadget, ...(def.otherSupers ?? [])].filter((ability) => ability !== undefined);
    this.character.act(show[this.turns++ % show.length]);
    this.nextShow = 6;
  }

  /**
   * Weak phones, and everybody who is typing, get fewer pictures here. A phone that is busy
   * drawing all the time has no time left for buttons and for the keyboard.
   */
  private rests(seconds: number): boolean {
    this.since += seconds;
    this.slowest = Math.max(this.slowest, seconds);
    const wait = document.activeElement instanceof HTMLInputElement ? 0.4 : this.slowest > 0.09 ? Math.min(0.5, this.slowest * 2) : 0;
    return this.since < wait && !this.stale;
  }

  frame(seconds: number): void {
    if (this.rests(seconds)) return;
    const dt = Math.min(0.25, this.since);
    this.since = this.slowest = 0;
    this.stale = false;
    const { renderer, width, height } = this.screen;
    const { character, place, camera } = this;
    renderer.setClearColor(0x000000, 0);
    const box = place?.isConnected ? place.getBoundingClientRect() : null;
    if (!character || !box || box.width < 20 || box.height < 20) {
      renderer.clear();
      return;
    }

    this.entry = Math.min(1, this.entry + dt * 2.8);
    if (this.mood === 'normal') {
      this.nextShow -= dt;
      if (this.nextShow < 0) this.perform();
    }
    this.turn += (this.wantedTurn - this.turn) * Math.min(1, dt * 12);
    // Drops in from above and squashes a little on landing.
    const t = this.entry;
    const fall = t < 0.6 ? 1 - (t / 0.6) ** 2 : 0;
    const squash = t < 0.6 ? 0 : Math.sin(((t - 0.6) / 0.4) * Math.PI) * 0.12;
    this.holder.position.y = fall * 1.6;
    this.holder.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
    const mood = { speed: 0, cheering: this.mood === 'happy', sad: this.mood === 'sad' };
    character.update(dt, { ...mood, heading: this.turn });
    for (const [i, friend] of this.friends.entries()) friend.update(dt * (0.93 + i * 0.11), { ...mood, heading: RESTING + BESIDE[i].turn });

    // The camera frames the box on the page, but draws on the whole screen,
    // so nothing is cut off at the edge of the box.
    camera.aspect = box.width / box.height;
    camera.setViewOffset(box.width, box.height, -box.left, -box.top, width, height);
    const tall = character.height + 0.7;
    const half = Math.tan(MathUtils.degToRad(camera.fov) / 2);
    const distance = Math.max(tall / 2 / half, (this.wide ? 1.85 : 1) / half / camera.aspect);
    const middle = character.height / 2 - 0.08;
    camera.position.set(0, middle + distance * 0.17, distance);
    camera.lookAt(0, middle, 0);
    camera.updateProjectionMatrix();

    this.spin += calm.matches ? 0 : dt * 0.05;
    const pop = 1 + Math.sin(Math.min(1, t * 1.2) * Math.PI) * 0.1;
    this.backdrop.position.set(0, middle + 0.04, 0);
    this.backdrop.quaternion.copy(camera.quaternion);
    this.backdrop.rotateZ(this.spin);
    this.backdrop.scale.setScalar(tall * 1.15 * pop);

    renderer.render(this.scene, camera);
    this.tellSpots(box);
  }

  /** The page hangs names under the feet: --beside from the middle, --feet and --feet-beside from the top of the box. */
  private tellSpots(box: DOMRect): void {
    const { width, height } = this.screen;
    const at = (x: number, z: number) => {
      const spot = new Vector3(x, 0, z).project(this.camera);
      return { x: ((spot.x + 1) / 2) * width - box.left, y: ((1 - spot.y) / 2) * height - box.top };
    };
    const middle = at(0, 0.3);
    const side = at(BESIDE[1].x, BESIDE[1].z + 0.3);
    const now = { beside: side.x - box.width / 2, feet: middle.y, 'feet-beside': side.y };
    for (const [name, pixels] of Object.entries(now) as [keyof typeof now, number][]) {
      if (Math.abs(this.spots[name] - pixels) < 0.5) continue;
      this.spots[name] = pixels;
      document.documentElement.style.setProperty(`--${name}`, `${pixels.toFixed(1)}px`);
    }
  }
}
