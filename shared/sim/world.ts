// The match itself: who is where, what flies around, who gets hurt.
// Nothing in here knows about screens or networks. It runs on the server for
// online matches and inside the browser for matches against bots.

import type { Bullet as BulletSpec, DashAbility, HitEffects, Pool as PoolSpec, SummonAbility, ThrowAbility } from '../brawlers/types.ts';
import {
  BODY_RADIUS,
  BUSH_SIGHT,
  DEFAULT_COOLDOWN,
  DIGGING,
  DT,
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
import type { GameMap, Point } from '../maps/types.ts';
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
  isHacked,
  isStunned,
  type Motion,
  type Part,
  walkingSpeed,
} from './fighter.ts';
import { blocksShots, Grid, isBreakable, slide, Tile } from './grid.ts';

/** How far apart two people in a hug stand, in tiles. */
const HUG_REACH = 0.8;

/** A power box, a helper of a brawler, or the house where the helpers come from. */
export interface Structure {
  kind: 'box' | 'helper' | 'house';
  id: number;
  team: number;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  facing: number;
  /** The fighter who placed it, or null for a box. */
  owner: Fighter | null;
  spec: SummonAbility | null;
  until: number;
  /** The next shot, or the next helper that comes out. */
  nextShot: number;
  /** Helpers that are still inside. */
  inside: number;
  /** Digs itself out of the ground until then. */
  buriedUntil: number;
}

export type Unit = Fighter | Structure;

interface FlyingBullet {
  id: number;
  owner: Fighter;
  src: Source;
  spec: BulletSpec;
  x: number;
  y: number;
  dx: number;
  dy: number;
  left: number;
  bounces: number;
  /** Who it touched, and the step from which it can hurt them again. */
  hit: Map<number, number>;
  /** Steps that a cloud still hangs in the air after it stopped. */
  stays: number;
  stopped: boolean;
}

interface Lob {
  owner: Fighter;
  src: Source;
  spec: ThrowAbility;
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
  private bullets: FlyingBullet[] = [];
  private lobs: Lob[] = [];
  private scheduled: Scheduled[] = [];
  private nextId = 100;

  constructor(map: GameMap, mode: ModeDef, fighters: Fighter[], seed: number) {
    this.map = map;
    this.grid = new Grid(map.width, map.height, map.tiles);
    this.mode = mode;
    this.fighters = fighters;
    this.random = createRandom(seed);
    this.soloSpots = spreadOut(map.soloSpawns, fighters.length);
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
    if (command.move >= 0 && canWalk(f, this.tick)) {
      const heading = toRad(command.move);
      const reach = walkingSpeed(f, this.tick) * DT;
      const next = slide(this.grid, f.x, f.y, Math.cos(heading) * reach, Math.sin(heading) * reach, BODY_RADIUS);
      f.x = next.x;
      f.y = next.y;
      // Keep looking at the target for a moment after attacking.
      if (this.tick - f.lastAttack > ticks(0.35)) f.facing = command.move;
    }
    if (f.motion?.kind === 'jump') f.motion.steer = command.move;
    if (command.fire && !this.fire(f, command.fire)) {
      f.queued = { ...command.fire, until: this.tick + ticks(FIRE_BUFFER) };
    }
  }

  /** Uses the attack or super. Returns false when it is not possible right now. */
  private fire(f: Fighter, fire: Fire): boolean {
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
    const part = fire.slot === 0 ? f.next : 1;
    const ability = abilityOf(f.def, part);
    if (fire.slot === 0) {
      f.ammo -= 1;
      if (f.def.secondAttack) f.next = f.next ? 0 : 3;
    } else f.charge = 0;
    this.markAttack(f, angle, (ability.cooldown ?? DEFAULT_COOLDOWN) / this.rate(f));
    this.events.push({ t: 'fire', id: f.id, slot: part, a: Math.round(angle) });
    castAbility(this, f, ability, part, angle, Math.max(0, fire.distance));
    return true;
  }

  /** How fast somebody attacks and reloads. 1 is normal. */
  private rate(f: Fighter): number {
    return f.pump && f.pump.until > this.tick ? 1 + f.pump.rate : 1;
  }

