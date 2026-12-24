// A quick tap attacks the closest enemy. This picks the target and aims a little
// ahead of someone who is running.

import type { Ability } from '../../../shared/brawlers/types.ts';
import { distance, headingTo } from '../../../shared/math.ts';
import type { Grid } from '../../../shared/sim/grid.ts';
import { wayOut } from '../../../shared/sim/tactics.ts';
import { splashOf } from '../../../shared/sim/world.ts';

export interface Target {
  x: number;
  y: number;
  /** Tiles per second. */
  dx: number;
  dy: number;
  /** Boxes are only worth it when no enemy is close. */
  minor?: boolean;
}

export interface Shot {
  /** Degrees. */
  angle: number;
  /** Tiles. */
  distance: number;
}

/** How far an ability reaches, in tiles. */
export function reachOf(ability: Ability): number {
  switch (ability.kind) {
    case 'buff':
      return 0;
    case 'throw':
      return ability.range + ability.radius * 0.5;
    case 'punch':
      return ability.range + 0.4;
    case 'shoot':
      return ability.range + (ability.skips ? splashOf(ability, ability.skips.times - 1) * 0.6 : 0);
    case 'summon':
      return ability.range + (ability.weapon?.range ?? 0) * 0.7;
    default:
      return ability.range;
  }
}

/** Seconds until the attack arrives at a spot this far away. */
function flightTime(ability: Ability, away: number): number {
  if (ability.kind === 'shoot') return away / ability.speed;
  if (ability.kind === 'throw') return (ability.shake ?? 0) + Math.max(0.4, 0.25 + away / (ability.speed ?? 9));
  // A jump that hunts finds its way by itself.
  if (ability.kind === 'dash') return ability.hunts ? 0 : away / ability.speed;
  return 0;
}

export function autoAim(
  me: { x: number; y: number; facing: number },
  ability: Ability,
  targets: Target[],
  grid: Grid,
): Shot {
  const reach = reachOf(ability);
  const needsClearShot = ability.kind === 'shoot' || ability.kind === 'punch';
  if (ability.kind === 'summon' && ability.wall) {
    // Between you and whoever is closest.
    const near = targets.filter((o) => !o.minor && distance(me.x, me.y, o.x, o.y) < 10).sort((a, b) => distance(me.x, me.y, a.x, a.y) - distance(me.x, me.y, b.x, b.y))[0];
    return { angle: near ? headingTo(me.x, me.y, near.x, near.y) : me.facing, distance: 2 };
  }
  // Something that helps the team goes right in front of you.
  if (ability.kind === 'summon' && !ability.weapon) return { angle: me.facing, distance: ability.decoy ? 1 : 1.7 };
  // Only a way to get somewhere: as far as it goes, where you are going.
  if (ability.kind === 'dash' && ability.damage === 0) return { angle: me.facing, distance: ability.range };
  if (ability.kind === 'dash' && ability.drops) {
    const near = targets.filter((o) => !o.minor && distance(me.x, me.y, o.x, o.y) < reach);
    return { angle: near.length > 0 ? wayOut(me, near, ability, grid) : me.facing, distance: reach };
  }
  let best: Target | null = null;
  let bestScore = Infinity;
  for (const target of targets) {
    const away = distance(me.x, me.y, target.x, target.y);
    if (away > reach * 1.25 + 1) continue;
    let score = away;
    if (away > reach) score += 6;
    if (target.minor) score += 5;
    if (needsClearShot && !grid.clearShot(me.x, me.y, target.x, target.y)) score += 8;
    if (score < bestScore) {
      best = target;
      bestScore = score;
    }
  }
  if (!best) return { angle: me.facing, distance: reach * 0.7 };
  // Twice, because the flight takes a different time to the new spot.
  let { x, y } = best;
  for (let i = 0; i < 2; i++) {
    const lead = Math.min(0.55, flightTime(ability, distance(me.x, me.y, x, y))) * 0.85;
    x = best.x + best.dx * lead;
    y = best.y + best.dy * lead;
  }
  return { angle: headingTo(me.x, me.y, x, y), distance: distance(me.x, me.y, x, y) };
}
