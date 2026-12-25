// The building blocks every attack and super is made of. To invent a new kind of
// ability: describe it in `brawlers/types.ts`, then teach the game what it does here.

import type { Ability, BuffAbility, DashAbility, ShootAbility, ThrowAbility } from '../brawlers/types.ts';
import { BODY_RADIUS, DT, POWER_DAMAGE, ticks, WALL_AWAY } from '../config.ts';
import { clamp, distance, toDeg, toRad } from '../math.ts';
import type { Fighter, Motion, Part } from './fighter.ts';
import { blocksShots, type Grid } from './grid.ts';
import { spotAt, type World } from './world.ts';

/** Seconds from the start of a jump until it lands this many tiles away. */
export const airTime = (jump: DashAbility, away: number): number =>
  Math.max(0.45, 0.42 * Math.sqrt(jump.height ?? 0), away / jump.speed);

/** Shots start this far from the middle of the body, in tiles. */
const MUZZLE = 0.45;
/** Whoever trains gets stronger so many times. */
const MOST_TRAINED = 3;
/** Shots that meet fly at least this far. */
const MEETS_FROM = 2.2;

/** Where one shot starts and which way it goes. */
export interface Start {
  x: number;
  y: number;
  /** Degrees. */
  angle: number;
  /** For those that meet: degrees of the curve, and how far away. */
  bend?: number;
  reach?: number;
}

/**
 * All shots that leave together when somebody at this spot attacks. `n`: so many times before in this attack.
 * Also used by the screen of whoever attacks, to show them right away. `stray` turns one that goes wrong.
 */
export function volleyOf(grid: Grid, from: { x: number; y: number }, ability: ShootAbility, angle: number, away: number, n = 0, twice = false, stray: () => number = () => 0): Start[] {
  const count = (ability.bullets ?? 1) * (twice ? 2 : 1);
  // Two next to each other stay so close that both can hit.
  const spread = Math.max(ability.spread ?? 0, twice ? 8 : 0);
  const { x, y } = from;
  /** The edge of the body, but never the far side of a wall. */
  const muzzle = (degrees: number): { x: number; y: number; clear: boolean } => {
    const heading = toRad(degrees);
    const [mx, my] = [x + Math.cos(heading) * MUZZLE, y + Math.sin(heading) * MUZZLE];
    return grid.cast(x, y, mx, my, blocksShots) ? { x, y, clear: false } : { x: mx, y: my, clear: true };
  };
  const starts: Start[] = [];
  for (let i = 0; i < count; i++) {
    const offset = count === 1 ? 0 : (i / (count - 1) - 0.5) * spread;
    if (ability.meets) {
      const { clear, ...spot } = muzzle(angle);
      starts.push({ ...spot, angle: angle + offset, bend: offset, reach: Math.min(ability.range, Math.max(MEETS_FROM, away - (clear ? MUZZLE : 0) + 0.35)) });
      continue;
    }
    const aim = angle + offset + n * (ability.turns ?? 0) + stray();
    const spot = muzzle(aim);
    starts.push({ x: spot.x, y: spot.y, angle: aim });
  }
  return starts;
}

/** A jump that hunts looks this far around the chosen spot, in tiles. */
const HUNTING = 3;

/** Where a teleport ends: the free place closest to the chosen spot. Also used by the player's own screen. */
export function teleportSpot(grid: Grid, from: { x: number; y: number }, ability: DashAbility, angle: number, away: number): { x: number; y: number } {
  const { x, y } = spotAt(grid, from, angle, Math.min(away, ability.range));
  return grid.nearestFit(x, y, BODY_RADIUS);
}

/** Something that helps already is not replaced by something that helps less. */
const better = <T extends { until: number }>(now: T | null, next: T, tick: number, worth: (help: T) => number): T => (now && now.until > tick && worth(now) > worth(next) ? now : next);

function throwAll(world: World, f: Fighter, ability: ThrowAbility, slot: Part, angle: number, away: number): void {
  const target = world.aimedSpot(f, angle, away, ability.range);
  world.throwAt(f, slot, ability, target.x, target.y);
  for (let n = 1; n < (ability.count ?? 1); n++) {
    const { x, y } = ability.row ? inRow(target, angle, ability, n) : around(target, ability, n, world.random() * 0.6);
    world.later(f, n * 0.08, () => world.throwAt(f, slot, ability, x, y));
  }
}

