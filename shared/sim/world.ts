// The match itself: who is where, what flies around, who gets hurt.
// Nothing in here knows about screens or networks. It runs on the server for
// online matches and inside the browser for matches against bots.

import type { Bullet as BulletSpec, DashAbility, HitEffects, Pool as PoolSpec, Reward, SummonAbility, Thrown } from '../brawlers/types.ts';
import {
  BODY_RADIUS,
  BUSH_SIGHT,
  DEFAULT_COOLDOWN,
  DIGGING,
  DT,
  EDGE,
  FIRE_BUFFER,
  MAX_AMMO,
  PICKUP_RADIUS,
  POWER_DAMAGE,
  POWER_HP,
  REGEN_DELAY,
  REGEN_SHARE,
  REVEAL_SECONDS,
  SPAWN_SHIELD,
  TICK_RATE,
  ticks,
} from '../config.ts';
import type { GameMap, Point, Rail } from '../maps/types.ts';
import { angleDelta, clamp, createRandom, distance, distanceToSegment, headingTo, toDeg, toRad, wrapDeg } from '../math.ts';
import type { ModeDef, ModeRules } from '../modes/types.ts';
import { castAbility, hopOn } from './abilities.ts';
import type { GameEvent, PickupKind, Source } from './events.ts';
import {
  abilityOf,
  canWalk,
  type Command,
  type Fighter,
  type Fire,
  isAirborne,
  isClimbing,
  isHacked,
  isStunned,
  isSuper,
  type Motion,
  type Part,
  sharpen,
  type SuperPart,
  walkingSpeed,
} from './fighter.ts';
import { blocksClimbing, blocksShots, blocksWalking, Grid, isBreakable, slide, Tile } from './grid.ts';
import { connect, landingOf, PAD_FLIGHT, STEP_ON, TRAIN, trainOn } from './machines.ts';
import { walk } from './walk.ts';

/** How far apart two people in a hug stand, in tiles. */
const HUG_REACH = 0.8;
/** How much of the damage to a safe counts for the super. */
const SAFE_CHARGE = 0.4;
/** Something that comes back is caught from this far away, in tiles. */
const CATCH = 0.35;

/** So many blocks stand in a wall when the brawler does not say how many. */
const WALL_LENGTH = 5;

/** The tiles of a wall around a spot, right across the way somebody looks. One step is always a whole tile, so nobody slips through. */
export function wallTiles(x: number, y: number, heading: number, count = WALL_LENGTH): { column: number; row: number }[] {
  const [sideX, sideY] = [-Math.sin(heading), Math.cos(heading)];
  const long = Math.max(Math.abs(sideX), Math.abs(sideY));
  return Array.from({ length: count }, (_, i) => {
    const step = i - Math.floor(count / 2);
    return { column: Math.floor(x + (sideX / long) * step), row: Math.floor(y + (sideY / long) * step) };
  });
}

/** A power box, a helper of a brawler, the house where the helpers come from, the safe of a team, or one block of a wall. */
export interface Structure {
  kind: 'box' | 'helper' | 'house' | 'safe' | 'wall';
  id: number;
  team: number;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  facing: number;
  /** The fighter who placed it, or null for a box, and with which ability. */
  owner: Fighter | null;
  src: Part;
  spec: SummonAbility | null;
  until: number;
  /** The next shot, or the next helper that comes out. */
  nextShot: number;
  /** Helpers that are still inside. */
  inside: number;
  /** Digs itself out of the ground until then. */
  buriedUntil: number;
  /** The tile that comes back when a block of a wall is gone. */
  floor: number;
}

export type Unit = Fighter | Structure;

export interface FlyingBullet {
  id: number;
  /** The step in which it was shot. */
  born: number;
  owner: Fighter;
  src: Source;
  spec: BulletSpec;
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** How far it flies in all, and how much of that is left. */
  reach: number;
  left: number;
  /** Radians between where it starts to and where it ends up. 0 flies straight. */
  bend: number;
  bounces: number;
  /** How many more enemies it can go on to. */
  leaps: number;
  /** On the way back to its owner. */
  back: boolean;
  /** Who it touched, and the step from which it can hurt them again. */
  hit: Map<number, number>;
  /** Steps that a cloud still hangs in the air after it stopped. */
  stays: number;
  stopped: boolean;
  /** Flies over the wall below it: somebody on top of that wall shot it, or is about to be hit by it. */
  high: boolean;
}

export interface Lob {
  id: number;
  owner: Fighter;
  src: Source;
  spec: Thrown;
  x: number;
  y: number;
  lands: number;
}

export interface ActivePool {
  id: number;
  owner: Fighter;
  src: Source;
  spec: PoolSpec;
  x: number;
  y: number;
  until: number;
  next: number;
}

export interface Pickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  /** Where it popped out of, for the little hop on screen. */
  fromX: number;
  fromY: number;
  /** Nobody can take it before this step. */
  ready: number;
}

interface Scheduled {
  at: number;
  owner: Fighter;
  run: () => void;
}

/** What runs people over: from so far behind the middle to so far ahead, and this far to both sides. The same as what you see. */
const BUMPER = {
  scooter: { behind: 0.2, ahead: 0.25, wide: 0.42 },
  snowboard: { behind: 0.4, ahead: 0.4, wide: 0.35 },
  dribble: { behind: 0, ahead: 0.5, wide: 0.45 },
  tractor: { behind: 0.5, ahead: 0.6, wide: 0.55 },
  'cargo ship': { behind: 0.65, ahead: 0.85, wide: 0.65 },
} as const;

/** Pools and burns hurt this often. */
const PULSE = ticks(0.5);

export class World {
  tick = 0;
  /** Nobody can move or attack before this step (the "3, 2, 1"). */
  frozenUntil = 0;
  readonly map: GameMap;
  readonly grid: Grid;
  readonly mode: ModeDef;
  readonly rules: ModeRules;
  readonly random: () => number;

  readonly fighters: Fighter[];
  structures: Structure[] = [];
  pools: ActivePool[] = [];
  pickups: Pickup[] = [];
  /** Tiles destroyed so far, for players who join late. */
  readonly broken: number[] = [];

  /** What happened since the last time somebody emptied this list. */
  events: GameEvent[] = [];
  /** These go up when a list changes, so it is only sent when needed. */
  version = { structures: 1, pools: 1, pickups: 1 };

  private readonly soloSpots: Point[];
  /** One corner of the map for every small team. */
  private readonly corners: Point[];
  /** Everything that flies right now, straight or in a high arc. */
  bullets: FlyingBullet[] = [];
  lobs: Lob[] = [];
  private scheduled: Scheduled[] = [];
  /** Whoever goes out right now was hit by a train. */
  private crashed = false;
  private nextId = 100;

  constructor(map: GameMap, mode: ModeDef, fighters: Fighter[], seed: number) {
    this.map = map;
    this.grid = new Grid(map.width, map.height, map.tiles);
    connect(this.grid, map);
    this.mode = mode;
    this.fighters = fighters;
    this.random = createRandom(seed);
    this.soloSpots = spreadOut(map.soloSpawns, fighters.length);
    this.corners = cornersOf(map, new Set(fighters.map((f) => f.team)).size, this.random);
    for (const f of fighters) this.spawn(f, true);
    this.rules = mode.create(this);
  }

  newId(): number {
    return this.nextId++;
  }

  // --------------------------------------------------------------- stepping

  /** Moves everything forward by one step. Player commands are applied before this. */
  step(): void {
    this.tick++;
    this.runScheduled();
    for (const f of this.fighters) this.stepFighter(f);
    for (const rail of this.map.rails) this.stepTrain(rail);
    this.stepStructures();
    this.stepBullets();
    this.stepLobs();
    this.stepPools();
    this.collectPickups();
    if (!this.rules.result) this.rules.step();
  }

  /** One step worth of what a player asked for. */
  command(f: Fighter, command: Command): void {
    if (!f.alive || this.tick < this.frozenUntil || this.rules.result) return;
    if (canWalk(f, this.tick)) {
      Object.assign(f, walk(this.grid, f, command.move, walkingSpeed(f, this.tick), isClimbing(f, this.tick)));
      // Keep looking at the target for a moment after attacking.
      if (command.move >= 0 && this.tick - f.lastAttack > ticks(0.35)) f.facing = command.move;
    }
    if (f.motion?.kind === 'jump') f.motion.steer = command.move;
    if (command.fire && !this.fire(f, command.fire)) {
      f.queued = { ...command.fire, until: this.tick + ticks(FIRE_BUFFER) };
    }
  }

  /** Uses the attack, super or gadget. Returns false when it is not possible right now. */
  private fire(f: Fighter, fire: Fire): boolean {
    if (fire.slot === 4) return this.useGadget(f, fire);
    if (!f.alive || f.motion || isStunned(f, this.tick) || f.busyUntil > this.tick) return false;
    if (fire.slot === 1 && (f.charge < 1 || isHacked(f, this.tick))) return false;
    const angle = wrapDeg(fire.angle);

    if (f.hasBall) {
      this.markAttack(f, angle, DEFAULT_COOLDOWN);
      this.rules.kick?.(f, { ...fire, angle });
      if (fire.slot === 1) f.charge = 0;
      return true;
    }

    if (fire.slot === 0 && f.ammo < 1) return false;
    const part = fire.slot === 0 ? f.next : f.upcoming;
    const ability = abilityOf(f.def, part);
    if (fire.slot === 0) {
      f.ammo -= 1;
      if (f.def.secondAttack) f.next = (f.def.random ? this.random() < 0.5 : f.next) ? 0 : 3;
    } else {
      f.charge = 0;
      f.upcoming = this.anySuper(f);
    }
    this.markAttack(f, angle, (ability.cooldown ?? DEFAULT_COOLDOWN) / this.rate(f));
    this.events.push({ t: 'fire', id: f.id, slot: part, a: Math.round(angle) });
    castAbility(this, f, ability, part, angle, Math.max(0, fire.distance));
    for (const perk of f.perks) this.reward(f, fire.slot === 1 ? perk.afterSuper : perk.afterAttack);
    return true;
  }

