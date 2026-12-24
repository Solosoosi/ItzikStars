// What computer players know about fighting: how far everything reaches, how strong
// everybody is, and what is about to hurt.

import type { Ability, DashAbility } from '../brawlers/types.ts';
import { BODY_RADIUS, EDGE, POWER_DAMAGE, TICK_RATE } from '../config.ts';
import type { Point } from '../maps/types.ts';
import { clamp, distance, headingTo, toRad, wrapDeg } from '../math.ts';
import { abilityOf, type Fighter } from './fighter.ts';
import type { Grid } from './grid.ts';
import { TRAIN, trainComes } from './machines.ts';
import { type FlyingBullet, type Lob, paceOf, sizeOf, skipsDone, splashOf, touchOf, type Unit, type World } from './world.ts';

/** A fan this wide is only good up close. */
const WIDE = 15;

const isWide = (attack: Ability): boolean => attack.kind === 'shoot' && !attack.meets && (attack.spread ?? 0) > WIDE;

/** The distance from which an attack works best. */
export function bestDistance(attack: Ability): number {
  switch (attack.kind) {
    case 'punch':
      return attack.range * 0.55;
    case 'shoot':
      return isWide(attack) ? attack.range * 0.5 : attack.range * 0.8;
    case 'throw':
      return attack.range * 0.85;
    case 'dash':
      return Math.min(4, attack.range * 0.8);
    default:
      return 4;
  }
}

/** From how far away it makes sense to use an ability. */
export function usefulRange(ability: Ability): number {
  switch (ability.kind) {
    case 'punch':
      return ability.range + 0.2;
    case 'buff':
      return ability.dance?.radius ?? 20;
    case 'summon':
      return ability.weapon?.range ?? 9;
    case 'shoot':
      return isWide(ability) ? ability.range * 0.75 : ability.range * 0.95 + (ability.splits && ability.splits.count > 2 ? ability.splits.range * 0.4 : 0) + (ability.skips ? splashOf(ability, ability.skips.times - 1) * 0.6 : 0);
    default:
      return ability.range;
  }
}

/** How far away somebody can hurt you with a normal attack. */
export const reachOf = (f: Fighter): number => abilityOf(f.def, f.next).kind === 'buff' ? 0 : (f.def.attack as { range: number }).range;

/** What one attack does when about everything hits. */
export function damageOf(ability: Ability): number {
  switch (ability.kind) {
    case 'shoot': {
      const all = ability.damage * (ability.bullets ?? 1) * (ability.bursts ?? 1) * (1 - (ability.misses ?? 0) / 100);
      // One of the pieces hits somebody else, now and then.
      const more = (ability.splits?.damage ?? 0) * 0.5 + (ability.leaps ? all * 0.2 : 0) + (ability.sticks?.burns?.damage ?? 0) * 0.5;
      return more + (ability.cloud ? ability.damage * 2 : isWide(ability) ? all * 0.7 : all);
    }
    case 'throw':
      // Of several at once, about half of the others land on somebody who moves.
      return ability.damage * (1 + ((ability.count ?? 1) - 1) * 0.5) + (ability.pool?.damage ?? 0) * 0.5;
    case 'punch':
      return ability.damage * (ability.hits ?? 1) * (ability.wild ? 0.75 : 1);
    case 'dash':
      return ability.damage * (ability.hops ?? 1) + (ability.drops?.damage ?? 0) * 2;
    case 'summon':
      return (ability.weapon?.damage ?? 0) * 4;
    case 'buff':
      return ability.ride?.damage ?? 0;
  }
}

/** Where to jump, in degrees, to come down as far away from everybody as possible. */
export function wayOut(from: Point, foes: readonly Point[], jump: DashAbility, grid: Grid): number {
  const [x, y] = [foes.reduce((sum, o) => sum + o.x, 0) / foes.length, foes.reduce((sum, o) => sum + o.y, 0) / foes.length];
  const straight = headingTo(x, y, from.x, from.y);
  let best = straight;
  let most = -Infinity;
  for (let turn = 0; turn < 360; turn += 22.5) {
    const way = toRad(straight + turn);
    const spot = grid.nearestFit(clamp(from.x + Math.cos(way) * jump.range, 0.5, grid.width - 0.5), clamp(from.y + Math.sin(way) * jump.range, 0.5, grid.height - 0.5), BODY_RADIUS);
    const room = Math.min(...foes.map((o) => distance(o.x, o.y, spot.x, spot.y)));
    // Straight away from them, unless another way is really better.
    if (room - (turn === 0 ? 0 : 0.5) <= most) continue;
    most = room - (turn === 0 ? 0 : 0.5);
    best = straight + turn;
  }
  return wrapDeg(best);
}

