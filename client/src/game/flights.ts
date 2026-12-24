// Everything that flies: bullets and thrown things. The server only says when
// they start and stop. The way in between is worked out right here.

import type { Group } from 'three';
import type { Ability, BrawlerDef, Bullet, DashAbility, Pool, ProjectileLook, SuperAbility, Thrown } from '../../../shared/brawlers/types.ts';
import { DT } from '../../../shared/config.ts';
import { toRad } from '../../../shared/math.ts';
import { abilityOf } from '../../../shared/sim/fighter.ts';
import type { GameEvent, Source } from '../../../shared/sim/events.ts';
import { blocksShots, type Grid, isBreakable } from '../../../shared/sim/grid.ts';
import { bounce, glide, paceOf, sizeOf, skipsDone, splashOf } from '../../../shared/sim/world.ts';
import { Batch } from '../view/batch.ts';
import { DRINKING, PUFFS } from '../view/character.ts';
import { flyingThing } from '../view/flying.ts';
import { FAR } from '../view/sculpt.ts';
import { type Particles, Shape } from '../view/particles.ts';

type Shot = Extract<GameEvent, { t: 'shot' }>;
type Lob = Extract<GameEvent, { t: 'lob' }>;

interface FlyingBullet {
  spec: Bullet;
  look: ProjectileLook;
  x: number;
  y: number;
  dx: number;
  dy: number;
  reach: number;
  left: number;
  bend: number;
  bounces: number;
  tint: string;
  age: number;
  /** Waiting at a wall for the server to say it is over. */
  stuck: number;
  /** Seconds that a cloud still hangs in the air after it stopped. */
  stays: number;
  /** Whose hand it flies back to, and whether it is on the way there. */
  home: Home;
  back: boolean;
}

interface FlyingLob {
  spec: Thrown;
  look: ProjectileLook;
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
const SPINNING = new Set(['ball', 'football', 'star', 'bottle', 'bomb', 'card', 'pizza', 'book', 'note', 'headphones', 'shirt', 'jeans', 'sock', 'dumbbell', 'stone']);
/** These kick and shake in the air. */
const WOBBLING = new Set(['friend', 'jelly', 'snot']);
/** These drip on the way. */
const SLIMY = new Set(['snot']);
/** These roll on the floor. */
const ROLLING = new Set(['barrel']);
/** These fly in a high bow, turn over once, and roll the rest of the way on their own wheels. */
const TOSSED = new Set(['cart']);
/** These always show their face. */
const FACING = new Set(['sunshine']);

/** What a brawler shoots or throws with one of their abilities, or with their helper. `bit`: a piece of it. */
export function bulletOf(def: BrawlerDef, src: Source, bit = false): Bullet | null {
  const ability = abilityOf(def, src);
  const whole = src === 2 ? (ability.kind === 'summon' ? (ability.weapon ?? null) : null) : ability.kind === 'shoot' ? ability : null;
  if (bit) return whole?.splits ?? null;
  const color = def.look.item?.color;
  // The cart that flies is the one from their hands, also in another outfit.
  return whole?.look.shape === 'cart' && color && color !== whole.look.color ? { ...whole, look: { ...whole.look, color } } : whole;
}

export function throwOf(def: BrawlerDef, src: Source): Thrown | null {
  const ability = abilityOf(def, src);
  return ability.kind === 'throw' ? ability : ability.kind === 'dash' ? (ability.drops ?? null) : null;
}

/** What this ability leaves on the ground, if anything. */
export function poolOf(def: BrawlerDef, src: Source): Pool | undefined {
  const ability = abilityOf(def, src);
  return ability.kind === 'throw' ? ability.pool : ability.kind === 'shoot' ? ability.sticks : undefined;
}

/** The jump in a brawler's super or attack. */
export const jumpOf = (def: BrawlerDef): DashAbility | undefined =>
  [def.super, def.attack].find((ability): ability is SuperAbility & DashAbility => ability.kind === 'dash' && !!ability.jump);

/** Bullets that hurt more from far away start small and end big. */
const growth = ({ spec, left }: FlyingBullet): number => (spec.farDamage ? 1.3 - 0.6 * (left / spec.range) : 1);

/** How high something bouncy is above the floor. */
const skipping = (b: FlyingBullet): number => {
  const hop = ((b.reach - b.left) / b.reach) * (b.spec.skips?.times ?? 1);
  const t = hop % 1;
  return 4 * t * (1 - t) * 0.75 + (hop < 1 ? HAND * (1 - t) : 0);
};

/** Where the one who shot it is now, or null when they are out. */
type Home = () => { x: number; y: number } | null;

/** Finds the hands of somebody, or null when they had to let go. */
type Hands = () => { x: number; y: number; z: number; heading: number } | null;

export class Flights {
  private readonly grid: Grid;
  private readonly layer: Group;
  private readonly particles: Particles;
  private readonly bullets = new Map<number, FlyingBullet>();
  private lobs: FlyingLob[] = [];
  private held: { look: ProjectileLook; hands: Hands; heading: number; left: number; seconds?: number; shots: number; use?: 'drink' | 'type' | 'inflate' }[] = [];
  private readonly batches = new Map<string, Batch>();
  /** What comes down at which spot, for the explosion there. */
  private readonly landings = new Map<string, ProjectileLook>();
  /** Something bouncy touched the floor here. */
  onSplash: (x: number, y: number, radius: number, color: string) => void = () => {};
  /** 1, or -1 when the camera looks from the other end of the map. */
  side = 1;

