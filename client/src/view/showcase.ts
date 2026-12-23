// Your brawler on a little stage in the menus. Drag to turn, tap to see an attack.

import {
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
} from 'three';
import type { BrawlerDef } from '../../../shared/brawlers/types.ts';
import { Character } from './character.ts';
import { INK, outlineMaterial, toon } from './materials.ts';
import { studio } from './portraits.ts';
import { lighter, Sculpture, tube } from './sculpt.ts';
import type { Screen } from './stage.ts';

const FRONT = Math.PI / 2;
/** Everybody looks a little to the side. That is friendlier than straight at you. */
const RESTING = FRONT - 0.3;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export type Mood = 'normal' | 'happy' | 'sad';

/** The spiky shape behind the brawler, like in a comic. */
function burst(): ShapeGeometry {
  const shape = new Shape();
  const spikes = 15;
  for (let i = 0; i < spikes * 2; i++) {
    const angle = (i / (spikes * 2)) * Math.PI * 2;
    // Uneven spikes look drawn by hand.
    const long = 1 + ((i * 7) % 5) * 0.035;
    const radius = i % 2 ? 0.74 : long;
    const [x, y] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  return new ShapeGeometry(shape);
}

export class Showcase {
  private readonly screen: Screen;
  private readonly scene: Scene;
  private readonly sun: DirectionalLight;
  private readonly camera = new PerspectiveCamera(24, 1, 0.1, 60);
  private readonly holder = new Group();
  private readonly plinth = new Group();
  private readonly backdrop = new Group();
  private readonly burstColor = new MeshBasicMaterial({ depthTest: false, depthWrite: false });
  private character: Character | null = null;
  private mood: Mood = 'normal';
  private turn = RESTING;
  private wantedTurn = RESTING;
  /** 0 when a brawler just jumped onto the stage, 1 when they stand. */
  private entry = 1;
  private nextShow = 5;
  private turns = 0;
  private spin = 0;
  /** The element on the page the brawler stands in. */
  private place: HTMLElement | null = null;

  constructor(screen: Screen) {
    this.screen = screen;
    ({ scene: this.scene, sun: this.sun } = studio());
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(512, 512);
    Object.assign(this.sun.shadow.camera, { left: -1.6, right: 1.6, top: 2, bottom: -1.6, near: 1, far: 16 });
    this.sun.shadow.radius = 4;
    this.sun.shadow.normalBias = 0.03;

    const shape = burst();
    const ink = new MeshBasicMaterial({ color: INK, depthTest: false, depthWrite: false });
    const layers: [MeshBasicMaterial, number, number, number][] = [
      [ink, 1.06, 0.05, -0.07],
      [ink, 1.035, 0, 0],
      [this.burstColor, 1, 0, 0],
    ];
    for (const [i, [material, size, x, y]] of layers.entries()) {
      const layer = new Mesh(shape, material);
      layer.scale.setScalar(size);
      layer.position.set(x, y, 0);
      layer.renderOrder = i - 10;
      this.backdrop.add(layer);
    }
    this.scene.add(this.backdrop, this.holder, this.plinth);
  }

  show(def: BrawlerDef, mood: Mood = 'normal'): void {
    this.mood = mood;
    if (this.character?.def === def) return;
    this.character?.dispose();
    this.character = new Character(def, { shadow: true, outline: 0.013 });
    this.holder.add(this.character.root);
    this.entry = 0;
    this.nextShow = 4;
    this.wantedTurn = RESTING;
    this.burstColor.color.copy(lighter(def.color, 0.55));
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

  /** Shows off an attack, and every third time the super. */
  private perform(): void {
    if (!this.character) return;
    const { def } = this.character;
    this.character.act(this.turns++ % 3 === 2 ? def.super : def.attack);
    this.nextShow = 6;
  }

  frame(dt: number): void {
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
    character.update(dt, { speed: 0, heading: this.turn, cheering: this.mood === 'happy', dizzy: this.mood === 'sad' });

    // The camera frames the box on the page, but draws on the whole screen,
    // so nothing is cut off at the edge of the box.
    camera.aspect = box.width / box.height;
    camera.setViewOffset(box.width, box.height, -box.left, -box.top, width, height);
    const tall = character.height + 0.7;
    const half = Math.tan(MathUtils.degToRad(camera.fov) / 2);
    const distance = Math.max(tall / 2 / half, 1 / half / camera.aspect);
    const middle = character.height / 2 - 0.08;
    camera.position.set(0, middle + distance * 0.17, distance);
    camera.lookAt(0, middle, 0);
    camera.updateProjectionMatrix();

    this.spin += calm.matches ? 0 : dt * 0.05;
    const pop = 1 + Math.sin(Math.min(1, t * 1.2) * Math.PI) * 0.1;
    this.backdrop.position.set(0, middle + 0.04, 0);
    this.backdrop.quaternion.copy(camera.quaternion);
    this.backdrop.rotateZ(this.spin);
    this.backdrop.scale.setScalar(Math.min(tall * 0.66, distance * half * camera.aspect * 1.15) * pop);

    renderer.render(this.scene, camera);
  }
}
