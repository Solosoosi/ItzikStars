// The camera, the lights and the canvas everything is drawn on.

import {
  Color,
  DirectionalLight,
  HemisphereLight,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { clamp } from '../../../shared/math.ts';
import { CALM } from '../ui/dom.ts';
import type { Theme } from './themes.ts';

/** 'auto' starts pretty and gets simpler when the phone cannot keep up. */
export type Quality = 'auto' | 'high' | 'low';

/** A long lens from high up: near and far look the same size, and walls hide little. */
const FOV = 20;
const PITCH = (61 * Math.PI) / 180;
/** Tiles the camera may look past the far edge, so a name and a health bar there are not cut off. */
const EDGE_ABOVE = 3;
/** Visible width × height in tiles. Keeps it fair: a wide screen does not simply see more. */
const VISIBLE_AREA = 292;

/** From pretty to fast: how sharp, how many pixels at most (in millions), and how fine the shadows are. */
const LEVELS = [
  { sharpness: 3, pixels: 4.2, shadows: 2048 },
  { sharpness: 2.4, pixels: 3, shadows: 2048 },
  { sharpness: 2, pixels: 2.2, shadows: 1024 },
  { sharpness: 1.6, pixels: 1.5, shadows: 1024 },
  { sharpness: 1.35, pixels: 1.1, shadows: 0 },
];
const LOWEST = LEVELS.length - 1;

/** Slower than this many seconds per frame feels choppy. */
const CHOPPY = 1 / 48;
/** Seconds of play that are measured before deciding something. */
const LOOK = 1.4;

/**
 * Finds the prettiest picture a phone can keep up with. Some phones never draw more than 30
 * pictures per second, for example iPhones in Low Power Mode. A blurry picture would not help
 * them, so when a step down changes nothing, it goes back to the sharp picture.
 */
export class Tuner {
  level = 0;
  private time = 0;
  private frames = 0;
  /** Where the current try started, and how slow it was there. */
  private from: { level: number; pace: number } | null = null;
  /** As fast as this phone gets, whatever the picture looks like. */
  private limit = 0;

  /** Returns true when the level changed. */
  frame(seconds: number): boolean {
    // Long gaps come from switching apps, not from drawing.
    if (seconds > 0.25) {
      this.time = this.frames = 0;
      return false;
    }
    this.time += seconds;
    this.frames++;
    if (this.time < LOOK) return false;
    const pace = this.time / this.frames;
    this.time = this.frames = 0;
    const { from, level } = this;
    // Far too slow: don't try every level on the way down.
    const step = pace > 1 / 24 ? 2 : 1;

    if (from && pace < from.pace * 0.85) {
      // It helped. Stay, and look again.
      this.from = null;
      return false;
    }
    if (pace < Math.max(CHOPPY, this.limit * 1.25)) {
      this.from = null;
      return false;
    }
    if (from && (level === LOWEST || level - from.level >= 3)) {
      this.limit = from.pace;
      this.from = null;
      this.level = from.level;
      return true;
    }
    if (level === LOWEST) return false;
    this.from ??= { level, pace };
    this.level = Math.min(LOWEST, level + step);
    return true;
  }

  reset(level: number): void {
    this.level = level;
    this.time = this.frames = this.limit = 0;
    this.from = null;
  }
}

/** The one canvas of the game. Menus and matches take turns using it. */
export class Screen {
  readonly renderer: WebGLRenderer;
  width = 1;
  height = 1;
  private readonly tuner = new Tuner();
  private quality: Quality = 'auto';
  private readonly listeners = new Set<() => void>();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.measure();
    addEventListener('resize', () => this.measure());
  }

  get shadowSize(): number {
    return LEVELS[this.tuner.level].shadows;
  }

  /** `level`: what was right for this device the last time. */
  setQuality(quality: Quality, level = 0): void {
    this.quality = quality;
    this.tuner.reset(quality === 'low' ? LOWEST : quality === 'auto' ? clamp(level, 0, LOWEST) : 0);
    this.measure();
  }

  /** How simple the picture is right now, from 0 (the prettiest). Only when the game may choose. */
  get simple(): number {
    return this.quality === 'auto' ? this.tuner.level : 0;
  }

  /** Calls back whenever the size or the quality changes. Returns a function that stops it. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  measure(): void {
    this.width = Math.max(1, innerWidth);
    this.height = Math.max(1, innerHeight);
    const { sharpness, pixels } = LEVELS[this.tuner.level];
    // Screens with big pixels get a finer picture than they can show. That makes edges smooth.
    const wanted = Math.min(Math.max(devicePixelRatio, 1.5), sharpness);
    this.renderer.setPixelRatio(Math.min(wanted, Math.sqrt((pixels * 1e6) / (this.width * this.height))));
    this.renderer.setSize(this.width, this.height, false);
    for (const listener of this.listeners) listener();
  }

  /** Tell it how long every frame took. A phone that struggles gets a simpler picture. */
  watch(frameSeconds: number): void {
    if (this.quality === 'auto' && this.tuner.frame(frameSeconds)) this.measure();
  }
}

