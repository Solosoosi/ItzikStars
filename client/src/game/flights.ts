// Everything that flies: bullets and thrown things. The server only says when
// they start and stop. The way in between is worked out right here.

import type { Group } from 'three';
import type { BrawlerDef, Bullet, ProjectileLook, ThrowAbility } from '../../../shared/brawlers/types.ts';
import { DT } from '../../../shared/config.ts';
import { toRad } from '../../../shared/math.ts';
import type { GameEvent, Source } from '../../../shared/sim/events.ts';
import { blocksShots, type Grid, isBreakable } from '../../../shared/sim/grid.ts';
import { bounce } from '../../../shared/sim/world.ts';
import { Batch } from '../view/batch.ts';
import { projectileShape } from '../view/looks/items.ts';
import { FAR, withDetail } from '../view/sculpt.ts';
import { type Particles, Shape } from '../view/particles.ts';

type Shot = Extract<GameEvent, { t: 'shot' }>;
type Lob = Extract<GameEvent, { t: 'lob' }>;

interface FlyingBullet {
  spec: Bullet;
  x: number;
  y: number;
  dx: number;
  dy: number;
  left: number;
  bounces: number;
  tint: string;
  age: number;
  /** Waiting at a wall for the server to say it is over. */
  stuck: number;
}

interface FlyingLob {
  spec: ThrowAbility;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  tint: string;
  age: number;
  seconds: number;
}

/** Bullets fly at about the height of a hand. */
export const HAND = 0.55;
const SPINNING = new Set(['ball', 'football', 'star', 'bottle', 'bomb', 'card', 'pizza', 'book', 'note']);

/** What a brawler shoots or throws with their attack (0), super (1) or helper (2). */
export function bulletOf(def: BrawlerDef, src: Source): Bullet | null {
  const ability = src === 0 ? def.attack : def.super;
  if (src === 2) return ability.kind === 'summon' ? ability.weapon : null;
  return ability.kind === 'shoot' ? ability : null;
}

export function throwOf(def: BrawlerDef, src: Source): ThrowAbility | null {
  const ability = src === 0 ? def.attack : def.super;
  return ability.kind === 'throw' ? ability : null;
}

export class Flights {
  private readonly grid: Grid;
  private readonly layer: Group;
  private readonly particles: Particles;
  private readonly bullets = new Map<number, FlyingBullet>();
  private lobs: FlyingLob[] = [];
  private readonly batches = new Map<string, Batch>();

  constructor(grid: Grid, layer: Group, particles: Particles) {
    this.grid = grid;
    this.layer = layer;
    this.particles = particles;
  }

  shoot(event: Shot, spec: Bullet, tint: string): void {
    const heading = toRad(event.a);
    this.bullets.set(event.id, {
      spec,
      x: event.x,
      y: event.y,
      dx: Math.cos(heading),
      dy: Math.sin(heading),
      left: spec.range,
      bounces: spec.bounces ?? 0,
      tint,
      age: 0,
      stuck: 0,
    });
  }

  throw(event: Lob, spec: ThrowAbility, tint: string): void {
    this.lobs.push({
      spec,
      fromX: event.x,
      fromY: event.y,
      toX: event.tx,
      toY: event.ty,
      tint,
      age: 0,
      seconds: event.n * DT,
    });
  }

  /** How many bullets are in the air. */
  get count(): number {
    return this.bullets.size;
  }

  /** Takes a bullet away. Returns what it was, for the splash. */
  stop(id: number): Bullet | null {
    const bullet = this.bullets.get(id);
    this.bullets.delete(id);
    return bullet?.spec ?? null;
  }

  update(dt: number): void {
    for (const batch of this.batches.values()) batch.begin();
    for (const [id, b] of this.bullets) {
      this.move(b, dt);
      // Not exactly 0: adding up many small steps leaves a tiny rest.
      if (b.left < 0.001 || b.stuck > 0.4) {
        this.bullets.delete(id);
        this.particles.emit({ shape: Shape.Puff, x: b.x, y: b.y, z: HAND, size: 0.12, grow: 0.02, color: b.spec.look.color, life: 0.16 });
        continue;
      }
      this.draw(b);
    }
    this.lobs = this.lobs.filter((l) => {
      l.age += dt;
      if (l.age < l.seconds) this.drawLob(l);
      return l.age < l.seconds;
    });
    for (const batch of this.batches.values()) batch.end();
  }