function around({ x, y }: { x: number; y: number }, { count = 1, scatter = 1.5 }: ThrowAbility, n: number, more: number): { x: number; y: number } {
  const turn = (n / (count - 1)) * Math.PI * 2 + more;
  return { x: x + Math.cos(turn) * scatter, y: y + Math.sin(turn) * scatter };
}

/** Where number `n` of a row lands: right, left, further right, further left... Also used to show it while aiming. */
export function inRow({ x, y }: { x: number; y: number }, angle: number, { scatter = 1.5 }: ThrowAbility, n: number): { x: number; y: number } {
  const off = Math.ceil(n / 2) * (n % 2 ? 1 : -1) * scatter;
  return { x: x - Math.sin(toRad(angle)) * off, y: y + Math.cos(toRad(angle)) * off };
}

/** Things that burst at the place somebody leaves. */
function leaveBehind(world: World, f: Fighter, drops: NonNullable<DashAbility['drops']>, slot: Part, heading: number): void {
  const { x, y } = f;
  for (let n = 0; n < drops.count; n++) {
    const side = heading + ((n + 0.5) / drops.count) * Math.PI * 2;
    const drop = () => world.throwAt(f, slot, drops, x + Math.cos(side) * drops.scatter, y + Math.sin(side) * drops.scatter);
    if (n === 0) drop();
    else world.later(f, n * 0.05, drop);
  }
}

function jumpTo(world: World, f: Fighter, ability: DashAbility, slot: Part, goal: { x: number; y: number }, prey: Fighter | null, hops: number): void {
  const target = world.grid.nearestFit(goal.x, goal.y, BODY_RADIUS);
  const flight = ticks(airTime(ability, distance(f.x, f.y, target.x, target.y)));
  f.motion = {
    kind: 'jump',
    fromX: f.x,
    fromY: f.y,
    toX: target.x,
    toY: target.y,
    start: world.tick,
    until: world.tick + flight,
    ability,
    slot,
    prey,
    hops,
    steer: -1,
  };
  world.events.push({ t: 'jump', id: f.id, tx: target.x, ty: target.y, n: flight });
  if (ability.hunts && !prey) world.events.push({ t: 'land', id: f.id, x: target.x, y: target.y, n: flight });
}

/** The next one of many jumps: where the player steers, or to the closest enemy, or just further ahead. */
export function hopOn(world: World, f: Fighter, last: Motion & { kind: 'jump' }): void {
  const { ability, slot, steer } = last;
  if (!ability) return;
  const ahead = steer >= 0 ? toRad(steer) : Math.atan2(last.toY - last.fromY, last.toX - last.fromX);
  const reach = steer >= 0 ? ability.range * 0.7 : 1.5;
  const spot = world.aimedSpot(f, toDeg(ahead), reach, ability.range);
  const prey = steer >= 0 ? world.closestSeen(f, spot.x, spot.y, 2.2) : world.closestSeen(f, f.x, f.y, ability.range);
  jumpTo(world, f, ability, slot, prey ?? spot, ability.hunts ? prey : null, last.hops - 1);
}