export class Stage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(FOV, 1, 8, 160);
  private readonly screen: Screen;
  private readonly sun = new DirectionalLight();
  private readonly mapWidth: number;
  private readonly mapHeight: number;
  /** 1, or -1 when the camera looks from the other side, so your own team always starts at the bottom. */
  readonly side: 1 | -1;
  /** The spot on the ground in the middle of the screen. */
  private readonly focus = new Vector3();
  private readonly reach = { width: 1, up: 1, down: 1 };
  private distance = 20;
  /** How many pixels wide one tile is on the page. */
  tile = 32;
  private shake = 0;
  /** Pushed away for a moment, and back. In tiles. */
  private readonly shove = { x: 0, y: 0, dx: 0, dy: 0 };
  /** How much closer it is for a moment: 0.05 is 5 percent. */
  private near = 0;
  private nearGoal = 0;
  /** How far it looks towards what you aim at. */
  private readonly ahead = { x: 0, y: 0 };
  private time = 0;
  private readonly stopListening: () => void;
  /** How many tiles the camera may look past the edges: left and right, and at the bottom. */
  overlook = { side: 1.6, near: 2.2 };

  constructor(screen: Screen, theme: Theme, size: { width: number; height: number }, flipped: boolean) {
    this.screen = screen;
    this.mapWidth = size.width;
    this.mapHeight = size.height;
    this.side = flipped ? -1 : 1;
    this.focus.set(size.width / 2, 0, size.height / 2);
    this.scene.background = new Color(theme.sky);
    this.scene.add(new HemisphereLight(theme.light.sky, theme.light.bounce, 1.75 * theme.light.strength));
    this.sun.color.set(theme.light.sun);
    this.sun.intensity = 1.9 * theme.light.strength;
    this.scene.add(this.sun, this.sun.target);
    this.stopListening = screen.onChange(() => this.fit());
    this.fit();
  }

  add(...things: Object3D[]): void {
    this.scene.add(...things);
  }

  /** Works out how far away the camera has to be for this screen shape. */
  private fit(): void {
    const aspect = this.screen.width / this.screen.height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const tall = Math.sqrt(VISIBLE_AREA / aspect);
    this.tile = this.screen.height / tall;
    const half = Math.tan((FOV * Math.PI) / 360);
    this.distance = tall / 2 / half;
    const lift = Math.sin(PITCH) * this.distance;
    const along = (angle: number) => lift / Math.tan(angle);
    this.reach.width = (tall * aspect) / 2;
    this.reach.up = along(PITCH - (FOV * Math.PI) / 360) - along(PITCH);
    this.reach.down = along(PITCH) - along(PITCH + (FOV * Math.PI) / 360);

    const shadows = this.screen.shadowSize;
    this.sun.castShadow = shadows > 0;
    if (shadows > 0) {
      const { shadow } = this.sun;
      const wide = Math.max(this.reach.width, this.reach.up) + 3;
      Object.assign(shadow.camera, { left: -wide, right: wide, top: wide, bottom: -wide, near: 1, far: 60 });
      shadow.camera.updateProjectionMatrix();
      if (shadow.mapSize.width !== shadows) {
        shadow.mapSize.set(shadows, shadows);
        shadow.map?.dispose();
        shadow.map = null;
      }
      shadow.normalBias = 0.03;
      shadow.bias = -0.0006;
      shadow.intensity = 0.55;
    }
  }

  /** Something big happened nearby. 1 is a lot. */
  bump(amount: number): void {
    if (!CALM) this.shake = Math.min(1, Math.max(this.shake, amount));
  }

  /** One push in a direction: a hit, or the kick of your own shot. 1 is a lot. */
  push(heading: number, amount: number): void {
    if (CALM) return;
    this.shove.dx += Math.cos(heading) * amount * 7;
    this.shove.dy += Math.sin(heading) * amount * 7;
  }

  /** A short look from closer by, for the moments that count. */
  lunge(amount = 0.05): void {
    if (!CALM) this.nearGoal = Math.max(this.nearGoal, amount);
  }

  /** Shows more of where you aim, this many tiles. Zeros bring it back. */
  lookTo(x: number, y: number, dt: number): void {
    const pull = 1 - Math.exp(-dt * 7);
    this.ahead.x += (x - this.ahead.x) * pull;
    this.ahead.y += (y - this.ahead.y) * pull;
  }

  /** Looks at a spot in the arena, but never far past its edges. */
  follow(spotX: number, spotY: number, dt: number, instantly = false): void {
    const [x, y] = [spotX + this.ahead.x, spotY + this.ahead.y];
    const { width: wide, up, down } = this.reach;
    const keep = (value: number, min: number, max: number) => (min > max ? (min + max) / 2 : clamp(value, min, max));
    const targetX = keep(x, wide - this.overlook.side, this.mapWidth - wide + this.overlook.side);
    const [before, after] = this.side === 1 ? [up, down] : [down, up];
    // You stand a bit below the middle, so you see more of where the enemies come from.
    const [top, bottom] = this.side === 1 ? [EDGE_ABOVE, this.overlook.near] : [this.overlook.near, EDGE_ABOVE];
    const targetZ = keep(y - this.side * 0.3, before - top, this.mapHeight - after + bottom);
    const pull = instantly ? 1 : 1 - Math.exp(-dt * 13);
    this.focus.x += (targetX - this.focus.x) * pull;
    this.focus.z += (targetZ - this.focus.z) * pull;

    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    const wobble = this.shake * this.shake * 0.45;
    const { shove } = this;
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const part = Math.min(left, 1 / 120);
      shove.dx += (-shove.x * 520 - shove.dx * 34) * part;
      shove.dy += (-shove.y * 520 - shove.dy * 34) * part;
      shove.x += shove.dx * part;
      shove.y += shove.dy * part;
    }
    // In quickly, and out slowly.
    this.near += (this.nearGoal - this.near) * (1 - Math.exp(-dt * 24));
    this.nearGoal *= Math.exp(-dt * 6);
    const distance = this.distance * (1 - this.near);
    const x0 = this.focus.x + shove.x + Math.sin(this.time * 47) * wobble;
    const z0 = this.focus.z + shove.y + Math.cos(this.time * 39) * wobble;
    this.camera.position.set(
      x0,
      Math.sin(PITCH) * distance,
      z0 + this.side * Math.cos(PITCH) * distance,
    );
    this.camera.lookAt(x0, 0, z0);

    // Move the shadows in steps of one shadow pixel, otherwise their edges shimmer.
    const grid = this.sun.castShadow ? (this.sun.shadow.camera.right * 2) / this.sun.shadow.mapSize.width : 0.01;
    const sx = Math.round(this.focus.x / grid) * grid;
    const sz = Math.round(this.focus.z / grid) * grid;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx - 9 * this.side, 22, sz + 8 * this.side);
  }

  private readonly point = new Vector3();

  /** Where a spot in the arena is on the screen, in pixels. */
  toScreen(x: number, height: number, y: number): { x: number; y: number } {
    this.point.set(x, height, y).project(this.camera);
    return { x: (this.point.x * 0.5 + 0.5) * this.screen.width, y: (0.5 - this.point.y * 0.5) * this.screen.height };
  }

  /** Is this pixel on the screen, or at most `margin` pixels next to it? */
  isInside(at: { x: number; y: number }, margin: number): boolean {
    return at.x > -margin && at.y > -margin && at.x < this.screen.width + margin && at.y < this.screen.height + margin;
  }

  private readonly ray = new Raycaster();
  private readonly floor = new Plane(new Vector3(0, 1, 0), -0.4);

  /** Which spot in the arena is under a pixel of the screen. */
  toGround(pixelX: number, pixelY: number): { x: number; y: number } {
    this.ray.setFromCamera(
      new Vector2((pixelX / this.screen.width) * 2 - 1, 1 - (pixelY / this.screen.height) * 2),
      this.camera,
    );
    const hit = this.ray.ray.intersectPlane(this.floor, this.point);
    return hit ? { x: hit.x, y: hit.z } : { x: this.focus.x, y: this.focus.z };
  }

  /** Gets everything ready that is in the scene, also what nobody sees yet. Otherwise the first shot stops the picture for a moment. */
  warm(): void {
    this.screen.renderer.compile(this.scene, this.camera);
  }

  render(): void {
    this.screen.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.stopListening();
    this.sun.shadow.map?.dispose();
    this.sun.dispose();
  }
}