  private move(b: FlyingBullet, dt: number): void {
    b.age += dt;
    let travel = Math.min(b.left, b.spec.speed * dt);
    while (travel > 1e-6) {
      const hop = Math.min(travel, 0.2);
      travel -= hop;
      const fromX = b.x;
      const fromY = b.y;
      b.x += b.dx * hop;
      b.y += b.dy * hop;
      const tile = this.grid.tileAt(b.x, b.y);
      if (blocksShots(tile) && !(b.spec.breaksWalls && isBreakable(tile))) {
        if (b.bounces <= 0) {
          b.x = fromX;
          b.y = fromY;
          b.stuck += dt;
          return;
        }
        b.bounces--;
        bounce(this.grid, b, fromX, fromY);
      }
      b.left -= hop;
    }
  }

  private batchFor(look: ProjectileLook): Batch {
    const key = `${look.shape} ${look.color}`;
    let batch = this.batches.get(key);
    if (!batch) {
      batch = new Batch(withDetail(FAR, () => projectileShape(look.shape, look.color)), { capacity: 64, outline: 0.16 });
      this.batches.set(key, batch);
      this.layer.add(batch.root);
      batch.begin();
    }
    return batch;
  }

  private draw(b: FlyingBullet): void {
    const { spec } = b;
    const size = (spec.size ?? 0.18) * 1.05;
    const heading = Math.atan2(b.dy, b.dx);
    // It grows out of the muzzle instead of popping up.
    const scale = size * Math.min(1, 0.45 + b.age * 9);
    const roll = SPINNING.has(spec.look.shape) ? b.age * 14 : 0;
    this.batchFor(spec.look).put({ x: b.x, y: b.y, z: HAND, size: scale, heading, roll });
    const length = Math.min(b.age * spec.speed, 0.5 + spec.speed * 0.085);
    this.particles.draw({
      shape: Shape.Trail,
      flat: true,
      x: b.x - (b.dx * length) / 2,
      y: b.y - (b.dy * length) / 2,
      z: HAND - 0.12,
      size: size * 1.35,
      stretch: length / 2 / (size * 1.35),
      turn: heading,
      color: b.tint,
      alpha: 0.75,
    });
    // A soft spot on the floor shows where it really is.
    this.particles.draw({ shape: Shape.Puff, flat: true, x: b.x, y: b.y, z: 0.03, size: size * 0.9, color: '#1b1430', alpha: 0.22 });
  }

  private drawLob(l: FlyingLob): void {
    const t = l.age / l.seconds;
    const x = l.fromX + (l.toX - l.fromX) * t;
    const y = l.fromY + (l.toY - l.fromY) * t;
    const away = Math.hypot(l.toX - l.fromX, l.toY - l.fromY);
    const height = HAND + Math.sin(t * Math.PI) * (1.3 + away * 0.24);
    const heading = Math.atan2(l.toY - l.fromY, l.toX - l.fromX);
    this.batchFor(l.spec.look).put({ x, y, z: height, size: 0.26, heading, roll: l.age * 11 });
    this.particles.draw({ shape: Shape.Puff, flat: true, x, y, z: 0.03, size: 0.24, color: '#1b1430', alpha: 0.3 });
    this.particles.draw({ shape: Shape.Dashes, flat: true, x: l.toX, y: l.toY, z: 0.04, size: l.spec.radius, param: 0.08, color: l.tint, alpha: 0.9 });
    this.particles.draw({ shape: Shape.Area, flat: true, x: l.toX, y: l.toY, z: 0.035, size: l.spec.radius * t, param: 0.02, color: l.tint, alpha: 0.5 });
  }

  dispose(): void {
    for (const batch of this.batches.values()) batch.dispose();
    this.batches.clear();
  }
}