export function castAbility(world: World, f: Fighter, ability: Ability, slot: Part, angle: number, away: number): void {
  switch (ability.kind) {
    case 'shoot': {
      const twice = f.doubleUntil > world.tick;
      // All clouds of one attack count as one, also when they leave one after the other.
      const hit = ability.cloud && new Map<number, number>();
      const stray = () => (ability.misses && world.random() * 100 < ability.misses ? (world.random() < 0.5 ? -1 : 1) * (20 + world.random() * 25) : 0);
      const volley = (n: number) => {
        for (const { x, y, angle: aim, bend, reach } of volleyOf(world.grid, f, ability, angle, away, n, twice, stray)) world.shoot(f, slot, ability, x, y, aim, { hit, bend, reach });
      };
      volley(0);
      for (let n = 1; n < (ability.bursts ?? 1); n++) world.later(f, n * (ability.burstDelay ?? 0.1), () => volley(n));
      return;
    }

    case 'throw': {
      if (ability.shake) {
        world.later(f, ability.shake, () => throwAll(world, f, ability, slot, angle, away));
        return;
      }
      throwAll(world, f, ability, slot, angle, away);
      return;
    }

    case 'punch': {
      const hit = () => world.swing(f, slot, angle + (world.random() * 2 - 1) * (ability.wild ?? 0), ability.range, ability.angle, ability.damage, ability.effects);
      hit();
      for (let n = 1; n < (ability.hits ?? 1); n++) world.later(f, n * (ability.hitDelay ?? 0.12), hit);
      return;
    }

    case 'dash': {
      const heading = toRad(angle);
      if (ability.teleport) {
        world.port(f, teleportSpot(world.grid, f, ability, angle, away));
        if (ability.radius) world.explode(f, slot, f.x, f.y, ability.radius, ability.damage, ability.effects, ability.breaksWalls);
        return;
      }
      if (ability.jump) {
        const aimed = world.aimedSpot(f, angle, away, ability.range);
        const prey = ability.hunts ? world.closestSeen(f, aimed.x, aimed.y, HUNTING) : null;
        jumpTo(world, f, ability, slot, prey ?? aimed, prey, (ability.hops ?? 1) - 1);
        if (ability.drops) leaveBehind(world, f, ability.drops, slot, heading);
        return;
      }
      if (ability.drops) leaveBehind(world, f, ability.drops, slot, heading);
      f.motion = {
        kind: 'dash',
        dx: Math.cos(heading) * ability.speed * DT,
        dy: Math.sin(heading) * ability.speed * DT,
        until: world.tick + ticks(ability.range / ability.speed),
        ability,
        slot,
        hit: new Set(),
      };
      return;
    }

    case 'buff': {
      if (ability.oneOf) {
        const n = Math.floor(world.random() * ability.oneOf.length);
        world.events.push({ t: 'buff', id: f.id, slot, n });
        help(world, f, { ...ability, ...ability.oneOf[n] }, slot);
        return;
      }
      world.events.push({ t: 'buff', id: f.id, slot });
      help(world, f, ability, slot);
      return;
    }

    case 'summon': {
      const target = world.aimedSpot(f, angle, ability.wall ? Math.max(away, WALL_AWAY) : away, ability.range);
      world.addHelper(f, slot, ability, target.x, target.y);
      if (ability.ducks) f.immuneUntil = world.tick + ticks(ability.ducks);
      return;
    }
  }
}

/** Everything good that somebody can do for themselves and for whoever is close. */
function help(world: World, f: Fighter, ability: BuffAbility, slot: Part): void {
  const { tick } = world;
  if (ability.ride && ability.speed) f.ride = { ...ability.ride, slot, until: tick + ticks(ability.speed.seconds), hit: new Map() };
  const { dance } = ability;
  if (dance) f.dance = { ...dance, slot, until: tick + ticks(dance.seconds), next: tick + ticks(0.3) };
  if (ability.double) f.doubleUntil = tick + ticks(ability.double.seconds);
  if (ability.hides) {
    f.unseenUntil = tick + ticks(ability.hides.seconds);
    // Using it is no attack: they are gone right away.
    f.revealedUntil = 0;
  }
  if (ability.reloads) f.ammo = f.magazine;
  if (ability.stands) f.standsUntil = tick + ticks(ability.stands.seconds);
  if (ability.climbs) f.climbUntil = tick + ticks(ability.climbs.seconds);
  if (ability.rewinds) world.rewind(f);
  const { hack } = ability;
  if (hack) world.later(f, hack.typing, () => world.hack(f, hack.seconds, hack.stun));
  for (const mate of world.fighters) {
    if (!mate.alive || mate.team !== f.team) continue;
    if (mate !== f && distance(f.x, f.y, mate.x, mate.y) > (ability.radius ?? 0)) continue;
    if (ability.heal) world.heal(mate, ability.heal * (1 + f.power * POWER_DAMAGE), f);
    if (ability.shield) {
      mate.guard = better(mate.guard, { share: ability.shield.percent / 100, until: tick + ticks(ability.shield.seconds) }, tick, (g) => g.share);
    }
    if (ability.pump) {
      const { damage, rate, seconds, grows } = ability.pump;
      mate.pump = better(mate.pump, { damage: (damage / 100) * (grows ? clamp(f.gadgetsUsed, 1, MOST_TRAINED) : 1), rate: rate / 100, until: tick + ticks(seconds) }, tick, (p) => p.damage + p.rate);
    }
    if (ability.speed) {
      mate.haste = better(mate.haste, { share: ability.speed.percent / 100, until: tick + ticks(ability.speed.seconds) }, tick, (h) => h.share);
    }
  }
}