  /** The green button. It works at any moment, also right after an attack, but not in the air and not while somebody holds them. */
  private useGadget(f: Fighter, { angle, distance: away }: Fire): boolean {
    const { gadget } = f.def;
    if (!gadget || !f.alive || f.motion || this.tick < f.gadgetAt || isStunned(f, this.tick) || isHacked(f, this.tick)) return false;
    // The football stays behind: it would get stuck on a wall, and a teleport into the goal is no fun.
    this.rules.dropBall?.(f);
    f.gadgetsUsed++;
    f.gadgetAt = this.tick + ticks(gadget.recharge);
    const heading = wrapDeg(angle);
    // Whoever only does something good does not show up in a bush, and does not turn around.
    if (gadget.kind === 'buff') f.queued = null;
    else this.markAttack(f, heading, gadget.cooldown ?? DEFAULT_COOLDOWN);
    if (gadget.kind === 'buff' && gadget.cooldown) f.busyUntil = this.tick + ticks(gadget.cooldown);
    this.events.push({ t: 'fire', id: f.id, slot: 4, a: Math.round(heading) });
    castAbility(this, f, gadget, 4, heading, Math.max(0, away));
    return true;
  }

  /** Which super comes next. Most brawlers have only one. */
  private anySuper(f: Fighter): SuperPart {
    const parts = ([1, 6, 7] as const).slice(0, 1 + (f.def.otherSupers?.length ?? 0));
    return parts[Math.floor(this.random() * parts.length)];
  }

  /** From here to there in no time. */
  port(f: Fighter, to: Point): void {
    this.events.push({ t: 'port', id: f.id, x: round(f.x), y: round(f.y), tx: round(to.x), ty: round(to.y), own: 1 });
    Object.assign(f, { x: to.x, y: to.y, vx: 0, vy: 0 });
  }

  /** Takes back the last few seconds: the place, and the health if that was more. */
  rewind(f: Fighter): void {
    const [then] = f.past;
    if (!then) return;
    f.past = [];
    f.burn = f.slow = null;
    this.port(f, this.grid.nearestFit(then.x, then.y, BODY_RADIUS));
    this.heal(f, then.hp - f.hp, f);
  }

  /** The time on the walls is over: down to the closest free place. */
  private climbDown(f: Fighter): void {
    f.climbUntil = 0;
    Object.assign(f, this.grid.nearestFit(f.x, f.y, BODY_RADIUS));
  }

  /** How many of the things that come back are still in the air. */
  private thrown(f: Fighter): number {
    if (f.def.attack.kind !== 'shoot' || !f.def.attack.returns) return 0;
    return this.bullets.reduce((sum, b) => sum + (b.owner === f && b.src === 0 ? 1 : 0), 0);
  }

  /** How fast somebody attacks and reloads. 1 is normal. */
  private rate(f: Fighter): number {
    return f.pump && f.pump.until > this.tick ? 1 + f.pump.rate : 1;
  }

  /** How hard somebody hits. 1 is normal. */
  private strength(f: Fighter): number {
    return (1 + f.power * POWER_DAMAGE) * (f.pump && f.pump.until > this.tick ? 1 + f.pump.damage : 1) * (1 + f.edge.damage);
  }

  private markAttack(f: Fighter, angle: number, cooldown: number): void {
    f.queued = null;
    f.facing = angle;
    f.busyUntil = this.tick + ticks(cooldown);
    f.lastAttack = this.tick;
    f.revealedUntil = Math.max(f.revealedUntil, this.tick + ticks(REVEAL_SECONDS));
    // Attacking ends the safety you get after coming back.
    f.immuneUntil = 0;
  }

  /** Runs something later, unless the fighter is knocked out or stunned by then. */
  later(owner: Fighter, delaySeconds: number, run: () => void): void {
    this.scheduled.push({ at: this.tick + Math.max(1, ticks(delaySeconds)), owner, run });
  }

  private runScheduled(): void {
    if (this.scheduled.length === 0) return;
    const due = this.scheduled.filter((s) => s.at <= this.tick);
    this.scheduled = this.scheduled.filter((s) => s.at > this.tick);
    for (const s of due) if (s.owner.alive && !isStunned(s.owner, this.tick)) s.run();
  }

  // --------------------------------------------------------------- fighters

  private stepFighter(f: Fighter): void {
    const { tick } = this;
    if (!f.alive) {
      if (f.respawnAt >= 0 && tick >= f.respawnAt) this.spawn(f, false);
      return;
    }
    if (f.queued) {
      const queued = f.queued;
      if (queued.until < tick) f.queued = null;
      else if (this.fire(f, queued)) f.queued = null;
    }
    if (f.climbUntil && !isClimbing(f, tick) && !f.motion) this.climbDown(f);
    const back = f.def.gadget?.kind === 'buff' && f.def.gadget.rewinds;
    if (back && f.past.push({ x: f.x, y: f.y, hp: f.hp }) > ticks(back.seconds)) f.past.shift();
    if (f.perks.length > 0) this.stepPerks(f);
    const room = f.magazine - this.thrown(f);
    if (f.ammo < room) f.ammo = Math.min(room, f.ammo + (DT * this.rate(f) * (1 + f.edge.reload)) / f.def.reload);
    if (f.motion || isStunned(f, tick)) f.vx = f.vy = 0;
    if (f.motion) this.stepMotion(f);
    else this.stepOn(f);
    if (f.ride) this.stepRide(f, f.ride);
    if (f.dance) this.stepDance(f, f.dance);
    if (f.burn && tick >= f.burn.next) {
      const burn = f.burn;
      burn.next = tick + PULSE;
      if (--burn.hits <= 0) f.burn = null;
      this.hurt(f, burn.perHit, burn.by, false);
      if (!f.alive) return;
    }
    const quiet = tick - Math.max(f.lastHurt, f.lastAttack) >= ticks(REGEN_DELAY);
    if (!quiet) f.nextRegen = tick;
    else if (f.hp < f.maxHp && tick >= f.nextRegen) {
      f.nextRegen = tick + TICK_RATE;
      this.heal(f, f.maxHp * REGEN_SHARE * (1 + f.edge.healing), null);
    }
  }

  /** Everything that star powers and add-ons do by themselves. */
  private stepPerks(f: Fighter): void {
    const inBush = this.grid.inBush(f.x, f.y);
    sharpen(f, inBush, this.structures.some((s) => s.alive && s.owner === f));
    // What happens bit by bit happens twice a second, but not for everybody at the same time.
    const pulse = (this.tick + f.id * 4) % PULSE === 0;
    const share = PULSE / TICK_RATE;
    for (const { shield, calm, bush, aura } of f.perks) {
      if (shield && f.shield < f.maxShield && this.tick - f.lastHurt >= ticks(shield.wait)) {
        if (f.shield === 0) this.events.push({ t: 'perk', id: f.id, k: 'shield' });
        // It takes a second to grow back.
        f.shield = Math.min(f.maxShield, f.shield + shield.hp * DT);
      }
      if (!pulse) continue;
      if (calm) this.heal(f, (f.maxHp * calm * share) / 100, null);
      if (bush?.heal && inBush && !isAirborne(f)) this.heal(f, (f.maxHp * bush.heal * share) / 100, null);
      if (!aura) continue;
      for (const enemy of this.fighters) {
        if (!enemy.alive || enemy.team === f.team || isAirborne(enemy) || distance(f.x, f.y, enemy.x, enemy.y) > aura.radius) continue;
        if (!this.grid.clearShot(f.x, f.y, enemy.x, enemy.y)) continue;
        if (aura.damage) this.hurt(enemy, aura.damage * share * this.strength(f), f, false);
        if (aura.charge) f.charge = Math.min(1, f.charge + (aura.charge * share) / 100);
      }
    }
  }

  /** Hands out what a star power promises after an attack, a super or a knockout. */
  private reward(f: Fighter, reward: Reward | undefined): void {
    if (!reward || !f.alive) return;
    const { heal, ammo, charge, speed, armor, damage } = reward;
    const { tick } = this;
    if (heal) this.heal(f, (f.maxHp * heal) / 100, null);
    if (ammo) f.ammo = Math.min(f.magazine, f.ammo + (ammo * f.magazine) / MAX_AMMO);
    if (charge) f.charge = Math.min(1, f.charge + charge / 100);
    // Nothing that is already better gets worse.
    if (speed && !(f.haste && f.haste.until > tick && f.haste.share > speed.percent / 100)) f.haste = { share: speed.percent / 100, until: tick + ticks(speed.seconds) };
    if (armor && !(f.guard && f.guard.until > tick && f.guard.share > armor.percent / 100)) f.guard = { share: armor.percent / 100, until: tick + ticks(armor.seconds) };
    if (damage && !(f.pump && f.pump.until > tick)) f.pump = { damage: damage.percent / 100, rate: 0, until: tick + ticks(damage.seconds) };
  }

