// Everything that flies: bullets and thrown things. The server only says when
// they start and stop. The way in between is worked out right here.

import type { Group } from 'three';
import type { Ability, BrawlerDef, BuffAbility, Bullet, DashAbility, Pool, ProjectileLook, Thrown } from '../../../shared/brawlers/types.ts';
import { DT } from '../../../shared/config.ts';
import { distanceToSegment, toRad } from '../../../shared/math.ts';
import { abilitiesOf, abilityOf } from '../../../shared/sim/fighter.ts';
import type { GameEvent, Source } from '../../../shared/sim/events.ts';
import { blocksShots, type Grid, isBreakable } from '../../../shared/sim/grid.ts';
import { bounce, glide, paceOf, sizeOf, skipsDone, splashOf, touchOf } from '../../../shared/sim/world.ts';
import { Batch } from '../view/batch.ts';
import { DRINKING, PUFFS } from '../view/character.ts';
import { flyingThing, measure } from '../view/flying.ts';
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
  /** Flies over the wall below it, because somebody on top of a wall shot it. */
  high: boolean;
  /** Whose hand it flies back to, and whether it is on the way there. */
  home: Home;
  back: boolean;
  /** Seconds it has flown, and which way it left. */
  flown: number;
  flownFrom: { dx: number; dy: number };
  /** Seconds that it is behind and hurries to catch up, or below 0: that it is ahead and takes its time. */
  rush: number;
  /** How much it had to catch up at first. */
  lead: number;
  /** Who can stop it on this screen, before the room says so. */
  prey: Prey | null;
  /** It hit you, and for so many more seconds nobody sees it: the room will say the same any moment now. */
  spent: number;
  /** From where it is to where it is drawn, in tiles. Gets smaller all the time. */
  offX: number;
  offY: number;
}

/** Your own shot, on the way before the room answered. */
interface Early {
  src: Source;
  bullet: FlyingBullet;
}

/** Somebody that a shot can run into. */
export interface Body {
  x: number;
  y: number;
  radius: number;
}

export interface Prey {
  /** Shots of others at you end where they touch you. Your own ones wait there for the answer. */
  you: boolean;
  bodies(): Body[];
}

/** What a screen knows better than the room about a shot. */
export interface Timing {
  /** Seconds that it has to catch up. */
  rush?: number;
  prey?: Prey | null;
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
  /** How much of the way is done, 0 to 1, and how many seconds are left. */
  share: number;
  left: number;
  /** Lies there for so many seconds until the room says that it went off. */
  rest: number;
}

/** Your own shots are this slow until the room answers, and until they are where everybody else sees them. */
const EASY = 0.6;
/** Nobody else saw a shot when there is no answer after so many seconds. */
const NO_ANSWER = 0.6;
/** An answer can come this much later than usual, in seconds. */
const LATE = 0.14;

/** Seconds that something is swung. */
const SWING = 0.4;

/** Bullets leave at about the height of a hand, and then fly this high. Low, because then they are seen almost where they are. */
export const HAND = 0.55;
const LOW = 0.4;
const SPINNING = new Set(['ball', 'football', 'star', 'bottle', 'bomb', 'card', 'pizza', 'book', 'note', 'headphones', 'shirt', 'jeans', 'sock', 'dumbbell', 'stone', 'sausage', 'totem', 'cake']);
/** These kick and shake in the air. */
const WOBBLING = new Set(['friend', 'jelly', 'snot']);
/** These drip on the way. */
const SLIMY = new Set(['snot']);
/** These roll on the floor. */
const ROLLING = new Set(['barrel', 'bowling ball']);
/** These lie flat in the air and turn like a wheel. */
const WHIRLING = new Set(['boomerang', 'garland']);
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

/** Whether this is a jump. */
export const isJump = (ability: Ability): ability is DashAbility & Ability => ability.kind === 'dash' && !!ability.jump;

/** What flies to the others when somebody does something good for the team. */
const PRESENTS: Record<NonNullable<BuffAbility['sends']>, ProjectileLook[]> = {
  music: [{ shape: 'note', color: '#ff5da2' }, { shape: 'note', color: '#3fd0ff' }, { shape: 'note', color: '#ffd23f' }],
  hearts: [{ shape: 'heart', color: '#ff4f7d' }],
  melons: [{ shape: 'melon', color: '#4caf50' }],
};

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

