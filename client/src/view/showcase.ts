// Your brawler on a little stage in the menus. Drag to turn, tap to see an attack.

import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  type DirectionalLight,
  Group,
  type Material,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  type Scene,
  ShadowMaterial,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { BrawlerDef } from '../../../shared/brawlers/types.ts';
import { Character } from './character.ts';
import { outlineMaterial, toon } from './materials.ts';
import { studio } from './portraits.ts';
import { lighter, Sculpture } from './sculpt.ts';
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

/** Where the friends of the winner stand: a step behind, left and right. On tall phones they come closer. */
const BESIDE = [
  { side: -1, z: -0.7, turn: 0.22 },
  { side: 1, z: -0.7, turn: -0.22 },
];
const APART = { wide: 1.14, tall: 1 };
/** With friends the stages are smaller. */
const SMALLER = 0.84;

/** How far behind everybody the rays are. */
const BEHIND = 3;
const NIGHT = '#2b3a9c';
const READY = '#5dff72';

/** A round stage for one: dark steps, a ring of light in the color of whoever stands there, and a star on the floor. */
const step = (top: number, bottom: number, height: number) => new CylinderGeometry(top, bottom, height, 64);

class Plinth {
  readonly root = new Group();
  private readonly ring = new MeshBasicMaterial();
  private readonly glow = new MeshBasicMaterial({ transparent: true, opacity: 0.4, depthWrite: false });

  constructor() {
    const solid = new Sculpture()
      .add(0, step(0.72, 0.74, 0.1), '#5b6fe0', { at: [0, -0.07, 0], shade: 0.05, shine: 0.3 })
      .add(0, step(0.86, 0.92, 0.14), NIGHT, { at: [0, -0.2, 0], shine: 0.35 })
      .add(0, step(0.98, 1.02, 0.08), '#1f2a78', { at: [0, -0.3, 0], shine: 0.2 })
      .build();
    const band = step(0.8, 0.8, 0.07);
    const floor = new CircleGeometry(0.7, 64);
    const star = new Shape(Array.from({ length: 10 }, (_, i) => {
      const [angle, r] = [(i / 10) * Math.PI * 2 + Math.PI / 2, i % 2 ? 0.27 : 0.6];
      return new Vector2(Math.cos(angle) * r, Math.sin(angle) * r);
    }));
    const emblem = new ShapeGeometry(star);
    const flat = (geometry: BufferGeometry, material: Material, y: number) => {
      const mesh = new Mesh(geometry, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      return mesh;
    };
    const light = new Mesh(band, this.ring);
    light.position.y = -0.115;
    const shadow = flat(floor, new ShadowMaterial({ opacity: 0.38 }), -0.012);
    shadow.receiveShadow = true;
    this.root.add(new Mesh(solid, toon()), new Mesh(solid, outlineMaterial(0.014)), light, flat(emblem, this.glow, -0.016), shadow);
  }

  /** `color` of whoever stands here. An empty stage is dark. */
  light(color: string | null, ready = false): void {
    this.ring.color.set(ready ? READY : (color ?? '#46539f'));
    this.glow.color.set(color ? lighter(color, 0.45) : '#8fa0ff');
    this.glow.opacity = color ? 0.42 : 0.16;
  }
}

/** Little lights that float up around the stage. */
class Sparks {
  readonly points: Points;
  private readonly seeds: { x: number; z: number; speed: number; phase: number }[];

  constructor(count = 26) {
    this.seeds = Array.from({ length: count }, (_, i) => ({ x: ((i * 0.618) % 1) * 4.4 - 2.2, z: -1.6 + ((i * 0.377) % 1) * 1.9, speed: 0.1 + ((i * 0.271) % 1) * 0.16, phase: (i * 0.733) % 1 }));
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(count * 4), 4));
    // A soft round dot.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const pen = canvas.getContext('2d');
    if (pen) {
      const dot = pen.createRadialGradient(16, 16, 2, 16, 16, 16);
      dot.addColorStop(0, '#fff');
      dot.addColorStop(0.35, 'rgb(255 255 255 / 0.75)');
      dot.addColorStop(1, 'rgb(255 255 255 / 0)');
      pen.fillStyle = dot;
      pen.fillRect(0, 0, 32, 32);
    }
    const material = new PointsMaterial({ map: new CanvasTexture(canvas), size: 0.075, vertexColors: true, transparent: true, depthWrite: false });
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
  }

  move(time: number, wide: number): void {
    const { position, color } = this.points.geometry.attributes as Record<string, BufferAttribute>;
    for (const [i, { x, z, speed, phase }] of this.seeds.entries()) {
      const t = (phase + time * speed) % 1;
      position.setXYZ(i, x * wide + Math.sin(time * 0.7 + i) * 0.08, -0.25 + t * 2.5, z);
      color.setXYZW(i, 1, 1, 1, Math.sin(t * Math.PI) * 0.7);
    }
    position.needsUpdate = color.needsUpdate = true;
  }
}