  /** Runs over whoever is in the way, but not the same one again right away. */
  private stepRide(f: Fighter, ride: NonNullable<Fighter['ride']>): void {
    if (this.tick >= ride.until) {
      f.ride = null;
      return;
    }
    if (!ride.damage) return;
    const { ahead, behind, wide } = BUMPER[ride.as ?? 'scooter'];
    const [cx, cy] = [Math.cos(toRad(f.facing)), Math.sin(toRad(f.facing))];
    for (const enemy of [...this.enemiesOf(f.team)]) {
      if (this.tick < (ride.hit.get(enemy.id) ?? 0)) continue;
      if (distanceToSegment(enemy.x, enemy.y, f.x - cx * behind, f.y - cy * behind, f.x + cx * ahead, f.y + cy * ahead) > wide + enemy.radius) continue;
      ride.hit.set(enemy.id, this.tick + ticks(0.9));
      this.strike(f, ride.slot, enemy, ride.damage, ride.effects, enemy.x - f.x, enemy.y - f.y);
    }
  }

  /** Hits everybody around on every beat. Whoever is stunned misses the beat. */
  private stepDance(f: Fighter, dance: NonNullable<Fighter['dance']>): void {
    if (this.tick >= dance.until) f.dance = null;
    else if (this.tick >= dance.next) {
      dance.next = this.tick + ticks(dance.every);
      if (f.stunUntil <= this.tick) this.swing(f, dance.slot, f.facing, dance.radius, 360, dance.damage, dance.effects);
    }
  }

  private hug(f: Fighter, target: Fighter, ability: DashAbility, slot: Part): void {
    const { seconds, squeezes } = ability.hugs ?? { seconds: 1, squeezes: 1 };
    f.facing = toDeg(Math.atan2(target.y - f.y, target.x - f.x));
    f.motion = { kind: 'hug', target, until: this.tick + ticks(seconds), next: this.tick + ticks(seconds / squeezes), left: squeezes, ability, slot };
    this.stepHug(f, f.motion);
  }

  /** Nobody gets out of this one, unless somebody else shoves the hugger away. */
  private stepHug(f: Fighter, hug: Extract<Motion, { kind: 'hug' }>): void {
    const { target, ability, slot } = hug;
    if (!target.alive || this.rules.result) {
      f.motion = null;
      return;
    }
    const heading = toRad(f.facing);
    const [dx, dy] = [Math.cos(heading), Math.sin(heading)];
    target.motion = null;
    target.ride = null;
    target.dance = null;
    target.climbUntil = 0;
    target.facing = wrapDeg(f.facing + 180);
    this.stun(target, 0.1);
    // Arm in arm, as far as walls allow.
    Object.assign(target, slide(this.grid, f.x, f.y, dx * HUG_REACH, dy * HUG_REACH, BODY_RADIUS));
    if (this.tick < hug.next) return;
    hug.left--;
    hug.next += ticks((ability.hugs?.seconds ?? 1) / (ability.hugs?.squeezes ?? 1));
    const last = hug.left <= 0 || this.tick >= hug.until;
    if (last) f.motion = null;
    this.strike(f, slot, target, ability.damage / (ability.hugs?.squeezes ?? 1), last ? ability.effects : undefined, dx, dy);
  }

  /** Jump pads and teleporters under their feet. */
  private stepOn(f: Fighter): void {
    const { pads, portals } = this.map;
    if (pads.length + portals.length === 0 || !canWalk(f, this.tick)) return;
    const at = portals.find((p) => distance(p.x, p.y, f.x, f.y) < STEP_ON);
    // Off it and on again, or everybody would go back and forth.
    if (!at) f.ported = false;
    else if (!f.ported) {
      const { x, y } = portals[at.to];
      this.events.push({ t: 'port', id: f.id, x: round(f.x), y: round(f.y), tx: x, ty: y });
      Object.assign(f, { x, y, ported: true });
      return;
    }
    const pad = pads.find((p) => distance(p.x, p.y, f.x, f.y) < STEP_ON);
    if (!pad) return;
    const to = landingOf(this.grid, pad);
    const n = ticks(PAD_FLIGHT);
    f.motion = { kind: 'jump', fromX: f.x, fromY: f.y, toX: to.x, toY: to.y, start: this.tick, until: this.tick + n, ability: null, slot: 0, prey: null, hops: 0, steer: -1 };
    f.facing = wrapDeg(toDeg(Math.atan2(pad.dy, pad.dx)));
    this.events.push({ t: 'jump', id: f.id, tx: round(to.x), ty: round(to.y), n, pad: 1 });
  }

  /** The train runs over everybody who stands in its way, whatever their team. */
  private stepTrain(rail: Rail): void {
    const step = this.tick - this.frozenUntil;
    const { head, way, wait } = trainOn(rail, this.map, step);
    if (wait > 0) return;
    const length = rail.across ? this.map.width : this.map.height;
    /** Is this place under the train? */
    const under = (x: number, y: number, radius: number) => {
      const [along, side] = rail.across ? [x, y - rail.at] : [y, x - rail.at];
      const behind = head - (way === 1 ? along : length - along);
      return Math.abs(side) < TRAIN.half + radius * 0.6 && behind > -radius && behind < TRAIN.length;
    };
    for (const f of this.fighters) {
      if (!f.alive || isAirborne(f) || f.immuneUntil > this.tick || f.runOver > this.tick || !under(f.x, f.y, f.radius)) continue;
      f.runOver = this.tick + ticks(1.5);
      this.crashed = true;
      this.hurt(f, TRAIN.damage, null, false);
      this.crashed = false;
      if (!f.alive) continue;
      // Off to the closer side, and a bit along with it.
      const off = (rail.across ? f.y : f.x) >= rail.at ? 1 : -1;
      this.push(f, rail.across ? way * 0.8 : off, rail.across ? off : way * 0.8, 2.6);
    }
    for (const s of this.structures) if (s.alive && s.kind !== 'box' && s.kind !== 'safe' && s.kind !== 'wall' && under(s.x, s.y, s.radius)) this.hurt(s, 99999, null, false);
  }

  private stepMotion(f: Fighter): void {
    const motion = f.motion;
    if (!motion) return;
    if (motion.kind === 'hug') {
      this.stepHug(f, motion);
      return;
    }
    if (motion.kind === 'jump') {
      this.hunt(f, motion);
      const t = clamp((this.tick - motion.start) / (motion.until - motion.start), 0, 1);
      f.x = motion.fromX + (motion.toX - motion.fromX) * t;
      f.y = motion.fromY + (motion.toY - motion.fromY) * t;
      if (t >= 1) {
        f.motion = null;
        const { ability, slot } = motion;
        if (ability && !ability.drops) this.explode(f, slot, f.x, f.y, ability.radius ?? 1.5, ability.damage, ability.effects, ability.breaksWalls);
        if (motion.hops > 0 && f.alive && !this.rules.result) hopOn(this, f, motion);
      }
      return;
    }

    if (motion.kind === 'dash' && motion.ability.breaksWalls) {
      this.breakAround(f.x + motion.dx * 2, f.y + motion.dy * 2, BODY_RADIUS + 0.35, f);
    }
    const next = slide(this.grid, f.x, f.y, motion.dx, motion.dy, BODY_RADIUS, isClimbing(f, this.tick) ? blocksClimbing : blocksWalking);
    const moved = distance(f.x, f.y, next.x, next.y);
    f.x = next.x;
    f.y = next.y;
    if (motion.kind === 'dash') {
      for (const enemy of this.enemiesOf(f.team)) {
        if (motion.hit.has(enemy.id) || distance(f.x, f.y, enemy.x, enemy.y) > BODY_RADIUS + enemy.radius + 0.15) continue;
        motion.hit.add(enemy.id);
        if (motion.ability.hugs && enemy.kind === 'fighter') {
          if (enemy.immuneUntil > this.tick) continue;
          this.hug(f, enemy, motion.ability, motion.slot);
          return;
        }
        if (motion.ability.damage > 0) this.strike(f, motion.slot, enemy, motion.ability.damage, motion.ability.effects, motion.dx, motion.dy);
      }
    }
    const blocked = moved < Math.hypot(motion.dx, motion.dy) * 0.3;
    if (this.tick >= motion.until || blocked) {
      f.motion = null;
      if (motion.kind === 'dash' && motion.ability.radius) {
        const { ability, slot } = motion;
        this.explode(f, slot, f.x, f.y, motion.ability.radius, ability.damage, ability.effects, ability.breaksWalls);
      }
    }
  }

  /** Steers a jump after its prey. The last moment is fixed, so whoever is quick can get away. */
  private hunt(f: Fighter, jump: Motion & { kind: 'jump' }): void {
    const { prey, ability } = jump;
    if (!prey || !ability) return;
    const spot = this.grid.nearestFit(prey.x, prey.y, BODY_RADIUS);
    const far = distance(jump.fromX, jump.fromY, spot.x, spot.y) > ability.range + 2;
    const lost = far || !prey.alive || !this.isVisible(f.team, prey);
    if (!lost) {
      jump.toX = spot.x;
      jump.toY = spot.y;
    }
    if (!lost && jump.until - this.tick > ticks(0.5)) return;
    jump.prey = null;
    this.events.push({ t: 'land', id: f.id, x: jump.toX, y: jump.toY, n: jump.until - this.tick });
  }