  /** How hard somebody hits. 1 is normal. */
  private strength(f: Fighter): number {
    return (1 + f.power * POWER_DAMAGE) * (f.pump && f.pump.until > this.tick ? 1 + f.pump.damage : 1);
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
    if (f.ammo < MAX_AMMO) f.ammo = Math.min(MAX_AMMO, f.ammo + (DT * this.rate(f)) / f.def.reload);
    if (f.motion) this.stepMotion(f);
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
      this.heal(f, f.maxHp * REGEN_SHARE, null);
    }
  }

  /** Runs over whoever is in the way, but not the same one again right away. */
  private stepRide(f: Fighter, ride: NonNullable<Fighter['ride']>): void {
    if (this.tick >= ride.until) {
      f.ride = null;
      return;
    }
    if (!ride.damage) return;
    for (const enemy of [...this.enemiesOf(f.team)]) {
      if (this.tick < (ride.hit.get(enemy.id) ?? 0) || distance(f.x, f.y, enemy.x, enemy.y) > BODY_RADIUS + enemy.radius + 0.2) continue;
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
        this.explode(f, slot, f.x, f.y, ability.radius ?? 1.5, ability.damage, ability.effects, ability.breaksWalls);
        if (motion.hops > 0 && f.alive && !this.rules.result) hopOn(this, f, motion);
      }
      return;
    }

    if (motion.kind === 'dash' && motion.ability.breaksWalls) {
      this.breakAround(f.x + motion.dx * 2, f.y + motion.dy * 2, BODY_RADIUS + 0.35);
    }
    const next = slide(this.grid, f.x, f.y, motion.dx, motion.dy, BODY_RADIUS);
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
        this.strike(f, motion.slot, enemy, motion.ability.damage, motion.ability.effects, motion.dx, motion.dy);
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
    if (!prey) return;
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
      const offset = Math.ceil(place / 2) * (place % 2 === 0 ? 1 : -1);
      const index = Math.floor((spots.length - 1) / 2) + offset;
      spot = spots[((index % spots.length) + spots.length) % spots.length];
      f.facing = f.team === 0 ? 270 : 90;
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
    f.respawnAt = -1;
    f.hp = f.maxHp;
    f.ammo = MAX_AMMO;
    f.immuneUntil = first ? 0 : this.tick + ticks(SPAWN_SHIELD);
    if (!first) this.events.push({ t: 'spawn', id: f.id });
  }

  /** Can this team see the fighter, or do bushes hide them? */
  isVisible(team: number, f: Fighter): boolean {
    if (f.team === team || f.revealedUntil > this.tick || f.hasBall) return true;
    if (!this.grid.inBush(f.x, f.y) || isAirborne(f)) return true;
    return this.fighters.some((o) => o.team === team && o.alive && distance(o.x, o.y, f.x, f.y) < BUSH_SIGHT);
  }

  // ------------------------------------------------------- hurting and healing

  *enemiesOf(team: number): Generator<Unit> {
    for (const f of this.fighters) if (f.alive && f.team !== team && !isAirborne(f)) yield f;
    for (const s of this.structures) if (s.alive && s.team !== team) yield s;
  }

  /** Takes health away. `charges` tells whether it fills the attacker's super. */
  hurt(target: Unit, amount: number, by: Fighter | null, charges: boolean): number {
    if (!target.alive || this.rules.result) return 0;
    if (target.kind === 'fighter') {
      if (target.immuneUntil > this.tick || isAirborne(target)) return 0;
      if (target.guard && target.guard.until > this.tick) amount *= 1 - target.guard.share;
      target.lastHurt = this.tick;
      target.revealedUntil = Math.max(target.revealedUntil, this.tick + ticks(REVEAL_SECONDS));
    } else {
      this.version.structures++;
    }
    amount = Math.max(1, Math.round(amount));
    const dealt = Math.min(amount, target.hp);
    target.hp -= dealt;
    this.events.push({ t: 'hit', id: target.id, n: amount, by: by?.id ?? -1 });
    if (by && by !== target) {
      if (target.kind === 'fighter') by.stats.damage += dealt;
      if (charges && target.kind !== 'box') by.charge = Math.min(1, by.charge + dealt / by.def.super.charge);
    }
    if (target.hp <= 0) this.knockOut(target, by === target ? null : by);
    return dealt;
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
    const dealt = this.hurt(target, damage * this.strength(by), by, src === 0 || src === 3);
    if (!effects || wasImmune) return;
    if (effects.lifesteal) this.heal(by, dealt * effects.lifesteal, by);
    if (target.kind !== 'fighter' || !target.alive) return;
    if (effects.slow) {
      target.slow = { share: effects.slow.percent / 100, until: this.tick + ticks(effects.slow.seconds) };
    }
    if (effects.stun) this.stun(target, effects.stun);
    if (effects.burn) {
      const hits = Math.max(1, Math.round(ticks(effects.burn.seconds) / PULSE));
      target.burn = { perHit: effects.burn.damage / hits, hits, next: this.tick + PULSE, by, poison: effects.burn.poison };
    }
    if (effects.knockback) this.push(target, dx, dy, effects.knockback);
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

  /** Turns off the supers of all enemies. */
  hack(by: Fighter, seconds: number): void {
    this.events.push({ t: 'hack', id: by.id });
    for (const f of this.fighters) if (f.alive && f.team !== by.team) f.hackedUntil = this.tick + ticks(seconds);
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
    if (breaksWalls) this.breakAround(x, y, radius);
    if (damage <= 0 && !effects) return;
    for (const enemy of [...this.enemiesOf(by.team)]) {
      if (distance(x, y, enemy.x, enemy.y) > radius + enemy.radius * 0.6) continue;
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
      if (away > range + enemy.radius * 0.6) continue;
      const off = Math.abs(angleDelta(heading, Math.atan2(enemy.y - by.y, enemy.x - by.x)));
      // Up close the angle matters less: a body is wider than a point.
      const slack = Math.atan2(enemy.radius, Math.max(away, 0.3));
      if (off > toRad(width) / 2 + slack) continue;
      if (!this.grid.clearShot(by.x, by.y, enemy.x, enemy.y)) continue;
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
      this.structures = this.structures.filter((s) => s.alive);
      return;
    }
    this.rules.dropBall?.(target);
    target.stats.deaths++;
    if (by) by.stats.knockouts++;
    target.motion = null;
    target.queued = null;
    target.burn = target.slow = target.haste = target.guard = target.pump = null;
    target.stunUntil = 0;
    target.revealedUntil = 0;
    if (this.mode.respawn !== null) target.respawnAt = this.tick + ticks(this.mode.respawn);
    this.events.push({ t: 'ko', id: target.id, by: by?.id ?? -1 });
    this.rules.onKnockout?.(target, by);
  }

  // ------------------------------------------------------ bullets and throws

  /** Clouds that leave together share `hit`, so nobody is hurt by all of them at once. */
  shoot(owner: Fighter, src: Source, spec: BulletSpec, x: number, y: number, angle: number, hit: FlyingBullet['hit'] = new Map()): void {
    const heading = toRad(angle);
    const bullet: FlyingBullet = {
      id: this.newId(),
      owner,
      src,
      spec,
      x,
      y,
      dx: Math.cos(heading),
      dy: Math.sin(heading),
      left: spec.range,
      bounces: spec.bounces ?? 0,
      hit,
      stays: ticks(spec.cloud?.stays ?? 0),
      stopped: false,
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
    });
  }

  private stepBullets(): void {
    this.bullets = this.bullets.filter((b) => this.stepBullet(b));
  }

  /** Returns false when the bullet is done. */
  private stepBullet(b: FlyingBullet): boolean {
    let travel = b.stopped ? 0 : Math.min(b.left, paceOf(b.spec, b.left) * DT);
    b.left -= travel;
    const size = sizeOf(b.spec, b.left);
    if (travel <= 1e-6) this.touch(b, b.x, b.y, size, 0);
    // Short hops, so a fast bullet cannot skip a thin wall or a body.
    while (travel > 1e-6) {
      const hop = Math.min(travel, 0.2);
      travel -= hop;
      const fromX = b.x;
      const fromY = b.y;
      b.x += b.dx * hop;
      b.y += b.dy * hop;

      if (b.spec.breaksWalls) this.breakAround(b.x, b.y, size + 0.1);
      if (blocksShots(this.grid.tileAt(b.x, b.y))) {
        if (b.spec.cloud) {
          [b.x, b.y, b.stopped] = [fromX, fromY, true];
          break;
        }
        if (b.bounces <= 0) {
          this.events.push({ t: 'gone', id: b.id, x: round(fromX), y: round(fromY) });
          return false;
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

      if (this.touch(b, fromX, fromY, size, travel) && !b.spec.pierce) {
        this.events.push({ t: 'gone', id: b.id, x: round(b.x), y: round(b.y) });
        return false;
      }
    }
    return (!b.stopped && b.left > 1e-6) || b.stays-- > 0;
  }

  /** Hurts the enemies on the last little piece of the way. Only the first one, unless it flies through everybody. */
  private touch(b: FlyingBullet, fromX: number, fromY: number, size: number, travel: number): boolean {
    let touched = false;
    for (const enemy of [...this.enemiesOf(b.owner.team)]) {
      if ((b.hit.get(enemy.id) ?? 0) > this.tick) continue;
      if (distanceToSegment(enemy.x, enemy.y, fromX, fromY, b.x, b.y) > enemy.radius + size) continue;
      const { range, damage, farDamage = damage, cloud } = b.spec;
      // A big cloud on one side of a wall does not reach through to the other side.
      if (cloud && !this.grid.clearShot(b.x, b.y, enemy.x, enemy.y)) continue;
      b.hit.set(enemy.id, cloud ? this.tick + ticks(cloud.every) : Infinity);
      const flown = Math.min(1, 1 - (b.left + travel) / range);
      this.strike(b.owner, b.src, enemy, damage + (farDamage - damage) * flown, b.spec.effects, b.dx, b.dy);
      touched = true;
      if (!b.spec.pierce) break;
    }
    return touched;
  }

  throwAt(owner: Fighter, src: Source, spec: ThrowAbility, x: number, y: number): void {
    const away = distance(owner.x, owner.y, x, y);
    const flight = ticks(Math.max(0.4, 0.25 + away / (spec.speed ?? 9)));
    this.lobs.push({ owner, src, spec, x, y, lands: this.tick + flight });
    this.events.push({
      t: 'lob',
      id: this.newId(),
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
      pool.next += PULSE;
      const { spec, owner } = pool;
      const share = PULSE / TICK_RATE;
      for (const f of this.fighters) {
        if (!f.alive || isAirborne(f) || distance(pool.x, pool.y, f.x, f.y) > spec.radius + 0.2) continue;
        if (f.team === owner.team) {
          if (spec.heal) this.heal(f, spec.heal * share, owner);
          continue;
        }
        if (spec.slow) f.slow = { share: spec.slow.percent / 100, until: this.tick + ticks(spec.slow.seconds) };
        if (spec.damage) this.hurt(f, spec.damage * share * this.strength(owner), owner, pool.src === 0 || pool.src === 3);
      }
    }
    if (this.pools.some((p) => p.until <= this.tick)) {
      this.pools = this.pools.filter((p) => p.until > this.tick);
      this.version.pools++;
    }
  }

  addBox(x: number, y: number, hp: number): void {
    this.structures.push({
      kind: 'box',
      id: this.newId(),
      team: -1,
      x,
      y,
      radius: 0.5,
      hp,
      maxHp: hp,
      alive: true,
      facing: 0,
      owner: null,
      spec: null,
      until: Infinity,
      nextShot: Infinity,
      inside: 0,
      buriedUntil: 0,
    });
    this.version.structures++;
  }

  private openBox(box: Structure): void {
    this.setTile(Math.floor(box.y) * this.grid.width + Math.floor(box.x), Tile.Floor);
    this.dropPickup('power', box.x, box.y, 0);
  }

  addHelper(owner: Fighter, spec: SummonAbility, x: number, y: number): void {
    // Only one call for help at a time: the new ones replace the old ones.
    this.structures = this.structures.filter((s) => s.owner !== owner);
    const { house } = spec;
    if (house) this.place('house', owner, spec, x, y, this.tick + ticks(spec.seconds), house.count);
    else {
      // Side by side, seen from whoever called them.
      const [count, heading] = [spec.count ?? 1, toRad(owner.facing)];
      for (let i = 0; i < count; i++) {
        const side = (i - (count - 1) / 2) * 1.5;
        this.place('helper', owner, spec, x - Math.sin(heading) * side, y + Math.cos(heading) * side, this.tick + ticks(spec.seconds));
      }
    }
  }

  private place(kind: 'helper' | 'house', owner: Fighter, spec: SummonAbility, x: number, y: number, until: number, inside = 0): void {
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
      spec,
      until,
      nextShot: Math.max(awake, this.tick + ticks(0.6)),
      inside,
      buriedUntil: awake,
    });
    this.version.structures++;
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
      if (this.tick >= s.until) {
        s.alive = false;
        this.version.structures++;
        continue;
      }
      if (s.kind === 'house') {
        if (s.inside < 1 || this.tick < s.nextShot) continue;
        s.inside--;
        s.nextShot = this.tick + ticks(s.spec.house?.every ?? 1);
        // Out of the door, which is on the side of the owner's team.
        const door = slide(this.grid, s.x, s.y, 0, s.team === 1 ? -0.9 : 0.9, BODY_RADIUS);
        this.place('helper', s.owner, s.spec, door.x, door.y, s.until);
        continue;
      }
      if (this.tick < s.buriedUntil) continue;
      if (s.spec.house || s.spec.count) this.makeRoom(s);
      const target = this.nearestEnemy(s, s.spec.walks ? 12 : s.spec.weapon.range);
      if (!target) continue;
      const heading = headingTo(s.x, s.y, target.x, target.y);
      const away = distance(s.x, s.y, target.x, target.y);
      s.facing = heading;
      if (s.spec.walks && away > s.spec.weapon.range * 0.8) {
        const reach = s.spec.walks * DT;
        const next = slide(this.grid, s.x, s.y, Math.cos(toRad(heading)) * reach, Math.sin(toRad(heading)) * reach, BODY_RADIUS);
        s.x = next.x;
        s.y = next.y;
        this.version.structures++;
      }
      if (this.tick >= s.nextShot && away <= s.spec.weapon.range && this.grid.clearShot(s.x, s.y, target.x, target.y)) {
        s.nextShot = this.tick + ticks(s.spec.weapon.every);
        this.version.structures++;
        this.shoot(s.owner, 2, s.spec.weapon, s.x, s.y, heading);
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
      if (p.kind === 'star') taker.carry++;
      else {
        taker.power++;
        taker.maxHp += POWER_HP;
        taker.hp += POWER_HP;
      }
      this.events.push({ t: 'pick', id: taker.id, k: p.kind });
      return false;
    });
    if (left.length !== this.pickups.length) {
      this.pickups = left;
      this.version.pickups++;
    }
  }

  // ------------------------------------------------------------------ walls

  breakAround(x: number, y: number, radius: number): void {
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
    const reach = Math.min(away, range);
    const heading = toRad(angle);
    return {
      x: clamp(f.x + Math.cos(heading) * reach, 0.5, this.grid.width - 0.5),
      y: clamp(f.y + Math.sin(heading) * reach, 0.5, this.grid.height - 0.5),
    };
  }
}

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

/** Tiles per second with `left` tiles to go. Clouds run out of breath. Shared with the player's screen. */
export const paceOf = (spec: BulletSpec, left: number): number => spec.speed * (spec.cloud ? 0.3 + 0.7 * (left / spec.range) : 1);

/** Radius with `left` tiles to go. Clouds grow. Shared with the player's screen. */
export function sizeOf(spec: BulletSpec, left: number): number {
  const { size = 0.18, cloud } = spec;
  return cloud ? cloud.size + (size - cloud.size) * (left / spec.range) : size;
}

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