  constructor(grid: Grid, layer: Group, particles: Particles) {
    this.grid = grid;
    this.layer = layer;
    this.particles = particles;
  }

  /** Builds what these brawlers shoot now, because a new model in the middle of a fight stops the picture for a moment. */
  prepare(defs: Iterable<BrawlerDef>): void {
    for (const def of defs) {
      for (const ability of [def.attack, def.super, ...(def.secondAttack ? [def.secondAttack] : [])]) {
        const flies = ability.kind === 'summon' ? ability.weapon : ability;
        if (flies && 'look' in flies) for (const look of [flies.look, ...(flies.look.others ?? [])]) this.batchFor(look);
        if (flies && 'splits' in flies && flies.splits) this.batchFor(flies.splits.look);
        if (ability.kind === 'shoot' && ability.holds) this.batchFor(ability.holds);
        if (ability.kind === 'buff' && ability.drinks) this.batchFor(ability.drinks);
        if (ability.kind === 'buff' && ability.hack) this.batchFor(ability.hack.look);
      }
    }
  }

  shoot(event: Shot, spec: Bullet, tint: string, home: Home = () => null): void {
    const heading = toRad(event.a);
    const { others = [] } = spec.look;
    this.bullets.set(event.id, {
      spec,
      look: [spec.look, ...others][event.id % (others.length + 1)],
      x: event.x,
      y: event.y,
      dx: Math.cos(heading),
      dy: Math.sin(heading),
      reach: event.r ?? spec.range,
      left: event.r ?? spec.range,
      bend: toRad(event.c ?? 0),
      bounces: spec.bounces ?? 0,
      tint,
      age: 0,
      stuck: 0,
      stays: spec.cloud?.stays ?? 0,
      home,
      back: false,
    });
  }

  /** It hit something, or flew far enough: from here it goes back to its owner. */
  turnBack(id: number, x: number, y: number): Bullet | null {
    const b = this.bullets.get(id);
    if (!b) return null;
    [b.x, b.y, b.back, b.stuck] = [x, y, true, 0];
    return b.spec;
  }

  /** Splashes on somebody and flies on. */
  splat(id: number, x: number, y: number): void {
    const b = this.bullets.get(id);
    if (b) this.onSplash(x, y, splashOf(b.spec, skipsDone(b)), b.look.color);
  }

  throw(event: Lob, spec: Thrown, tint: string): void {
    const { others = [] } = spec.look;
    const look = [spec.look, ...others][event.id % (others.length + 1)];
    this.landings.set(`${event.tx} ${event.ty}`, look);
    this.lobs.push({
      spec,
      look,
      fromX: event.x,
      fromY: event.y,
      toX: event.tx,
      toY: event.ty,
      tint,
      age: 0,
      seconds: event.n * DT,
    });
  }

  /** What was thrown at this spot, now that it is there. */
  landed(x: number, y: number): ProjectileLook | undefined {
    const key = `${x} ${y}`;
    const look = this.landings.get(key);
    this.landings.delete(key);
    return look;
  }