  /** The closest enemy brawler to a spot who is not hidden from this fighter. */
  closestSeen(f: Fighter, x: number, y: number, reach: number): Fighter | null {
    let best: Fighter | null = null;
    for (const enemy of this.fighters) {
      if (!enemy.alive || enemy.team === f.team || !this.isVisible(f.team, enemy)) continue;
      const away = distance(x, y, enemy.x, enemy.y);
      if (away > reach) continue;
      best = enemy;
      reach = away;
    }
    return best;
  }

  /** Puts a fighter on their starting place, healthy and ready. */
  spawn(f: Fighter, first: boolean): void {
    const { center, teamSpawns } = this.map;
    let spot: Point;
    if (this.mode.teams) {
      // Fill the places from the middle outwards.
      const spots = teamSpawns[f.team];
      const place = this.fighters.filter((other) => other.team === f.team).indexOf(f);
      // On the training ground everybody has their own place.
      const own = this.mode.dummies ? spots[place] : undefined;
      const offset = Math.ceil(place / 2) * (place % 2 === 0 ? 1 : -1);
      const index = Math.floor((spots.length - 1) / 2) + offset;
      spot = own ?? spots[((index % spots.length) + spots.length) % spots.length];
      f.facing = f.team === 0 ? 270 : 90;
    } else if (this.mode.group) {
      const team = this.fighters.filter((other) => other.team === f.team);
      const partner = team.find((other) => other !== f && other.alive);
      if (first || !partner) {
        const teams = [...new Set(this.fighters.map((other) => other.team))].sort((a, b) => a - b);
        const corner = this.corners[teams.indexOf(f.team) % this.corners.length];
        // Next to each other, on the way to the middle.
        const place = team.indexOf(f);
        spot = {
          x: corner.x + (place === 1 ? 1.5 * Math.sign(center.x - corner.x) : 0),
          y: corner.y + (place === 2 ? 1.5 * Math.sign(center.y - corner.y) : 0),
        };
      } else spot = { x: partner.x + (partner.x < center.x ? 1 : -1), y: partner.y };
      f.facing = Math.round(headingTo(spot.x, spot.y, center.x, center.y));
    } else {
      spot = this.soloSpots[f.id % this.soloSpots.length];
      f.facing = Math.round(headingTo(spot.x, spot.y, center.x, center.y));
    }
    const free = this.grid.nearestFit(spot.x, spot.y, BODY_RADIUS);
    f.x = free.x;
    f.y = free.y;
    f.alive = true;
    f.hackedUntil = 0;
    f.ride = null;
    f.dance = null;
    f.doubleUntil = 0;
    f.climbUntil = 0;
    f.standsUntil = 0;
    // The gadget goes on recharging, but whoever got stronger with every one starts again.
    f.gadgetsUsed = 0;
    f.past = [];
    f.upcoming = this.anySuper(f);
    f.respawnAt = -1;
    f.hp = f.maxHp;
    f.shield = f.maxShield;
    f.nextDodge = 0;
    f.snacked = false;
    f.ammo = f.magazine;
    f.immuneUntil = first ? 0 : this.tick + ticks(SPAWN_SHIELD);
    if (!first) this.events.push({ t: 'spawn', id: f.id });
  }

  /** Can this team see the fighter, or does a bush or a super hide them? */
  isVisible(team: number, f: Fighter): boolean {
    if (f.team === team || f.revealedUntil > this.tick || f.hasBall) return true;
    if (f.unseenUntil <= this.tick && (!this.grid.inBush(f.x, f.y) || isAirborne(f))) return true;
    return this.fighters.some((o) => o.team === team && o.alive && distance(o.x, o.y, f.x, f.y) < BUSH_SIGHT);
  }

  // ------------------------------------------------------- hurting and healing

  *enemiesOf(team: number): Generator<Unit> {
    for (const f of this.fighters) if (f.alive && f.team !== team && !isAirborne(f)) yield f;
    for (const s of this.structures) if (s.alive && s.team !== team) yield s;
  }

  /** Takes health away. `charges` tells whether it fills the attacker's super, `struck` whether something really hit them. */
  hurt(target: Unit, amount: number, by: Fighter | null, charges: boolean, struck = false): number {
    if (!target.alive || this.rules.result) return 0;
    if (target.kind === 'fighter') {
      if (target.immuneUntil > this.tick || isAirborne(target)) return 0;
      if (target.guard && target.guard.until > this.tick) amount *= 1 - target.guard.share;
      amount *= 1 - target.edge.armor;
      target.lastHurt = this.tick;
      target.revealedUntil = Math.max(target.revealedUntil, this.tick + ticks(REVEAL_SECONDS));
    } else {
      this.version.structures++;
    }
    amount = Math.max(1, Math.round(amount));
    let shielded = 0;
    if (target.kind === 'fighter' && target.shield > 0) {
      shielded = Math.min(amount, target.shield);
      target.shield -= shielded;
      // A last crumb of it is no use to anybody.
      if (target.shield < 1) {
        target.shield = 0;
        this.events.push({ t: 'perk', id: target.id, k: 'crack' });
      }
    }
    // Somebody with an extra life keeps the last bit of it.
    const last = target.kind === 'fighter' && target.standsUntil > this.tick ? 1 : 0;
    const taken = Math.min(Math.round(amount - shielded), target.hp - last);
    const dealt = Math.round(shielded + taken);
    target.hp -= taken;
    this.events.push({ t: 'hit', id: target.id, n: amount, by: by?.id ?? -1, ...(struck && { struck: 1 as const }) });
    if (by && by !== target) {
      if (target.kind === 'fighter') by.stats.damage += dealt;
      by.foe = { unit: target, at: this.tick };
      if (charges && target.kind !== 'box') by.charge = Math.min(1, by.charge + (dealt * (target.kind === 'safe' || target.kind === 'wall' ? SAFE_CHARGE : 1) * (1 + by.edge.charge)) / by.def.super.charge);
    }
    if (target.hp <= 0) this.knockOut(target, by === target ? null : by);
    else if (target.kind === 'fighter' && !target.snacked) this.snack(target);
    return dealt;
  }

  /** A bite at the last moment, for whoever has a sandwich with them. */
  private snack(f: Fighter): void {
    const snack = f.perks.find((perk) => perk.snack)?.snack;
    if (!snack || (f.hp / f.maxHp) * 100 >= snack.below) return;
    f.snacked = true;
    this.events.push({ t: 'perk', id: f.id, k: 'snack' });
    this.heal(f, (f.maxHp * snack.heal) / 100, null);
  }

  /** Lets one hit fly past somebody who is good at that. */
  private dodges(f: Fighter): boolean {
    const every = f.perks.find((perk) => perk.dodge)?.dodge;
    if (!every || this.tick < f.nextDodge || f.immuneUntil > this.tick) return false;
    f.nextDodge = this.tick + ticks(every);
    this.events.push({ t: 'perk', id: f.id, k: 'dodge' });
    return true;
  }

  heal(f: Fighter, amount: number, by: Fighter | null): void {
    if (!f.alive || this.rules.result) return;
    const given = Math.min(Math.round(amount), f.maxHp - f.hp);
    if (given <= 0) return;
    f.hp += given;
    if (by) by.stats.healing += given;
    this.events.push({ t: 'heal', id: f.id, n: given });
  }

  /** A hit from an ability: damage plus everything else it does. (dx, dy) is where it came from. */
  strike(
    by: Fighter,
    src: Source,
    target: Unit,
    damage: number,
    effects: HitEffects | undefined,
    dx: number,
    dy: number,
  ): void {
    const wasImmune = target.kind === 'fighter' && target.immuneUntil > this.tick;
    if (target.kind === 'fighter' && this.dodges(target)) return;
    const { grudge } = by.def;
    if (grudge && target.kind === 'fighter' && target.def.id === grudge.against) damage *= 1 + grudge.percent / 100;
    const dealt = this.hurt(target, damage * this.strength(by), by, src === 0 || src === 3, true);
    if (target.kind === 'fighter' && target.alive && !wasImmune) {
      for (const { sight } of by.perks) if (sight) target.revealedUntil = Math.max(target.revealedUntil, this.tick + ticks(REVEAL_SECONDS + sight));
    }
    if (!effects || wasImmune) return;
    if (effects.lifesteal) this.heal(by, dealt * effects.lifesteal, by);
    if (target.kind !== 'fighter' || !target.alive) return;
    /** What gets through to those who are not easily moved. */
    const through = 1 - target.edge.tough;
    if (effects.slow && through > 0) this.slow(target, effects.slow);
    if (effects.stun && through > 0) this.stun(target, effects.stun * through);
    if (effects.burn) this.ignite(target, effects.burn, by);
    if (effects.knockback && effects.knockback > 0 && through > 0) this.push(target, dx, dy, effects.knockback * through);
    if (effects.knockback && effects.knockback < 0 && through > 0) {
      // Until they stand right in front, and not further.
      const [x, y] = [by.x - target.x, by.y - target.y];
      this.push(target, x, y, Math.min(-effects.knockback * through, Math.max(0, Math.hypot(x, y) - by.radius - target.radius - 0.1)));
    }
  }

