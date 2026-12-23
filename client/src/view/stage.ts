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
import type { Theme } from './themes.ts';

/** 'auto' starts pretty and gets simpler when the phone cannot keep up. */
export type Quality = 'auto' | 'high' | 'low';

const FOV = 32;
const PITCH = (57 * Math.PI) / 180;
/** Visible width × height in tiles. Keeps it fair: a wide screen does not simply see more. */
const VISIBLE_AREA = 292;

/** Sharpness and shadows, from pretty to fast. */
const LEVELS = [
  { sharpness: 2, shadows: 2048 },
  { sharpness: 1.5, shadows: 1024 },
  { sharpness: 1.1, shadows: 1024 },
  { sharpness: 1, shadows: 0 },
  { sharpness: 0.75, shadows: 0 },
];

/** The one canvas of the game. Menus and matches take turns using it. */
export class Screen {
  readonly renderer: WebGLRenderer;
  width = 1;
  height = 1;
  private level = 0;
  private quality: Quality = 'auto';
  private slowness = 0;
  private readonly listeners = new Set<() => void>();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.measure();
    addEventListener('resize', () => this.measure());
  }

  get shadowSize(): number {
    return LEVELS[this.level].shadows;
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    this.slowness = 0;
    this.level = quality === 'low' ? 3 : 0;
    this.measure();
  }

  /** Calls back whenever the size or the quality changes. Returns a function that stops it. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  measure(): void {
    this.width = Math.max(1, innerWidth);
    this.height = Math.max(1, innerHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, LEVELS[this.level].sharpness));
    this.renderer.setSize(this.width, this.height, false);
    for (const listener of this.listeners) listener();
  }

  /** Tell it how long every frame took. A phone that struggles gets a simpler picture. */
  watch(frameSeconds: number): void {
    if (this.quality !== 'auto' || this.level >= LEVELS.length - 1) return;
    // Long gaps come from switching apps, not from drawing.
    if (frameSeconds > 0.25) return;
    this.slowness = Math.max(0, this.slowness + (frameSeconds > 1 / 42 ? frameSeconds : -frameSeconds * 1.5));
    if (this.slowness > 1.6) {
      this.slowness = 0;
      this.level++;
      this.measure();
    }
  }
}

export class Stage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(FOV, 1, 1, 160);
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
  private shake = 0;
  private time = 0;
  private readonly stopListening: () => void;
  /** How many tiles the camera may look past the left and right edge. */
  overlook = 1.6;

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
    this.shake = Math.min(1, Math.max(this.shake, amount));
  }

  /** Looks at a spot in the arena, but never far past its edges. */
  follow(x: number, y: number, dt: number, instantly = false): void {
    const { width: wide, up, down } = this.reach;
    const keep = (value: number, min: number, max: number) => (min > max ? (min + max) / 2 : clamp(value, min, max));
    const targetX = keep(x, wide - this.overlook, this.mapWidth - wide + this.overlook);
    const [before, after] = this.side === 1 ? [up, down] : [down, up];
    // The far half of the screen shows more ground than the near half, so look a little closer.
    const targetZ = keep(y + this.side * 0.9, before - 2.2, this.mapHeight - after + 2.2);
    const pull = instantly ? 1 : 1 - Math.exp(-dt * 9);
    this.focus.x += (targetX - this.focus.x) * pull;
    this.focus.z += (targetZ - this.focus.z) * pull;

    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    const wobble = this.shake * this.shake * 0.45;
    const x0 = this.focus.x + Math.sin(this.time * 47) * wobble;
    const z0 = this.focus.z + Math.cos(this.time * 39) * wobble;
    this.camera.position.set(
      x0,
      Math.sin(PITCH) * this.distance,
      z0 + this.side * Math.cos(PITCH) * this.distance,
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

  render(): void {
    this.screen.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.stopListening();
    this.sun.shadow.map?.dispose();
    this.sun.dispose();
  }
}