  /** Something that is in the hands only for this ability: shaken before it flies, or to shoot with. */
  hold(ability: Ability, hands: Hands, heading: number): void {
    if (ability.kind === 'throw' && ability.shake) this.held.push({ look: ability.look, hands, heading, left: ability.shake, shots: 0, ...(ability.inflates && { use: 'inflate', seconds: ability.shake }) });
    if (ability.kind === 'buff' && ability.drinks) this.held.push({ look: ability.drinks, hands, heading, left: DRINKING, shots: 0, use: 'drink' });
    if (ability.kind === 'buff' && ability.hack) this.held.push({ look: ability.hack.look, hands, heading, left: ability.hack.typing, shots: 0, use: 'type' });
    if (ability.kind === 'shoot' && ability.holds) {
      const delay = ability.burstDelay ?? 0.1;
      this.held.push({ look: ability.holds, hands, heading, left: (ability.bursts ?? 1) * delay + 0.25, shots: delay });
    }
  }

  /** How many bullets are in the air. */
  get count(): number {
    return this.bullets.size;
  }

  /** Takes a bullet away. Returns what it was, for the splash. */
  stop(id: number): Bullet | null {
    const bullet = this.bullets.get(id);
    this.bullets.delete(id);
    if (bullet?.spec.skips) this.splash(bullet, skipsDone(bullet));
    return bullet?.spec ?? null;
  }