  private ignite(f: Fighter, { damage, seconds, poison, smoke }: NonNullable<HitEffects['burn']>, by: Fighter): void {
    const hits = Math.max(1, Math.round(ticks(seconds) / PULSE));
    // A small flame does not put out a bigger one.
    if (f.burn && f.burn.hits * f.burn.perHit > damage) return;
    f.burn = { perHit: damage / hits, hits, next: this.tick + PULSE, by, poison, smoke };
  }

  private slow(f: Fighter, { percent, seconds }: { percent: number; seconds: number }): void {
    if (f.edge.tough < 1) f.slow = { share: (percent / 100) * (1 - f.edge.tough), until: this.tick + ticks(seconds) };
  }

  private stun(f: Fighter, seconds: number): void {
    f.stunUntil = Math.max(f.stunUntil, this.tick + ticks(seconds));
    if (f.motion?.kind === 'dash' || f.motion?.kind === 'hug') f.motion = null;
    this.rules.dropBall?.(f);
  }

  /** Shoves a fighter along (dx, dy) by a number of tiles. */
  private push(f: Fighter, dx: number, dy: number, tiles: number): void {
    const length = Math.hypot(dx, dy);
    if (length < 1e-6 || isAirborne(f)) return;
    const steps = ticks(0.12 + Math.abs(tiles) * 0.05);
    f.motion = {
      kind: 'push',
      dx: ((dx / length) * tiles) / steps,
      dy: ((dy / length) * tiles) / steps,
      until: this.tick + steps,
    };
    this.rules.dropBall?.(f);
  }

  /** Turns off the supers and gadgets of all enemies. Those who are close cannot move for a moment, also behind a wall. */
  hack(by: Fighter, seconds: number, stun?: { radius: number; seconds: number }): void {
    this.events.push({ t: 'hack', id: by.id });
    for (const f of this.fighters) {
      if (!f.alive || f.team === by.team) continue;
      f.hackedUntil = this.tick + ticks(seconds);
      const reached = stun && !isAirborne(f) && f.immuneUntil <= this.tick && distance(by.x, by.y, f.x, f.y) <= stun.radius + f.radius * EDGE;
      if (reached && f.edge.tough < 1) this.stun(f, stun.seconds * (1 - f.edge.tough));
    }
  }

  /** Hits every enemy in a circle. */
  explode(
    by: Fighter,
    src: Source,
    x: number,
    y: number,
    radius: number,
    damage: number,
    effects?: HitEffects,
    breaksWalls?: boolean,
  ): void {
    this.events.push({ t: 'boom', by: by.id, src, x: round(x), y: round(y), r: radius });
    if (breaksWalls) this.breakAround(x, y, radius, by);
    if (damage <= 0 && !effects) return;
    for (const enemy of [...this.enemiesOf(by.team)]) {
      if (distance(x, y, enemy.x, enemy.y) > radius + enemy.radius * EDGE) continue;
      this.strike(by, src, enemy, damage, effects, enemy.x - x, enemy.y - y);
    }
  }

  /** Hits every enemy in front, unless a wall is in between. */
  swing(
    by: Fighter,
    slot: Part,
    angle: number,
    range: number,
    width: number,
    damage: number,
    effects?: HitEffects,
  ): void {
    this.events.push({ t: 'swing', id: by.id, slot, a: Math.round(wrapDeg(angle)) });
    const heading = toRad(angle);
    for (const enemy of [...this.enemiesOf(by.team)]) {
      const away = distance(by.x, by.y, enemy.x, enemy.y);
      if (away > range + enemy.radius * EDGE) continue;
      const off = Math.abs(angleDelta(heading, Math.atan2(enemy.y - by.y, enemy.x - by.x)));
      // Up close the angle matters less: a body is wider than a point.
      const slack = Math.atan2(enemy.radius, Math.max(away, 0.3));
      if (off > toRad(width) / 2 + slack) continue;
      if (!this.grid.clearShot(by.x, by.y, enemy.x, enemy.y)) continue;
      if (enemy.kind !== 'wall' && this.wallBetween(by.team, by.x, by.y, enemy.x, enemy.y, -0.1)) continue;
      this.strike(by, slot, enemy, damage, effects, enemy.x - by.x, enemy.y - by.y);
    }
  }

  private knockOut(target: Unit, by: Fighter | null): void {
    target.alive = false;
    target.hp = 0;
    if (target.kind !== 'fighter') {
      this.version.structures++;
      this.events.push({ t: 'ko', id: target.id, by: by?.id ?? -1 });
      if (target.kind === 'box') this.openBox(target);
      if (target.kind === 'wall') this.clearTile(target);
      this.structures = this.structures.filter((s) => s.alive);
      if (target.owner) this.burst(target, target.owner);
      return;
    }
    this.rules.dropBall?.(target);
    target.stats.deaths++;
    if (by) {
      by.stats.knockouts++;
      for (const perk of by.perks) this.reward(by, perk.afterKnockout);
    }
    target.motion = null;
    target.queued = null;
    target.burn = target.slow = target.haste = target.guard = target.pump = null;
    target.stunUntil = 0;
    target.revealedUntil = target.unseenUntil = 0;
    const { respawn, group } = this.mode;
    if (respawn !== null) target.respawnAt = this.tick + ticks(respawn);
    else if (group) {
      const team = this.fighters.filter((f) => f.team === target.team);
      if (team.some((f) => f.alive)) target.respawnAt = this.tick + ticks(group.back);
      // Nobody is left to wait for them.
      else for (const f of team) f.respawnAt = -1;
    }
    this.events.push({ t: 'ko', id: target.id, by: by?.id ?? -1, ...(this.crashed && { train: 1 as const }) });
    this.rules.onKnockout?.(target, by);
    // The power cubes stay where they fell.
    target.maxHp -= target.power * POWER_HP;
    target.power = 0;
  }

  // ------------------------------------------------------ bullets and throws

  /** Clouds that leave together share `hit`, so nobody is hurt by all of them at once. */
  shoot(owner: Fighter, src: Source, spec: BulletSpec, x: number, y: number, angle: number, more: { hit?: FlyingBullet['hit']; bit?: boolean; leaps?: number; bend?: number; reach?: number } = {}): void {
    const { hit = new Map(), bit = false, leaps = spec.leaps?.times ?? 0, bend = 0, reach = spec.range } = more;
    const heading = toRad(angle);
    const bullet: FlyingBullet = {
      id: this.newId(),
      born: this.tick,
      owner,
      src,
      spec,
      x,
      y,
      dx: Math.cos(heading),
      dy: Math.sin(heading),
      reach,
      left: reach,
      bend: toRad(bend),
      bounces: spec.bounces ?? 0,
      leaps,
      back: false,
      hit,
      stays: ticks(spec.cloud?.stays ?? 0),
      stopped: false,
      high: blocksShots(this.grid.tileAt(x, y)),
    };
    this.bullets.push(bullet);
    this.events.push({
      t: 'shot',
      id: bullet.id,
      by: owner.id,
      src,
      x: round(x),
      y: round(y),
      a: Math.round(angle * 10) / 10,
      ...(bit && { bit: 1 }),
      ...(bend && { c: Math.round(bend * 10) / 10 }),
      ...(reach !== spec.range && { r: round(reach) }),
    });
  }

  private stepBullets(): void {
    const flying = this.bullets;
    // Whatever breaks or leaps adds new ones on the way.
    this.bullets = [];
    for (const b of flying) if (this.stepBullet(b)) this.bullets.push(b);
  }

  /** Returns false when the bullet is done. */
  private stepBullet(b: FlyingBullet): boolean {
    if (b.back) return this.flyHome(b);
    let travel = b.stopped ? 0 : Math.min(b.left, paceOf(b.spec, b.left) * DT);
    const hops = skipsDone(b);
    b.left -= travel;
    const size = sizeOf(b.spec, b.left);
    if (travel <= 1e-6) this.touch(b, b.x, b.y, size, 0);
    // Short hops, so a fast bullet cannot skip a thin wall or a body.
    while (travel > 1e-6) {
      const hop = Math.min(travel, 0.2);
      travel -= hop;
      const fromX = b.x;
      const fromY = b.y;
      glide(b, hop);

      if (b.spec.breaksWalls) this.breakAround(b.x, b.y, size + 0.1, b.owner);
      if (!blocksShots(this.grid.tileAt(b.x, b.y))) b.high = false;
      else if (!b.high) b.high = this.fliesToClimber(b, size);
      if (!b.high && this.grid.stopsShot(b.x, b.y, b.dx, b.dy)) {
        if (b.spec.cloud) {
          [b.x, b.y, b.stopped] = [fromX, fromY, true];
          break;
        }
        if (b.bounces <= 0) {
          if (b.spec.skips) this.splat(b, fromX, fromY, hops);
          return this.end(b, fromX, fromY, true);
        }
        b.bounces--;
        bounce(this.grid, b, fromX, fromY);
        // It may hit someone again after a bounce.
        b.hit.clear();
        continue;
      }

      if (b.spec.heal) {
        for (const mate of this.fighters) {
          if (!mate.alive || mate.team !== b.owner.team || mate === b.owner || b.hit.has(mate.id)) continue;
          if (distanceToSegment(mate.x, mate.y, fromX, fromY, b.x, b.y) > mate.radius + size) continue;
          b.hit.set(mate.id, Infinity);
          this.heal(mate, b.spec.heal * (1 + b.owner.power * POWER_DAMAGE), b.owner);
        }
      }

      if (b.spec.skips) {
        const inTheWay = [...this.enemiesOf(b.owner.team)].some((o) => !b.hit.has(o.id) && distanceToSegment(o.x, o.y, fromX, fromY, b.x, b.y) <= o.radius + size);
        if (!inTheWay) continue;
        this.splat(b, b.x, b.y, hops);
        if (!b.spec.pierce || this.wallBetween(b.owner.team, fromX, fromY, b.x, b.y, size)) return this.end(b, b.x, b.y, true);
        this.events.push({ t: 'splat', id: b.id, x: round(b.x), y: round(b.y) });
        continue;
      }

      const touched = this.touch(b, fromX, fromY, size, travel);
      // Not even shots that fly through people get through a wall, unless that hit was its last one.
      const walled = touched && this.wallBetween(b.owner.team, fromX, fromY, b.x, b.y, size);
      if (walled && b.spec.cloud) {
        [b.x, b.y, b.stopped] = [fromX, fromY, true];
        break;
      }
      if (touched && (walled || !b.spec.pierce)) {
        if (b.leaps > 0) this.leap(b);
        return this.end(b, b.x, b.y, true);
      }
    }
    if (skipsDone(b) > hops) this.splat(b, b.x, b.y, hops);
    if ((!b.stopped && b.left > 1e-6) || b.stays-- > 0) return true;
    return this.end(b, b.x, b.y, false);
  }