/** A model that flies, half its width, and how far it sticks out in front. */
interface Model {
  batch: Batch;
  wide: number;
  nose: number;
}

export class Flights {
  private readonly grid: Grid;
  private readonly layer: Group;
  private readonly particles: Particles;
  private readonly bullets = new Map<number, FlyingBullet>();
  private lobs: FlyingLob[] = [];
  private held: { look: ProjectileLook; hands: Hands; heading: number; left: number; seconds?: number; shots: number; use?: 'drink' | 'type' | 'inflate' | 'swing' | 'float' | 'strum' }[] = [];
  /** Only to look at: what somebody sends to the others. */
  private presents: { look: ProjectileLook; fromX: number; fromY: number; to: () => { x: number; y: number }; age: number; seconds: number }[] = [];
  private readonly models = new Map<string, Model>();
  /** Your own shots and throws that the room did not tell about yet. */
  private early: Early[] = [];
  private earlyLobs: { src: Source; lob: FlyingLob }[] = [];
  /** What comes down at which spot, for the explosion there. */
  private readonly landings = new Map<string, ProjectileLook>();
  /** Something bouncy touched the floor here. */
  onSplash: (x: number, y: number, radius: number, color: string) => void = () => {};
  /** Something hit you on this screen. */
  onTouch: (x: number, y: number, size: number, color: string) => void = () => {};
  /** Everybody who stands on top of a wall. It does not protect them. */
  climbers: () => Body[] = () => [];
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
      for (const ability of abilitiesOf(def)) {
        const flies = ability.kind === 'summon' ? ability.weapon : ability;
        if (flies && 'look' in flies) for (const look of [flies.look, ...(flies.look.others ?? [])]) this.batchFor(look);
        if (flies && 'splits' in flies && flies.splits) this.batchFor(flies.splits.look);
        if ('holds' in ability && ability.holds) this.batchFor(ability.holds);
        if (ability.kind === 'dash' && ability.drops) this.batchFor(ability.drops.look);
        if (ability.kind === 'buff' && ability.sends) for (const look of PRESENTS[ability.sends]) this.batchFor(look);
        if (ability.kind === 'buff' && ability.drinks) this.batchFor(ability.drinks);
        if (ability.kind === 'buff' && ability.hack) this.batchFor(ability.hack.look);
      }
    }
  }

  shoot(event: Shot, spec: Bullet, tint: string, home: Home = () => null, timing: Timing = {}): void {
    this.bullets.set(event.id, this.make(event, spec, tint, home, timing));
  }

  /** Your own shot, before the room knows about it. `src` and the way it flies tell later which one it was. */
  expect(event: Omit<Shot, 't' | 'id' | 'by'>, spec: Bullet, tint: string, home: Home, prey: Prey): void {
    this.early.push({ src: event.src, bullet: this.make({ ...event, t: 'shot', id: this.early.length, by: 0 }, spec, tint, home, { prey }) });
  }

  /** The room says that you shot. Returns false when that is news. */
  answer(event: Shot, spec: Bullet): boolean {
    if (event.bit) return false;
    const heading = toRad(event.a);
    const turned = ({ bullet }: Early) => bullet.flownFrom.dx * Math.cos(heading) + bullet.flownFrom.dy * Math.sin(heading);
    const mine = this.early.filter((e) => e.src === event.src && turned(e) > 0.95);
    if (mine.length === 0) return false;
    // The oldest one that left in this direction.
    const best = mine.reduce((a, b) => (b.bullet.age > a.bullet.age + 0.02 ? b : a.bullet.age > b.bullet.age + 0.02 || turned(a) >= turned(b) ? a : b));
    this.early = this.early.filter((e) => e !== best);
    const { x, y, offX, offY, flown, age, tint, home, prey } = best.bullet;
    const bullet = this.make(event, spec, tint, home, { rush: DT - flown, prey });
    this.fly(bullet, flown, true);
    Object.assign(bullet, { age, offX: x + offX - bullet.x, offY: y + offY - bullet.y });
    this.bullets.set(event.id, bullet);
    return true;
  }

  private make(event: Shot, spec: Bullet, tint: string, home: Home, { rush = 0, prey = null }: Timing): FlyingBullet {
    const heading = toRad(event.a);
    const { others = [] } = spec.look;
    return {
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
      high: blocksShots(this.grid.tileAt(event.x, event.y)),
      home,
      back: false,
      flown: 0,
      rush,
      lead: Math.max(0, rush),
      // What flies on after a hit does not care who is in the way.
      prey: spec.pierce || spec.cloud || spec.skips ? null : prey,
      spent: 0,
      offX: 0,
      offY: 0,
      flownFrom: { dx: Math.cos(heading), dy: Math.sin(heading) },
    };
  }

  /** It hit something, or flew far enough: from here it goes back to its owner. */
  turnBack(id: number, x: number, y: number): Bullet | null {
    const b = this.bullets.get(id);
    if (!b) return null;
    [b.x, b.y, b.back, b.stuck, b.spent, b.rush] = [x, y, true, 0, 0, 0];
    return b.spec;
  }

  /** Splashes on somebody and flies on. */
  splat(id: number, x: number, y: number): void {
    const b = this.bullets.get(id);
    if (b) this.onSplash(x, y, splashOf(b.spec, skipsDone(b)), b.look.color);
  }

  /** `rush`: it comes down so many seconds earlier here than in the room. */
  throw(event: Lob, spec: Thrown, tint: string, rush = 0): void {
    const { others = [] } = spec.look;
    const look = [spec.look, ...others][event.id % (others.length + 1)];
    this.landings.set(`${event.tx} ${event.ty}`, look);
    const [toX, toY, left] = [event.tx, event.ty, Math.max(0.1, event.n * DT - rush)];
    const mine = this.earlyLobs.findIndex(({ src, lob }) => src === event.src && Math.hypot(lob.toX - toX, lob.toY - toY) < 1);
    if (mine >= 0) {
      const [{ lob }] = this.earlyLobs.splice(mine, 1);
      this.lobs.push(Object.assign(lob, { look, toX, toY, left }));
      return;
    }
    this.lobs.push({ spec, look, fromX: event.x, fromY: event.y, toX, toY, tint, age: 0, share: 0, left, rest: rush + LATE });
  }

  /** Your own throw, before the room knows about it. It takes `seconds`. */
  expectThrow(src: Source, spec: Thrown, tint: string, from: { x: number; y: number }, to: { x: number; y: number }, seconds: number): void {
    this.earlyLobs.push({ src, lob: { spec, look: spec.look, fromX: from.x, fromY: from.y, toX: to.x, toY: to.y, tint, age: 0, share: 0, left: seconds, rest: LATE } });
  }

  /** What was thrown at this spot, now that it is there. */
  landed(x: number, y: number): ProjectileLook | undefined {
    const key = `${x} ${y}`;
    const look = this.landings.get(key);
    this.landings.delete(key);
    this.lobs = this.lobs.filter((l) => l.toX !== x || l.toY !== y);
    return look;
  }

  /** Something that is in the hands only for this ability: shaken before it flies, or to shoot with. */
  hold(ability: Ability, hands: Hands, heading: number): void {
    if (ability.kind === 'throw' && ability.shake) this.held.push({ look: ability.look, hands, heading, left: ability.shake, shots: 0, ...(ability.inflates && { use: 'inflate', seconds: ability.shake }) });
    if (ability.kind === 'buff' && ability.drinks) this.held.push({ look: ability.drinks, hands, heading, left: DRINKING, shots: 0, use: 'drink' });
    if (ability.kind === 'buff' && ability.hack) this.held.push({ look: ability.hack.look, hands, heading, left: ability.hack.typing, shots: 0, use: 'type' });
    if (ability.kind === 'punch' && ability.holds) this.held.push({ look: ability.holds, hands, heading, left: SWING, shots: 0, use: 'swing' });
    if (ability.kind === 'dash' && ability.holds) this.held.push({ look: ability.holds, hands, heading, left: ability.range / ability.speed, shots: 0, use: 'float' });
    if (ability.kind === 'shoot' && ability.holds?.shape === 'paddle') this.held.push({ look: ability.holds, hands, heading, left: SWING, shots: 0, use: 'swing' });
    else if (ability.kind === 'shoot' && ability.holds?.shape === 'guitar') this.held.push({ look: ability.holds, hands, heading, left: (ability.bursts ?? 1) * (ability.burstDelay ?? 0.1) + 0.2, shots: 0, use: 'strum' });
    else if (ability.kind === 'shoot' && ability.holds) {
      const delay = ability.burstDelay ?? 0.1;
      this.held.push({ look: ability.holds, hands, heading, left: (ability.bursts ?? 1) * delay + 0.25, shots: delay });
    }
  }

  /** Something for everybody of the team who is close, and a few more that only look nice. Nobody is hit by them. */
  send(sends: NonNullable<BuffAbility['sends']>, from: { x: number; y: number }, radius: number, mates: (() => { x: number; y: number })[]): void {
    const looks = PRESENTS[sends];
    const ways = [...mates];
    for (let i = 0; i < 8; i++) {
      const turn = ((i + Math.random() * 0.6) / 8) * Math.PI * 2;
      const reach = radius * (0.55 + Math.random() * 0.4);
      const spot = { x: from.x + Math.cos(turn) * reach, y: from.y + Math.sin(turn) * reach };
      ways.push(() => spot);
    }
    for (const [i, to] of ways.entries()) this.presents.push({ look: looks[i % looks.length], fromX: from.x, fromY: from.y, to, age: -0.02 * i, seconds: 0.5 + Math.random() * 0.15 });
  }

  /** How many bullets are in the air. */
  get count(): number {
    return this.bullets.size + this.early.length;
  }

  /** Takes a bullet away. Returns what it was, for the splash, or null when you saw that already. */
  stop(id: number): { spec: Bullet; size: number; dx: number; dy: number } | null {
    const bullet = this.bullets.get(id);
    this.bullets.delete(id);
    if (!bullet || bullet.spent > 0) return null;
    if (bullet.spec.skips) this.splash(bullet, skipsDone(bullet));
    return { spec: bullet.spec, size: sizeOf(bullet.spec, bullet.left), dx: bullet.dx, dy: bullet.dy };
  }

  update(dt: number): void {
    for (const { batch } of this.models.values()) batch.begin();
    this.early = this.early.filter(({ bullet: b }) => {
      if (b.age > NO_ANSWER) return false;
      this.move(b, this.meets(b) ? 0 : dt * EASY, dt);
      if (b.spec.cloud) this.drawHaze(b);
      else this.draw(b);
      return true;
    });
    for (const [id, b] of this.bullets) {
      const keep = Math.exp(-dt * 12);
      b.offX *= keep;
      b.offY *= keep;
      if (b.back) {
        if (this.flyHome(b, dt)) this.draw(b);
        else this.bullets.delete(id);
        continue;
      }
      this.move(b, this.hurry(b, dt), dt);
      if (b.spent > 0) {
        b.spent -= dt;
        if (b.left < 0.001 || b.stuck > 0.4) this.bullets.delete(id);
        continue;
      }
      if (b.spec.cloud) {
        if (b.left < 0.001 || b.stuck > 0) b.stays -= dt;
        if (b.stays <= 0) this.bullets.delete(id);
        else this.drawHaze(b);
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
    this.earlyLobs = this.earlyLobs.filter(({ lob }) => lob.age < NO_ANSWER && this.stepLob(lob, dt));
    this.lobs = this.lobs.filter((l) => this.stepLob(l, dt));
    this.presents = this.presents.filter((p) => {
      p.age += dt;
      if (p.age < 0) return true;
      const t = p.age / p.seconds;
      const to = p.to();
      const [x, y] = [p.fromX + (to.x - p.fromX) * t, p.fromY + (to.y - p.fromY) * t];
      if (t >= 1) {
        this.particles.emit({ shape: Shape.Twinkle, x, y, z: 0.5, size: 0.3, grow: 0.05, color: p.look.color, life: 0.3 });
        return false;
      }
      this.batchFor(p.look).put({ x, y, z: 0.7 + Math.sin(t * Math.PI) * 1.1, size: 0.23 * Math.min(1, t * 6, (1 - t) * 8), heading: (-this.side * Math.PI) / 2 + Math.sin(p.age * 9) * 0.4, roll: -0.65 });
      return true;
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
      else if (spot && held.use === 'swing') {
        // From one side to the other, with a bit of a start.
        const t = Math.min(1, (SWING - held.left) / (SWING * 0.7));
        const turn = held.heading + 1.9 - Math.max(0, (t - 0.25) / 0.75) ** 0.7 * 3.8;
        this.batchFor(held.look).put({ x: spot.x + Math.cos(turn) * 0.3, y: spot.y + Math.sin(turn) * 0.3, z: spot.z + 0.02, size: 0.34, heading: turn });
      }
      else if (spot && held.use === 'float') {
        // Right over the head, and it swings a little.
        const sway = Math.sin(held.left * 6) * 0.12;
        this.batchFor(held.look).put({ x: spot.x + sway, y: spot.y, z: spot.z + 0.78, size: 0.56, heading: spot.heading, roll: -Math.PI / 2 + 0.1, tilt: sway });
      }
      else if (spot && held.use === 'strum') {
        // Across the belly: the neck goes up to the side, and the strings look forward.
        const [dx, dy] = [Math.cos(spot.heading), Math.sin(spot.heading)];
        this.batchFor(held.look).put({ x: spot.x - dy * 0.02, y: spot.y + dx * 0.02, z: spot.z - 0.02, size: 0.19, heading: spot.heading - Math.PI / 2, roll: -0.42 + Math.sin(held.left * 20) * 0.04, tilt: 1.15 });
      }
      // Standing up, with the top above the hands.
      else if (spot) this.batchFor(held.look).put({ ...spot, z: spot.z + 0.1, size: 0.17, heading: held.heading, roll: -1.35 + Math.sin(held.left * 34) * 0.25 });
      return spot !== null;
    });
    for (const { batch } of this.models.values()) batch.end();
  }

  /** How long this step is for something that is behind or ahead. */
  private hurry(b: FlyingBullet, dt: number): number {
    if (b.rush >= 0) {
      const more = Math.min(b.rush, dt * 1.3);
      b.rush -= more;
      return dt + more;
    }
    // Yours is there already, but the others are a moment behind: it waits for them right in front of whoever it hits.
    const less = Math.min(-b.rush, this.meets(b) ? dt : dt * (1 - EASY));
    b.rush += less;
    return dt - less;
  }

  /** Does your own shot touch somebody right now? */
  private meets(b: FlyingBullet): boolean {
    if (!b.prey || b.prey.you) return false;
    const size = sizeOf(b.spec, b.left);
    return b.prey.bodies().some((o) => Math.hypot(o.x - b.x, o.y - b.y) <= touchOf(b.spec, size, o.radius));
  }

  /** One step of something thrown. Returns false when it is over. */
  private stepLob(l: FlyingLob, dt: number): boolean {
    l.age += dt;
    if (l.left > 0) {
      l.share += (1 - l.share) * Math.min(1, dt / l.left);
      l.left -= dt;
    } else l.rest -= dt;
    if (l.rest <= 0) return false;
    this.drawLob(l);
    return true;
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

  /** `seconds` in the air, while `dt` go by. */
  private move(b: FlyingBullet, seconds: number, dt: number): void {
    b.age += dt;
    b.flown += seconds;
    this.fly(b, seconds);
  }

  /** `quiet`: on the way to where it is by now, so nobody sees this. */
  private fly(b: FlyingBullet, seconds: number, quiet = false): void {
    if (b.spec.cloud && b.stuck > 0) return;
    if (quiet) b.flown = seconds;
    let travel = Math.min(b.left, paceOf(b.spec, b.left) * seconds);
    while (travel > 1e-6) {
      const hop = Math.min(travel, 0.2);
      travel -= hop;
      const fromX = b.x;
      const fromY = b.y;
      const touched = skipsDone(b);
      glide(b, hop);
      if (!blocksShots(this.grid.tileAt(b.x, b.y))) b.high = false;
      else if (!b.high) b.high = this.climbers().some((o) => distanceToSegment(o.x, o.y, b.x, b.y, b.x + b.dx * b.left, b.y + b.dy * b.left) < o.radius + sizeOf(b.spec, b.left));
      if (!b.high && this.grid.stopsShot(b.x, b.y, b.dx, b.dy, (t) => blocksShots(t) && !(b.spec.breaksWalls && isBreakable(t)))) {
        if (b.bounces <= 0) {
          b.x = fromX;
          b.y = fromY;
          b.stuck += seconds;
          return;
        }
        b.bounces--;
        bounce(this.grid, b, fromX, fromY);
      }
      b.left -= hop;
      if (!quiet && skipsDone(b) > touched) this.splash(b, touched);
      if (!quiet && b.prey?.you && b.spent <= 0) this.touch(b, fromX, fromY);
    }
  }

  /** Did it just run into you? */
  private touch(b: FlyingBullet, fromX: number, fromY: number): void {
    const size = sizeOf(b.spec, b.left);
    const hit = b.prey?.bodies().some((o) => distanceToSegment(o.x, o.y, fromX, fromY, b.x, b.y) <= touchOf(b.spec, size, o.radius));
    if (!hit) return;
    b.prey = null;
    b.spent = b.lead + LATE;
    this.onTouch(b.x + b.dx * size * 0.7, b.y + b.dy * size * 0.7, size, b.look.color);
  }

  private batchFor(look: ProjectileLook): Batch {
    return this.modelFor(look).batch;
  }

  private modelFor(look: ProjectileLook): Model {
    const key = `${look.shape} ${look.friend ?? look.color}`;
    let model = this.models.get(key);
    if (!model) {
      const geometry = flyingThing(look, FAR);
      const outline = look.friend ? 0.1 : look.shape === 'cart' ? 0.05 : 0.16;
      model = { batch: new Batch(geometry, { capacity: 64, outline }), ...measure(geometry, outline) };
      this.models.set(key, model);
      this.layer.add(model.batch.root);
      model.batch.begin();
    }
    return model;
  }

  private draw(b: FlyingBullet): void {
    const { spec, look } = b;
    const { friend, shape } = look;
    // Exactly as wide as what it hits.
    const size = sizeOf(spec, b.left);
    const { batch, wide, nose } = this.modelFor(look);
    const heading = Math.atan2(b.dy, b.dx);
    // It grows out of the muzzle instead of popping up.
    const scale = (size / wide) * Math.min(1, 0.45 + b.age * 9);
    // Something long touches with its tip, and the rest comes after it.
    const behind = SPINNING.has(shape) || WHIRLING.has(shape) ? 0 : Math.max(0, nose * scale - size);
    const [x, y] = [b.x + b.offX - b.dx * behind, b.y + b.offY - b.dy * behind];
    const facing = FACING.has(shape);
    const rolls = ROLLING.has(shape);
    const low = LOW + (HAND - LOW) * Math.max(0, 1 - (b.flown * spec.speed) / 1.6);
    // From 0 in the hands to 1 on the floor.
    const down = TOSSED.has(shape) ? Math.min(1, (b.flown * spec.speed) / (b.reach * 0.62)) : 0;
    if ((rolls || down === 1) && Math.random() < 0.45) this.particles.emit({ shape: Shape.Puff, x: x - b.dx * size, y: y - b.dy * size, z: 0.1, size: 0.16, grow: 0.02, color: '#efe4cf', alpha: 0.8, life: 0.4, dz: 0.8 });
    // The camera looks down at it, so it looks up a little.
    const roll = facing ? -0.75 : down ? down * Math.PI * 2 : SPINNING.has(shape) ? b.age * 14 : rolls ? (b.age * spec.speed) / size : 0;
    const tilt = facing ? Math.sin(b.age * 9) * 0.35 : WOBBLING.has(shape) ? Math.sin(b.age * (size < 0.5 ? 22 : 11)) * 0.5 : 0;
    const z = down ? size + (1 - down) * 0.3 + Math.sin(down * Math.PI) * 0.45 : spec.skips ? size + skipping(b) : rolls ? size : low + (friend ? size * 0.5 : 0);
    batch.put({ x, y, z, size: scale, heading: facing ? (this.side * Math.PI) / 2 : WHIRLING.has(shape) ? b.age * 17 : heading, roll, tilt });
    // A straight line behind something that flies in a curve looks wrong when it is long.
    const length = Math.min(b.age * spec.speed, b.bend ? 0.7 : 0.5 + spec.speed * 0.085);
    if (!spec.skips) this.particles.draw({
      shape: Shape.Trail,
      flat: true,
      x: x - (b.dx * length) / 2,
      y: y - (b.dy * length) / 2,
      z: low - 0.12,
      size,
      stretch: length / 2 / size,
      turn: heading,
      color: b.tint,
      alpha: 0.75,
    });
    if (SLIMY.has(shape)) {
      // One drop flies along, and what falls down stays there for a moment.
      const [ox, oy] = [(Math.random() - 0.5) * size * 1.6, (Math.random() - 0.5) * size * 1.6];
      if (Math.random() < 0.35) this.particles.emit({ shape: Shape.Puff, x: x + ox, y: y + oy, z: HAND, size: size * 0.3, grow: size * 0.12, color: look.color, life: 0.4, gravity: 7 });
      if (Math.random() < 0.12 + size * 0.35) this.particles.emit({ shape: Shape.Puff, flat: true, x: x + ox, y: y + oy, z: 0.025, size: size * 0.2, grow: size * (0.35 + Math.random() * 0.4), color: look.color, alpha: 0.65, life: 1.4 });
    }
    // A soft spot on the floor shows where it really is.
    this.particles.draw({ shape: Shape.Puff, flat: true, x: b.x + b.offX, y: b.y + b.offY, z: 0.03, size, color: '#1b1430', alpha: 0.28 });
  }

  private drawHaze(b: FlyingBullet): void {
    const at = { ...b, x: b.x + b.offX, y: b.y + b.offY };
    if (b.look.shape === 'flame') this.drawFlame(at);
    else this.drawCloud(at);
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
    const t = l.share;
    const x = l.fromX + (l.toX - l.fromX) * t;
    const y = l.fromY + (l.toY - l.fromY) * t;
    const away = Math.hypot(l.toX - l.fromX, l.toY - l.fromY);
    const height = HAND + Math.sin(t * Math.PI) * (1.3 + away * 0.24);
    const heading = Math.atan2(l.toY - l.fromY, l.toX - l.fromX);
    // A balloon floats, swells on the way, and does not turn over.
    const floats = l.look.shape === 'balloon';
    // Bad air stays low and gets bigger.
    const gas = l.look.shape === 'cloud';
    const size = floats ? 0.6 + 0.3 * t : gas ? 0.3 + 0.55 * t : 0.26;
    this.batchFor(l.look).put({ x, y, z: gas ? 0.25 + size * 0.7 : height + (floats ? 0.3 : 0), size, heading: gas ? l.age * 3 : heading, roll: gas ? 0 : floats ? -0.4 + Math.sin(l.age * 6) * 0.15 : l.age * 11, tilt: floats ? Math.sin(l.age * 8) * 0.18 : 0 });
    this.particles.draw({ shape: Shape.Puff, flat: true, x, y, z: 0.03, size: size * 0.92, color: '#1b1430', alpha: 0.3 });
    this.particles.draw({ shape: Shape.Dashes, flat: true, x: l.toX, y: l.toY, z: 0.04, size: l.spec.radius, param: 0.08, color: l.tint, alpha: 0.9 });
    this.particles.draw({ shape: Shape.Area, flat: true, x: l.toX, y: l.toY, z: 0.035, size: l.spec.radius * t, param: 0.02, color: l.tint, alpha: 0.5 });
  }

  dispose(): void {
    for (const { batch } of this.models.values()) batch.dispose();
    this.models.clear();
  }
}