  update(dt: number): void {
    for (const batch of this.batches.values()) batch.begin();
    for (const [id, b] of this.bullets) {
      if (b.back) {
        if (this.flyHome(b, dt)) this.draw(b);
        else this.bullets.delete(id);
        continue;
      }
      this.move(b, dt);
      if (b.spec.cloud) {
        if (b.left < 0.001 || b.stuck > 0) b.stays -= dt;
        if (b.stays <= 0) this.bullets.delete(id);
        else if (b.look.shape === 'flame') this.drawFlame(b);
        else this.drawCloud(b);
        continue;
      }
      // Not exactly 0: adding up many small steps leaves a tiny rest.
      if (b.spec.returns && b.left < 0.001 && b.stuck < 0.4) {
        // The room will say any moment now that it turned around.
        b.stuck += dt;
        this.draw(b);
        continue;
      }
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
    this.held = this.held.filter((held) => {
      held.left -= dt;
      const spot = held.left > 0 ? held.hands() : null;
      if (spot && held.shots) {
        // Points at the target, and kicks up after every shot.
        const since = held.shots - ((held.left - 0.25 + held.shots) % held.shots);
        const kick = held.left > 0.25 ? Math.exp(-since * 16) : 0;
        const [dx, dy] = [Math.cos(held.heading) * (0.2 - kick * 0.1), Math.sin(held.heading) * (0.2 - kick * 0.1)];
        this.batchFor(held.look).put({ x: spot.x + dx, y: spot.y + dy, z: spot.z + 0.08, size: 0.27, heading: held.heading, roll: -kick * 0.6 });
      }
      else if (spot && held.use === 'type') {
        const [dx, dy] = [Math.cos(spot.heading), Math.sin(spot.heading)];
        this.batchFor(held.look).put({ x: spot.x + dx * 0.17, y: spot.y + dy * 0.17, z: spot.z - 0.05, size: 0.34, heading: spot.heading + Math.PI });
      } else if (spot && held.use === 'drink') {
        // Upside down, with the top at the mouth.
        const [dx, dy] = [Math.cos(spot.heading) * 0.1, Math.sin(spot.heading) * 0.1];
        this.batchFor(held.look).put({ x: spot.x + dx, y: spot.y + dy, z: spot.z + 0.08, size: 0.16, heading: spot.heading + Math.PI, roll: 0.45 + Math.sin(held.left * 16) * 0.06 });
      }
      else if (spot && held.use === 'inflate') {
        // A bit bigger with every breath, and the knot stays at the mouth.
        const breath = Math.max(0, 1 - held.left / (held.seconds ?? 1)) * PUFFS;
        const size = 0.09 + (0.5 * (Math.floor(breath) + Math.min(1, Math.max(0, (breath % 1) - 0.38) / 0.5))) / PUFFS;
        const [dx, dy] = [Math.cos(spot.heading) * size * 1.15, Math.sin(spot.heading) * size * 1.15];
        this.batchFor(held.look).put({ x: spot.x + dx, y: spot.y + dy, z: spot.z + size * 0.5, size, heading: spot.heading, roll: -0.4 + Math.sin(held.left * 30) * 0.03 });
      }
      // Standing up, with the top above the hands.
      else if (spot) this.batchFor(held.look).put({ ...spot, z: spot.z + 0.1, size: 0.17, heading: held.heading, roll: -1.35 + Math.sin(held.left * 34) * 0.25 });
      return spot !== null;
    });
    for (const batch of this.batches.values()) batch.end();
  }

  private splash({ x, y, spec, look }: FlyingBullet, done: number): void {
    this.onSplash(x, y, splashOf(spec, done), look.color);
  }

  /** Straight to the hand. Returns false when it is there. */
  private flyHome(b: FlyingBullet, dt: number): boolean {
    const home = b.home();
    if (!home) return false;
    b.age += dt;
    const [dx, dy] = [home.x - b.x, home.y - b.y];
    const away = Math.hypot(dx, dy);
    const travel = b.spec.speed * dt;
    if (away <= travel + 0.35) return false;
    [b.dx, b.dy] = [dx / away, dy / away];
    b.x += b.dx * travel;
    b.y += b.dy * travel;
    return true;
  }

  private move(b: FlyingBullet, dt: number): void {
    b.age += dt;
    if (b.spec.cloud && b.stuck > 0) return;
    let travel = Math.min(b.left, paceOf(b.spec, b.left) * dt);
    while (travel > 1e-6) {
      const hop = Math.min(travel, 0.2);
      travel -= hop;
      const fromX = b.x;
      const fromY = b.y;
      const touched = skipsDone(b);
      glide(b, hop);
      if (this.grid.stopsShot(b.x, b.y, b.dx, b.dy, (t) => blocksShots(t) && !(b.spec.breaksWalls && isBreakable(t)))) {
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
      if (skipsDone(b) > touched) this.splash(b, touched);
    }
  }

  private batchFor(look: ProjectileLook): Batch {
    const key = `${look.shape} ${look.friend ?? look.color}`;
    let batch = this.batches.get(key);
    if (!batch) {
      batch = new Batch(flyingThing(look, FAR), { capacity: 64, outline: look.friend ? 0.1 : look.shape === 'cart' ? 0.05 : 0.16 });
      this.batches.set(key, batch);
      this.layer.add(batch.root);
      batch.begin();
    }
    return batch;
  }

  private draw(b: FlyingBullet): void {
    const { spec, look } = b;
    const { friend, shape } = look;
    const size = (spec.size ?? 0.18) * (friend ? 1.25 : 1.05) * growth(b);
    const heading = Math.atan2(b.dy, b.dx);
    // It grows out of the muzzle instead of popping up.
    const scale = size * Math.min(1, 0.45 + b.age * 9);
    const facing = FACING.has(shape);
    const rolls = ROLLING.has(shape);
    // From 0 in the hands to 1 on the floor.
    const down = TOSSED.has(shape) ? Math.min(1, (b.age * spec.speed) / (b.reach * 0.62)) : 0;
    if ((rolls || down === 1) && Math.random() < 0.45) this.particles.emit({ shape: Shape.Puff, x: b.x - b.dx * size, y: b.y - b.dy * size, z: 0.1, size: 0.16, grow: 0.02, color: '#efe4cf', alpha: 0.8, life: 0.4, dz: 0.8 });
    // The camera looks down at it, so it looks up a little.
    const roll = facing ? -0.75 : down ? down * Math.PI * 2 : SPINNING.has(shape) ? b.age * 14 : rolls ? (b.age * spec.speed) / size : 0;
    const tilt = facing ? Math.sin(b.age * 9) * 0.35 : WOBBLING.has(shape) ? Math.sin(b.age * (size < 0.5 ? 22 : 11)) * 0.5 : 0;
    const z = down ? size + (1 - down) * 0.7 + Math.sin(down * Math.PI) * 0.75 : spec.skips ? size + skipping(b) : rolls ? size : HAND + (friend ? size * 0.5 : 0);
    this.batchFor(look).put({ x: b.x, y: b.y, z, size: scale, heading: facing ? (this.side * Math.PI) / 2 : heading, roll, tilt });
    // A straight line behind something that flies in a curve looks wrong when it is long.
    const length = Math.min(b.age * spec.speed, b.bend ? 0.7 : 0.5 + spec.speed * 0.085);
    if (!spec.skips) this.particles.draw({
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
    if (SLIMY.has(shape)) {
      // One drop flies along, and what falls down stays there for a moment.
      const [ox, oy] = [(Math.random() - 0.5) * size * 1.6, (Math.random() - 0.5) * size * 1.6];
      if (Math.random() < 0.35) this.particles.emit({ shape: Shape.Puff, x: b.x + ox, y: b.y + oy, z: HAND, size: size * 0.3, grow: size * 0.12, color: look.color, life: 0.4, gravity: 7 });
      if (Math.random() < 0.12 + size * 0.35) this.particles.emit({ shape: Shape.Puff, flat: true, x: b.x + ox, y: b.y + oy, z: 0.025, size: size * 0.2, grow: size * (0.35 + Math.random() * 0.4), color: look.color, alpha: 0.65, life: 1.4 });
    }
    // A soft spot on the floor shows where it really is.
    this.particles.draw({ shape: Shape.Puff, flat: true, x: b.x, y: b.y, z: 0.03, size: size * 0.9, color: '#1b1430', alpha: 0.22 });
  }

  /** You can see who is inside. */
  private drawCloud(b: FlyingBullet): void {
    const { look, x, y, age } = b;
    const size = sizeOf(b.spec, b.left) * Math.min(1, 0.4 + age * 6);
    const fade = Math.min(1, b.stays / 0.35);
    const param = Math.abs(b.dx * 7 + b.dy * 3) % 1;
    this.particles.draw({ shape: Shape.Area, flat: true, param: 0.05, x, y, z: 0.034, size, color: look.color, alpha: 0.6 * fade });
    this.particles.draw({ shape: Shape.Fume, param, x, y, z: 0.35 + size * 0.35, size: size * 1.05, color: look.color, alpha: 0.85 * fade });
  }

  /** A flame that runs over the floor, stands up where it ends, and goes out. */
  private drawFlame(b: FlyingBullet): void {
    const { look, x, y, age } = b;
    const fade = Math.min(1, b.stays / 0.25);
    const size = sizeOf(b.spec, b.left) * Math.min(1, 0.5 + age * 6) * (0.35 + 0.65 * fade);
    const param = Math.abs(b.dx * 7 + b.dy * 3 + b.spec.range) % 1;
    this.particles.draw({ shape: Shape.Glow, flat: true, x, y, z: 0.034, size: size * 1.5, color: look.color, alpha: 0.4 * fade });
    this.particles.draw({ shape: Shape.Fire, param, x, y, z: size * 0.75, size, color: look.color, alpha: Math.min(1, fade * 2) });
    if (Math.random() < 0.06) this.particles.emit({ shape: Shape.Puff, x: x + (Math.random() - 0.5) * size, y, z: size, size: 0.07, grow: 0, color: '#ffc93c', life: 0.45, dz: 2.2, solid: true });
  }

  private drawLob(l: FlyingLob): void {
    const t = l.age / l.seconds;
    const x = l.fromX + (l.toX - l.fromX) * t;
    const y = l.fromY + (l.toY - l.fromY) * t;
    const away = Math.hypot(l.toX - l.fromX, l.toY - l.fromY);
    const height = HAND + Math.sin(t * Math.PI) * (1.3 + away * 0.24);
    const heading = Math.atan2(l.toY - l.fromY, l.toX - l.fromX);
    // A balloon floats, swells on the way, and does not turn over.
    const floats = l.look.shape === 'balloon';
    const size = floats ? 0.6 + 0.3 * t : 0.26;
    this.batchFor(l.look).put({ x, y, z: height + (floats ? 0.3 : 0), size, heading, roll: floats ? -0.4 + Math.sin(l.age * 6) * 0.15 : l.age * 11, tilt: floats ? Math.sin(l.age * 8) * 0.18 : 0 });
    this.particles.draw({ shape: Shape.Puff, flat: true, x, y, z: 0.03, size: size * 0.92, color: '#1b1430', alpha: 0.3 });
    this.particles.draw({ shape: Shape.Dashes, flat: true, x: l.toX, y: l.toY, z: 0.04, size: l.spec.radius, param: 0.08, color: l.tint, alpha: 0.9 });
    this.particles.draw({ shape: Shape.Area, flat: true, x: l.toX, y: l.toY, z: 0.035, size: l.spec.radius * t, param: 0.02, color: l.tint, alpha: 0.5 });
  }

  dispose(): void {
    for (const batch of this.batches.values()) batch.dispose();
    this.batches.clear();
  }
}