  /** A wall protects those behind it, but not an enemy who stands on top of it. */
  private fliesToClimber(b: FlyingBullet, size: number): boolean {
    return this.fighters.some(
      (f) =>
        isClimbing(f, this.tick) &&
        f.alive &&
        f.team !== b.owner.team &&
        blocksShots(this.grid.tileAt(f.x, f.y)) &&
        distanceToSegment(f.x, f.y, b.x, b.y, b.x + b.dx * b.left, b.y + b.dy * b.left) < f.radius + size,
    );
  }

  /** What is left of a bullet when it cannot go on. Returns true when it still flies: back home. `early`: before the end of its range. */
  private end(b: FlyingBullet, x: number, y: number, early: boolean): boolean {
    const { id, owner, src, spec } = b;
    if (spec.returns && owner.alive) {
      [b.x, b.y, b.back] = [x, y, true];
      this.events.push({ t: 'back', id, x: round(x), y: round(y) });
      return true;
    }
    if (early) this.events.push({ t: 'gone', id, x: round(x), y: round(y) });
    if (spec.sticks && b.hit.size === 0) this.plant(owner, src, spec.sticks, x, y);
    if (spec.splits) {
      const { count } = spec.splits;
      const heading = toDeg(Math.atan2(b.dy, b.dx));
      // Whoever was hit by the big one has had enough.
      for (let i = 0; i < count; i++) this.shoot(owner, src, spec.splits, x, y, wrapDeg(heading + ((i + 0.5) * 360) / count), { hit: new Map(b.hit), bit: true });
    }
    return false;
  }

  /** Something bouncy touches the floor, or somebody. `done`: so many times before. */
  private splat(b: FlyingBullet, x: number, y: number, done: number): void {
    const radius = splashOf(b.spec, done);
    for (const enemy of [...this.enemiesOf(b.owner.team)]) {
      if (b.hit.has(enemy.id) || distance(x, y, enemy.x, enemy.y) > radius + enemy.radius * EDGE || !this.grid.clearShot(x, y, enemy.x, enemy.y)) continue;
      b.hit.set(enemy.id, Infinity);
      this.strike(b.owner, b.src, enemy, b.spec.damage, b.spec.effects, b.dx, b.dy);
    }
  }

  /** What missed stays in the ground, more or less where it came down. */
  private plant(owner: Fighter, src: Source, spec: PoolSpec & { most: number }, x: number, y: number): void {
    const [sideX, sideY] = [x + (this.random() - 0.5) * 1.8, y + (this.random() - 0.5) * 1.8];
    const fits = this.grid.fits(sideX, sideY, 0.2) && this.grid.clearWalk(x, y, sideX, sideY, 0.1);
    this.addPool(owner, src, spec, fits ? sideX : x, fits ? sideY : y);
    const mine = this.pools.filter((p) => p.spec === spec && p.owner === owner);
    for (const old of mine.slice(0, -spec.most)) old.until = this.tick;
  }

  /** Over walls and right into the hand, however far its owner has run. */
  private flyHome(b: FlyingBullet): boolean {
    const { owner } = b;
    if (!owner.alive) {
      this.events.push({ t: 'gone', id: b.id, x: round(b.x), y: round(b.y) });
      return false;
    }
    b.left = distance(b.x, b.y, owner.x, owner.y);
    const travel = b.spec.speed * DT;
    if (b.left <= travel + CATCH) return false;
    const [fromX, fromY] = [b.x, b.y];
    b.dx = (owner.x - b.x) / b.left;
    b.dy = (owner.y - b.y) / b.left;
    b.x += b.dx * travel;
    b.y += b.dy * travel;
    b.left -= travel;
    this.touch(b, fromX, fromY, sizeOf(b.spec, 0), 0);
    return true;
  }

  /** Goes on to the next enemy that it can reach. */
  private leap(b: FlyingBullet): void {
    let next: Unit | null = null;
    let closest = b.spec.leaps?.within ?? 0;
    for (const enemy of this.enemiesOf(b.owner.team)) {
      const away = distance(b.x, b.y, enemy.x, enemy.y);
      if (away >= closest || b.hit.has(enemy.id) || !this.grid.clearShot(b.x, b.y, enemy.x, enemy.y)) continue;
      if (enemy.kind === 'fighter' && !this.isVisible(b.owner.team, enemy)) continue;
      next = enemy;
      closest = away;
    }
    if (next) this.shoot(b.owner, b.src, b.spec, b.x, b.y, headingTo(b.x, b.y, next.x, next.y), { hit: new Map(b.hit), leaps: b.leaps - 1 });
  }

  /** Hurts the enemies on the last little piece of the way. Walls stop the middle of a shot, but its edge reaches through. Only the first one, unless it flies through everybody. */
  private touch(b: FlyingBullet, fromX: number, fromY: number, size: number, travel: number): boolean {
    let touched = false;
    for (const enemy of [...this.enemiesOf(b.owner.team)]) {
      if ((b.hit.get(enemy.id) ?? 0) > this.tick) continue;
      if (distanceToSegment(enemy.x, enemy.y, fromX, fromY, b.x, b.y) > touchOf(b.spec, size, enemy.radius)) continue;
      const { range, damage, farDamage = damage, cloud } = b.spec;
      b.hit.set(enemy.id, cloud ? this.tick + ticks(cloud.every) : Infinity);
      const flown = Math.min(1, 1 - (b.left + travel) / range);
      this.strike(b.owner, b.src, enemy, damage + (farDamage - damage) * flown, b.spec.effects, b.dx, b.dy);
      touched = true;
      if (!b.spec.pierce && !b.back) break;
    }
    return touched;
  }

  throwAt(owner: Fighter, src: Source, spec: Thrown, x: number, y: number): void {
    const away = distance(owner.x, owner.y, x, y);
    const flight = throwTime(spec, away);
    const id = this.newId();
    this.lobs.push({ id, owner, src, spec, x, y, lands: this.tick + flight });
    this.events.push({
      t: 'lob',
      id,
      by: owner.id,
      src,
      x: round(owner.x),
      y: round(owner.y),
      tx: round(x),
      ty: round(y),
      n: flight,
    });
  }

  private stepLobs(): void {
    if (this.lobs.length === 0) return;
    const landed = this.lobs.filter((l) => l.lands <= this.tick);
    this.lobs = this.lobs.filter((l) => l.lands > this.tick);
    for (const { owner, src, spec, x, y } of landed) {
      this.explode(owner, src, x, y, spec.radius, spec.damage, spec.effects, spec.breaksWalls);
      if (spec.pool) this.addPool(owner, src, spec.pool, x, y);
    }
  }

  // ------------------------------------------------- things on the ground

  addPool(owner: Fighter, src: Source, spec: PoolSpec, x: number, y: number): void {
    const until = this.tick + ticks(spec.seconds);
    this.pools.push({ id: this.newId(), owner, src, spec, x, y, until, next: this.tick + PULSE });
    this.version.pools++;
  }

  private stepPools(): void {
    for (const pool of this.pools) {
      if (this.tick < pool.next) continue;
      const { spec, owner } = pool;
      if (spec.burns) {
        const prey = this.fighters.find((f) => f.alive && f.team !== owner.team && f.immuneUntil <= this.tick && !isAirborne(f) && distance(pool.x, pool.y, f.x, f.y) <= spec.radius + 0.2);
        if (!prey) continue;
        this.ignite(prey, spec.burns, owner);
        pool.until = this.tick;
        continue;
      }
      pool.next += PULSE;
      const share = PULSE / TICK_RATE;
      for (const f of this.fighters) {
        if (!f.alive || isAirborne(f) || distance(pool.x, pool.y, f.x, f.y) > spec.radius + 0.2) continue;
        if (f.team === owner.team) {
          if (spec.heal) this.heal(f, spec.heal * share, owner);
          continue;
        }
        if (spec.slow) this.slow(f, spec.slow);
        if (spec.damage) this.hurt(f, spec.damage * share * this.strength(owner), owner, pool.src === 0 || pool.src === 3);
      }
    }
    if (this.pools.some((p) => p.until <= this.tick)) {
      this.pools = this.pools.filter((p) => p.until > this.tick);
      this.version.pools++;
    }
  }