export class Showcase {
  private readonly screen: Screen;
  private readonly scene: Scene;
  private readonly sun: DirectionalLight;
  private readonly camera = new PerspectiveCamera(24, 1, 0.1, 60);
  private readonly holder = new Group();
  private readonly plinths = [new Plinth(), new Plinth(), new Plinth()];
  private readonly sparks = new Sparks();
  private time = 0;
  private readonly backdrop = new Group();
  private readonly light = new MeshBasicMaterial({ color: '#ffffff', vertexColors: true, transparent: true, opacity: 0.34, depthWrite: false });
  private character: Character | null = null;
  private friends: Character[] = [];
  private mood: Mood = 'normal';
  /** Keeps places for friends free, although nobody stands there yet. */
  private wide = false;
  private apart = APART.wide;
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
    this.scene.add(this.backdrop, this.sparks.points, this.holder, ...this.plinths.map((plinth) => plinth.root));
  }

  /** Somebody else used the screen. The next picture comes right now. */
  redraw(): void {
    this.stale = true;
  }

  /** Puts a brawler on the stage, and their team next to them. */
  show(def: BrawlerDef, mood: Mood = 'normal', friends: BrawlerDef[] = [], wide = friends.length > 0, ready: boolean[] = []): void {
    this.mood = mood;
    this.wide = wide;
    // Everybody gets their own floor to stand on. It turns green when they are ready.
    for (const [i, plinth] of this.plinths.entries()) {
      plinth.root.visible = i === 0 || wide;
      plinth.root.scale.set(wide ? SMALLER : 1, 1, wide ? SMALLER : 1);
      plinth.light([def, ...friends][i]?.color ?? null, ready[i]);
    }
    this.stale = true;
    const same = friends.length === this.friends.length && friends.every((f, i) => f === this.friends[i].def);
    if (!same) {
      for (const friend of this.friends) friend.dispose();
      this.friends = friends.map((friend, i) => {
        const character = new Character(friend, { shadow: true, outline: 0.013 });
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
    // Friends stand closer together on a tall phone, so everybody is bigger there.
    this.apart = this.wide && camera.aspect < 1.25 ? APART.tall : APART.wide;
    for (const [i, { side, z }] of BESIDE.entries()) {
      this.plinths[i + 1].root.position.set(side * this.apart, -0.06, z);
      this.friends[i]?.root.position.set(side * this.apart, -0.06, z);
    }
    const distance = Math.max(tall / 2 / half, (this.wide ? this.apart + 0.7 : 1.04) / half / camera.aspect);
    const middle = character.height / 2 - 0.08;
    camera.position.set(0, middle + distance * 0.17, distance);
    camera.lookAt(0, middle, 0);
    camera.updateProjectionMatrix();

    if (!calm.matches) this.time += dt;
    this.sparks.move(this.time, this.wide ? 1.3 : 1);
    this.spin += calm.matches ? 0 : dt * 0.05;
    const pop = 1 + Math.sin(Math.min(1, t * 1.2) * Math.PI) * 0.1;
    // Far enough behind that nobody's stage is in the light.
    const behind = 1 + BEHIND / distance;
    this.backdrop.position.set(0, middle + 0.04, 0).sub(camera.position).multiplyScalar(behind).add(camera.position);
    this.backdrop.quaternion.copy(camera.quaternion);
    this.backdrop.rotateZ(this.spin);
    this.backdrop.scale.setScalar(tall * 1.15 * pop * behind);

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
    const side = at(this.apart, BESIDE[1].z + 0.3);
    const now = { beside: side.x - box.width / 2, feet: middle.y, 'feet-beside': side.y };
    for (const [name, pixels] of Object.entries(now) as [keyof typeof now, number][]) {
      if (Math.abs(this.spots[name] - pixels) < 0.5) continue;
      this.spots[name] = pixels;
      document.documentElement.style.setProperty(`--${name}`, `${pixels.toFixed(1)}px`);
    }
  }
}