/** Seconds until an attack arrives at a spot this far away. */
export function flightTime(ability: Ability, away: number): number {
  switch (ability.kind) {
    case 'shoot':
      return Math.max(0, away - 0.45) / (ability.cloud ? ability.speed * 0.65 : ability.speed);
    case 'throw':
      return Math.max(0.4, 0.25 + away / (ability.speed ?? 9)) + (ability.shake ?? 0);
    case 'dash':
      return Math.max(ability.jump ? 0.45 : 0, away / ability.speed);
    case 'summon':
      return 0;
    default:
      return 0;
  }
}

/** How much somebody is worth in a fight right now. About 1 when healthy and ready. */
export function might(f: Fighter): number {
  return ((f.hp + f.shield) / 5600) * (0.7 + (0.3 * f.ammo) / f.magazine) * (1 + f.power * POWER_DAMAGE) + (f.charge >= 1 ? 0.25 : 0);
}

/** Seconds that somebody looks ahead when shots come at them. */
const AHEAD = 0.75;
/** Seconds before a train comes when everybody gets off the rails. */
const TRAIN_FEAR = 1.1;
/** Tiles that a shot may miss by and still feels too close. */
const CLOSE = 0.3;

/** The things in the air that a player has noticed. */
export interface Noticed {
  bullets: FlyingBullet[];
  lobs: Lob[];
}

/** What flies towards this fighter, as far as `sees` allows. */
export function lookUp(world: World, f: Fighter, sees: (id: number, born: number) => boolean): Noticed {
  const bullets = world.bullets.filter((b) => {
    if (b.owner.team === f.team || b.hit.has(f.id)) return false;
    const [x, y] = [f.x - b.x, f.y - b.y];
    const away = Math.hypot(x, y);
    // It is still close enough, and it does not fly the other way.
    return away < Math.max(0, b.left) + 2 && (away < 1.6 || x * b.dx + y * b.dy > 0) && sees(b.id, b.born);
  });
  const lobs = world.lobs.filter((l) => l.owner.team !== f.team && distance(l.x, l.y, f.x, f.y) < l.spec.radius + 2 && sees(l.id, 0));
  return { bullets, lobs };
}

/** How bad it is to walk this way, in tiles per second: 0 is safe, 1 is one good hit. */
export function danger(world: World, f: Fighter, seen: Noticed, vx: number, vy: number): number {
  let bad = 0;
  for (const b of seen.bullets) {
    const speed = b.stopped ? 0 : paceOf(b.spec, b.left);
    const [x, y] = [f.x - b.x, f.y - b.y];
    const [wx, wy] = [vx - b.dx * speed, vy - b.dy * speed];
    const square = wx * wx + wy * wy;
    // The moment when the two are closest to each other.
    const last = b.stopped ? AHEAD / 2 : Math.min(AHEAD, b.left / Math.max(1, speed));
    const t = square < 1e-6 ? 0 : clamp(-(x * wx + y * wy) / square, 0, last);
    const gap = Math.hypot(x + wx * t, y + wy * t) - (b.spec.skips ? f.radius + splashOf(b.spec, skipsDone(b)) * 0.8 : touchOf(b.spec, sizeOf(b.spec, b.left - speed * t), f.radius));
    if (gap >= CLOSE) continue;
    const weight = b.spec.damage / 1100;
    // Deeper inside is worse, so there is always a better and a worse way to go.
    bad += weight * (gap > 0 ? 1 - gap / CLOSE : 1 - gap * 0.6);
  }
  for (const l of seen.lobs) {
    const t = Math.max(0, l.lands - world.tick) / TICK_RATE;
    const gap = distance(f.x + vx * t, f.y + vy * t, l.x, l.y) - l.spec.radius - f.radius * EDGE;
    if (gap < CLOSE) bad += (l.spec.damage / 1100) * (gap > 0 ? 1 - gap / CLOSE : 1 - gap * 0.5);
  }
  for (const p of world.pools) {
    if (p.owner.team === f.team || !(p.spec.damage || p.spec.slow || p.spec.burns)) continue;
    const gap = distance(f.x + vx * 0.4, f.y + vy * 0.4, p.x, p.y) - p.spec.radius - 0.2;
    if (gap < CLOSE) bad += 0.5 * (gap > 0 ? 1 - gap / CLOSE : 1 - gap * 0.4);
  }
  for (const rail of world.map.rails) {
    const [along, side, speed] = rail.across ? [f.x, f.y - rail.at, vy] : [f.y, f.x - rail.at, vx];
    const soon = trainComes(rail, world.map, world.tick - world.frozenUntil, along);
    if (soon > TRAIN_FEAR) continue;
    const gap = Math.abs(side + speed * 0.3) - TRAIN.half - f.radius;
    if (gap < CLOSE) bad += 3 * (gap > 0 ? 1 - gap / CLOSE : 1 - gap * 0.5);
  }
  return bad;
}

/** Health and blue health together. */
export const healthOf = (unit: Unit): number => unit.hp + (unit.kind === 'fighter' ? unit.shield : 0);