  addBox(x: number, y: number, hp: number): void {
    this.put('box', -1, x, y, hp, 0.5);
  }

  /** The safe of a team. Its tile is blocked from the start, or from now on. */
  addSafe(team: number, x: number, y: number, hp: number): Structure {
    const tile = Math.floor(y) * this.grid.width + Math.floor(x);
    this.grid.set(tile, Tile.Box);
    return this.put('safe', team, Math.floor(x) + 0.5, Math.floor(y) + 0.5, hp, 0.8);
  }

  /** Something that stands there and does nothing. */
  private put(kind: 'box' | 'safe', team: number, x: number, y: number, hp: number, radius: number): Structure {
    const thing: Structure = {
      kind,
      id: this.newId(),
      team,
      x,
      y,
      radius,
      hp,
      maxHp: hp,
      alive: true,
      facing: 0,
      owner: null,
      src: 1,
      spec: null,
      until: Infinity,
      nextShot: Infinity,
      inside: 0,
      buriedUntil: 0,
      floor: Tile.Floor,
    };
    this.structures.push(thing);
    this.version.structures++;
    return thing;
  }

  private openBox(box: Structure): void {
    this.setTile(Math.floor(box.y) * this.grid.width + Math.floor(box.x), Tile.Floor);
    this.dropPickup('power', box.x, box.y, 0);
  }

  addHelper(owner: Fighter, src: Part, spec: SummonAbility, x: number, y: number): void {
    const { house } = spec;
    // Only one call for help at a time: the new ones replace the old ones. When they never stop coming,
    // only the house moves, and those who are out already fight on.
    const endless = house && !house.count;
    this.remove((s) => s.owner === owner && isSuper(s.src) === isSuper(src) && !(endless && s.kind === 'helper'));
    const until = this.tick + ticks(spec.seconds ?? Infinity);
    if (spec.wall) this.buildWall(owner, src, spec, x, y, until);
    else if (house) this.place('house', owner, src, spec, x, y, until, house.count ?? Infinity);
    else {
      // Side by side, seen from whoever called them.
      const [count, heading] = [spec.count ?? 1, toRad(owner.facing)];
      for (let i = 0; i < count; i++) {
        const side = (i - (count - 1) / 2) * 1.5;
        this.place('helper', owner, src, spec, x - Math.sin(heading) * side, y + Math.cos(heading) * side, until);
      }
    }
  }

  private place(kind: 'helper' | 'house', owner: Fighter, src: Part, spec: SummonAbility, x: number, y: number, until: number, inside = 0): void {
    const spot = this.grid.nearestFit(x, y, BODY_RADIUS);
    const awake = this.tick + ticks(spec.digs ? DIGGING : 0);
    const hp = Math.round((kind === 'house' && spec.house ? spec.house.hp : spec.hp) * (1 + owner.power * POWER_DAMAGE));
    this.structures.push({
      kind,
      id: this.newId(),
      team: owner.team,
      x: spot.x,
      y: spot.y,
      radius: kind === 'house' ? 0.75 : 0.45 * (spec.size ?? 1),
      hp,
      maxHp: hp,
      alive: true,
      facing: owner.facing,
      owner,
      src,
      spec,
      until,
      nextShot: Math.max(awake, this.tick + ticks(0.6)),
      inside,
      buriedUntil: awake,
      floor: Tile.Floor,
    });
    this.version.structures++;
  }

  /** A row of blocks across the way somebody looks. Where there is no room, there is a gap. */
  private buildWall(owner: Fighter, src: Part, spec: SummonAbility, x: number, y: number, until: number): void {
    const { grid } = this;
    const hp = Math.round(spec.hp * (1 + owner.power * POWER_DAMAGE));
    for (const { column, row } of wallTiles(x, y, toRad(owner.facing), spec.count)) {
      if (!this.hasRoom(column, row)) continue;
      const tile = row * grid.width + column;
      this.structures.push({
        kind: 'wall',
        id: this.newId(),
        team: owner.team,
        x: column + 0.5,
        y: row + 0.5,
        // A bit more than half a tile, so shots do not sneak through where two blocks only touch at a corner.
        radius: 0.56,
        hp,
        maxHp: hp,
        alive: true,
        facing: 0,
        owner,
        src,
        spec,
        until,
        nextShot: Infinity,
        inside: 0,
        buriedUntil: 0,
        floor: grid.tiles[tile],
      });
      grid.set(tile, Tile.Box);
    }
    this.version.structures++;
  }

  /** Can a block of a wall stand here? Not on people, machines or rails, and not right in front of a goal. */
  private hasRoom(column: number, row: number): boolean {
    const { grid, map } = this;
    if (blocksWalking(grid.tile(column, row)) || grid.launches.has(row * grid.width + column)) return false;
    const [x, y] = [column + 0.5, row + 0.5];
    if (map.rails.some((rail) => Math.abs((rail.across ? y : x) - rail.at) < TRAIN.half + 0.5)) return false;
    if ([...map.goals[0], ...map.goals[1]].some((goal) => distance(goal.x, goal.y, x, y) < 2)) return false;
    const covers = (px: number, py: number, radius: number) => distance(px, py, clamp(px, column, column + 1), clamp(py, row, row + 1)) < radius;
    const { ball } = this.rules;
    if (ball && covers(ball.x, ball.y, 0.35)) return false;
    if (this.structures.some((s) => s.alive && s.kind !== 'wall' && covers(s.x, s.y, s.radius))) return false;
    return !this.fighters.some((f) => {
      if (!f.alive) return false;
      const { motion } = f;
      // Whoever is in the air needs the place where they come down.
      return motion?.kind === 'jump' ? covers(motion.toX, motion.toY, BODY_RADIUS) : covers(f.x, f.y, BODY_RADIUS);
    });
  }

  /** Does something this wide run into a wall of another team on the way from a to b? */
  private wallBetween(team: number, ax: number, ay: number, bx: number, by: number, wide: number): boolean {
    return this.structures.some((s) => s.kind === 'wall' && s.alive && s.team !== team && distanceToSegment(s.x, s.y, ax, ay, bx, by) < s.radius + wide);
  }

  /** Some things go off with a bang when they are gone. */
  private burst(s: Structure, owner: Fighter): void {
    const { bursts } = s.spec ?? {};
    if (bursts) this.explode(owner, s.src, s.x, s.y, bursts.radius, bursts.damage, bursts.effects);
  }

  /** Gives back the floor under a block of a wall. */
  private clearTile(block: Structure): void {
    this.grid.set(Math.floor(block.y) * this.grid.width + Math.floor(block.x), block.floor);
  }

  private remove(which: (s: Structure) => boolean): void {
    for (const s of this.structures) if (s.kind === 'wall' && which(s)) this.clearTile(s);
    this.structures = this.structures.filter((s) => !which(s));
    this.version.structures++;
  }

  /** For a fresh start, such as after a goal: walls go, and so does a house that never gets empty, with everybody from it. */
  clearField(): void {
    const old = (s: Structure) => s.kind === 'wall' || (s.until === Infinity && !!s.spec?.house);
    if (this.structures.some(old)) this.remove(old);
  }

  /** Friends who fight together do not stand inside each other. */
  private makeRoom(s: Structure): void {
    for (const other of this.structures) {
      if (other === s || other.owner !== s.owner || other.kind === 'box') continue;
      const away = distance(s.x, s.y, other.x, other.y);
      if (away > (other.kind === 'house' ? 1.3 : 0.75)) continue;
      // Two on the very same spot go different ways.
      const heading = away > 0.01 ? Math.atan2(s.y - other.y, s.x - other.x) : s.id;
      Object.assign(s, slide(this.grid, s.x, s.y, Math.cos(heading) * 0.03, Math.sin(heading) * 0.03, BODY_RADIUS));
      this.version.structures++;
    }
  }

  private stepStructures(): void {
    for (const s of this.structures) {
      if (!s.spec || !s.owner) continue;
      // What would stay for ever goes when its owner is out for good.
      if (this.tick >= s.until || (s.until === Infinity && !s.owner.alive && s.owner.respawnAt < 0)) {
        s.alive = false;
        if (s.kind === 'wall') this.clearTile(s);
        this.version.structures++;
        this.burst(s, s.owner);
        continue;
      }
      if (s.kind === 'house') {
        if (s.inside < 1 || this.tick < s.nextShot) continue;
        const { most = Infinity } = s.spec.house ?? {};
        if (this.structures.filter((o) => o.alive && o.kind === 'helper' && o.owner === s.owner).length >= most) continue;
        s.inside--;
        s.nextShot = this.tick + ticks(s.spec.house?.every ?? 1);
        // Out of the door, which is on the side of the owner's team.
        const door = slide(this.grid, s.x, s.y, 0, s.team === 1 ? -0.9 : 0.9, BODY_RADIUS);
        this.place('helper', s.owner, s.src, s.spec, door.x, door.y, s.until);
        continue;
      }
      if (this.tick < s.buriedUntil) continue;
      const { weapon, heals } = s.spec;
      if (heals && this.tick >= s.nextShot) {
        s.nextShot = this.tick + PULSE;
        for (const f of this.fighters) {
          if (f.team !== s.team || isAirborne(f) || distance(s.x, s.y, f.x, f.y) > heals.radius + 0.2) continue;
          this.heal(f, (heals.amount * PULSE * this.strength(s.owner)) / TICK_RATE, s.owner);
        }
      }
      if (!weapon) continue;
      if (s.spec.house || s.spec.count) this.makeRoom(s);
      const target = this.nearestEnemy(s, s.spec.walks ? 12 : weapon.range);
      if (!target) continue;
      const heading = headingTo(s.x, s.y, target.x, target.y);
      const away = distance(s.x, s.y, target.x, target.y);
      s.facing = heading;
      if (s.spec.walks && away > weapon.range * 0.8) {
        const reach = s.spec.walks * DT;
        const next = slide(this.grid, s.x, s.y, Math.cos(toRad(heading)) * reach, Math.sin(toRad(heading)) * reach, BODY_RADIUS);
        s.x = next.x;
        s.y = next.y;
        this.version.structures++;
      }
      if (this.tick >= s.nextShot && away <= weapon.range && this.grid.clearShot(s.x, s.y, target.x, target.y)) {
        s.nextShot = this.tick + ticks(weapon.every);
        this.version.structures++;
        this.shoot(s.owner, 2, weapon, s.x, s.y, heading);
      }
    }
    if (this.structures.some((s) => !s.alive)) this.structures = this.structures.filter((s) => s.alive);
  }

  private nearestEnemy(from: { x: number; y: number; team: number }, within: number): Fighter | null {
    let best: Fighter | null = null;
    let bestDistance = within;
    for (const f of this.fighters) {
      if (!f.alive || f.team === from.team || isAirborne(f) || !this.isVisible(from.team, f)) continue;
      const d = distance(from.x, from.y, f.x, f.y);
      if (d <= bestDistance) {
        best = f;
        bestDistance = d;
      }
    }
    return best;
  }

  /** Lets something pop out and land somewhere close that can be reached. */
  dropPickup(kind: PickupKind, x: number, y: number, spread: number): void {
    const turn = this.random() * Math.PI * 2;
    const reach = spread * (0.5 + this.random() * 0.5);
    const spot = this.grid.nearestFit(x + Math.cos(turn) * reach, y + Math.sin(turn) * reach, 0.3);
    this.pickups.push({
      id: this.newId(),
      kind,
      x: spot.x,
      y: spot.y,
      fromX: x,
      fromY: y,
      ready: this.tick + ticks(0.5),
    });
    this.version.pickups++;
  }

  /** A power cube makes the whole team stronger, also those who are waiting to come back. */
  private empower(team: number): void {
    for (const f of this.fighters) {
      if (f.team !== team || (!f.alive && f.respawnAt < 0)) continue;
      f.power++;
      f.maxHp += POWER_HP;
      if (!f.alive) continue;
      f.hp += POWER_HP;
      this.events.push({ t: 'pick', id: f.id, k: 'power' });
    }
  }

  private collectPickups(): void {
    if (this.pickups.length === 0 || this.rules.result) return;
    const left = this.pickups.filter((p) => {
      if (p.ready > this.tick) return true;
      let taker: Fighter | null = null;
      let closest = PICKUP_RADIUS;
      for (const f of this.fighters) {
        if (!f.alive || isAirborne(f)) continue;
        const d = distance(f.x, f.y, p.x, p.y);
        if (d < closest) {
          closest = d;
          taker = f;
        }
      }
      if (!taker) return true;
      if (p.kind === 'star') {
        taker.carry++;
        this.events.push({ t: 'pick', id: taker.id, k: 'star' });
      } else this.empower(taker.team);
      return false;
    });
    if (left.length !== this.pickups.length) {
      this.pickups = left;
      this.version.pickups++;
    }
  }

  // ------------------------------------------------------------------ walls

  /** Walls, crates and bushes fall apart, and so does a wall that the other team built. Without `by`, every wall does. */
  breakAround(x: number, y: number, radius: number, by: Fighter | null = null): void {
    for (const s of this.structures) {
      if (s.kind === 'wall' && s.alive && s.team !== by?.team && distance(x, y, s.x, s.y) <= radius + 0.5) this.hurt(s, s.hp, by, false);
    }
    for (let row = Math.floor(y - radius); row <= Math.floor(y + radius); row++) {
      for (let column = Math.floor(x - radius); column <= Math.floor(x + radius); column++) {
        if (!isBreakable(this.grid.tile(column, row))) continue;
        const nearX = clamp(x, column, column + 1);
        const nearY = clamp(y, row, row + 1);
        if (distance(x, y, nearX, nearY) <= radius) this.setTile(row * this.grid.width + column, Tile.Floor);
      }
    }
  }

  private setTile(index: number, tile: number): void {
    this.grid.set(index, tile);
    this.broken.push(index);
    this.events.push({ t: 'break', i: index });
  }

  /** Where a throw, jump or summon ends up: at most `range` away. */
  aimedSpot(f: Fighter, angle: number, away: number, range: number): Point {
    return spotAt(this.grid, f, angle, Math.min(away, range));
  }
}

/** So far away in this direction, but not outside the map. Shared with the player's screen. */
export function spotAt(grid: Grid, from: Point, angle: number, away: number): Point {
  const heading = toRad(angle);
  return {
    x: clamp(from.x + Math.cos(heading) * away, 0.5, grid.width - 0.5),
    y: clamp(from.y + Math.sin(heading) * away, 0.5, grid.height - 0.5),
  };
}

/** Steps in the air of something that is thrown this far. Shared with the player's screen. */
export const throwTime = (spec: Thrown, away: number): number => ticks(Math.max(0.4, 0.25 + away / (spec.speed ?? 9)));

const round = (v: number): number => Math.round(v * 100) / 100;

/** Picks starting places that are as far apart as possible. */
function spreadOut(spots: Point[], count: number): Point[] {
  const picked = spots.slice(0, 1);
  while (picked.length < Math.min(count, spots.length)) {
    const room = (spot: Point) => Math.min(...picked.map((p) => distance(p.x, p.y, spot.x, spot.y)));
    picked.push(spots.reduce((best, spot) => (room(spot) > room(best) ? spot : best)));
  }
  return picked;
}

/** A corner for every small team, a different one in every match. */
function cornersOf({ soloSpawns }: GameMap, count: number, random: () => number): Point[] {
  const corners = spreadOut(soloSpawns, count);
  const turn = Math.floor(random() * corners.length);
  return corners.map((_, i) => corners[(i + turn) % corners.length]);
}

/** Tiles per second with `left` tiles to go. Clouds run out of breath. Shared with the player's screen. */
export const paceOf = (spec: BulletSpec, left: number): number => spec.speed * (spec.cloud ? 0.3 + 0.7 * (left / spec.range) : 1);

/** Radius with `left` tiles to go. It is drawn exactly as big as this. Clouds grow, and so do shots that hurt more from far away. Shared with the player's screen. */
export function sizeOf(spec: BulletSpec, left: number): number {
  const { size = 0.18, cloud, farDamage } = spec;
  if (cloud) return cloud.size + (size - cloud.size) * (left / spec.range);
  return farDamage ? size * (1.3 - 0.6 * (left / spec.range)) : size;
}

/** How close a shot of this size has to come to the middle of somebody. A cloud only hurts whoever stands in it. */
export const touchOf = (spec: BulletSpec, size: number, radius: number): number => size + radius * (spec.cloud ? EDGE : 1);

/** Moves a bullet on by `hop` tiles, along its curve if it has one. Shared with the player's screen. */
export function glide(b: { x: number; y: number; dx: number; dy: number; bend: number; reach: number }, hop: number): void {
  const turn = () => {
    const [cos, sin] = [Math.cos((-b.bend * hop) / b.reach), Math.sin((-b.bend * hop) / b.reach)];
    [b.dx, b.dy] = [b.dx * cos - b.dy * sin, b.dx * sin + b.dy * cos];
  };
  if (b.bend) turn();
  // The way around is longer, so it flies faster: everything arrives at the same moment.
  const long = b.bend ? (hop * b.bend) / Math.sin(b.bend) : hop;
  b.x += b.dx * long;
  b.y += b.dy * long;
  if (b.bend) turn();
}

/** How many times something bouncy has touched the floor. */
export const skipsDone = ({ spec, reach, left }: { spec: BulletSpec; reach: number; left: number }): number =>
  spec.skips ? Math.floor(((reach - left) / reach) * spec.skips.times + 1e-6) : 0;

/** How far the splash of something bouncy reaches when it touched the floor `done` times before. */
export const splashOf = ({ skips }: BulletSpec, done: number): number => (skips ? skips.splash + skips.grows * done : 0);

/** Turns a bullet around on the side of the wall it touched. Shared with the player's screen. */
export function bounce(
  grid: Grid,
  b: { x: number; y: number; dx: number; dy: number },
  fromX: number,
  fromY: number,
): void {
  const hitX = blocksShots(grid.tileAt(b.x, fromY));
  const hitY = blocksShots(grid.tileAt(fromX, b.y));
  if (hitX || !hitY) b.dx = -b.dx;
  if (hitY || !hitX) b.dy = -b.dy;
  b.x = fromX;
  b.y = fromY;
}
