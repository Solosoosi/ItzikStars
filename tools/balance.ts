// Works out on paper who is too strong or too weak. No bots and no matches: only sums, so it takes a second.
//
//   npm run balance               everybody, the strongest first
//   npm run balance -- iftach     one brawler against each of the others
//
// Everybody fights everybody in three situations: across an open field, from behind a corner, and
// with something in between while both only throw things at each other. For every attack it works out how
// much of it lands on a person who runs to the side and sees it coming. Slow and thin shots miss a lot,
// wide ones and quick ones do not. 50 means that somebody wins half of the fights; between 45 and 55 is fair.
//
// Sums do not know how it feels to play somebody. What the players say counts more than this table.

import { BRAWLERS } from '../shared/brawlers/index.ts';
import type { Ability, BrawlerDef, HitEffects } from '../shared/brawlers/types.ts';
import { DEFAULT_COOLDOWN, DT, EDGE, HIT_RADIUS, MAX_AMMO, SPEEDS } from '../shared/config.ts';
import { gadgetsOf, withStar } from '../shared/kit.ts';
import { flightTime } from '../shared/sim/tactics.ts';

const { abs, max, min, PI, tan } = Math;

/** What a second of something is worth, in damage. */
const WORTH = { stun: 750, slow: 260, run: 320, hidden: 230, standing: 480, hacked: 110, push: 170 };
/** Thumbs do not aim perfectly: so many tiles off for every tile of distance. */
const SHAKY = 0.06;
/** Nobody runs to one side the whole time. */
const ZIGZAG = 0.8;
/** So long until somebody sees the ring of a throw on the floor and starts to run. */
const SURPRISE = 0.3;
/** People who walk backwards look where they shoot, so they get away less quickly. */
const BACKWARDS = 0.7;

const speedOf = (def: BrawlerDef): number => SPEEDS[def.speed];
const bodyOf = (def: BrawlerDef): number => HIT_RADIUS * (def.size ?? 1);

/** The farthest somebody can hurt with a normal attack. */
export const reachOf = ({ attack }: BrawlerDef): number => ('range' in attack ? attack.range + (attack.kind === 'dash' || attack.kind === 'throw' ? (attack.radius ?? 0) * 0.5 : 0) : 0);

/**
 * How many of these shots hit. After `seconds` in the air the other one can be anywhere up to `run`
 * tiles to either side, and every shot covers `wide` tiles around its own spot.
 */
function hits(offsets: number[], wide: number, seconds: number, away: number, target: BrawlerDef): number {
  const run = max(0.1, speedOf(target) * seconds * ZIGZAG + SHAKY * away);
  return offsets.reduce((sum, o) => sum + max(0, min(run, o + wide) - max(-run, o - wide)) / (2 * run), 0);
}

/** What the effects of a hit are worth, in damage. */
const extra = (effects: HitEffects | undefined): number =>
  effects
    ? // Pushed or pulled: worth the same, whichever way it goes.
      (effects.stun ?? 0) * WORTH.stun + ((effects.slow?.percent ?? 0) / 100) * (effects.slow?.seconds ?? 0) * WORTH.slow + abs(effects.knockback ?? 0) * WORTH.push * 0.4
    : 0;

/** How much one use of an ability does to somebody this far away, and how much is over for everybody around. */
export function damageAt(ability: Ability, away: number, target: BrawlerDef): { alone: number; crowd: number } {
  const none = { alone: 0, crowd: 0 };
  const body = bodyOf(target);
  const seconds = flightTime(ability, away);
  switch (ability.kind) {
    case 'shoot': {
      if (away > ability.range + body) return none;
      const count = ability.bullets ?? 1;
      const spread = ability.meets ? 0 : (ability.spread ?? 0);
      const offsets = Array.from({ length: count }, (_, i) => (count === 1 ? 0 : (i / (count - 1) - 0.5) * spread)).filter((a) => abs(a) < 80).map((a) => tan((a * PI) / 180) * away);
      const { cloud, skips, burstDelay = 0.1, bursts = 1 } = ability;
      // How wide it is on the way, more or less, and how much of a body has to be inside.
      const size = cloud ? (cloud.size + (ability.size ?? 0.18)) / 2 - body * (1 - EDGE) : skips ? skips.splash + skips.grows * 0.5 - body * (1 - EDGE) : ability.farDamage ? (ability.size ?? 0.18) * (0.7 + 0.6 * (away / ability.range)) : (ability.size ?? 0.18);
      const landed = hits(offsets, size + body, seconds + ((bursts - 1) * burstDelay) / 2, away, target) * (1 - (ability.misses ?? 0) / 100) * (ability.meets ? 0.85 : 1);
      const once = min(1, landed);
      const each = ability.damage + ((ability.farDamage ?? ability.damage) - ability.damage) * (away / ability.range);
      // All clouds of one attack count as one, but they hurt again while they stay, most of all where they slow down.
      const direct = cloud ? once * each * (bursts > 1 ? bursts * 0.75 : 1 + (cloud.stays / cloud.every) * (away / ability.range)) : landed * each * bursts;
      const burn = once * (ability.effects?.burn?.damage ?? 0) * (cloud ? 1 : min(bursts, 1.2));
      const again = (ability.returns ? (1 - once) * once * 0.7 * each : 0) + (ability.sticks?.burns?.damage ?? 0) * (1 - once) * 0.3 + (ability.bounces ?? 0) * (1 - once) * 0.1 * each;
      const pieces = ability.splits ? ability.splits.damage * ability.splits.count * 0.12 : 0;
      return {
        alone: direct + burn + again + pieces * 0.5 + once * extra(ability.effects),
        crowd: direct * ((ability.pierce ? 0.22 : 0) + (ability.leaps ? 0.35 : 0) + (ability.returns ? 0.12 : 0)) + pieces + (ability.heal ?? 0) * 0.45,
      };
    }
    case 'throw': {
      if (away > ability.range + ability.radius) return none;
      // The others land around the first one, in any direction, or next to it.
      const offsets = Array.from({ length: ability.count ?? 1 }, (_, i) => (i % 2 ? 1 : -1) * (ability.row ? Math.ceil(i / 2) : i && 0.7) * (ability.scatter ?? 1.5));
      const landed = hits(offsets, ability.radius + body * EDGE, max(0, seconds - SURPRISE) / ZIGZAG, away, target);
      const { pool } = ability;
      return {
        alone: landed * ability.damage + min(1, landed) * ((pool?.damage ?? 0) * min(pool?.seconds ?? 0, 0.8) + (ability.effects?.burn?.damage ?? 0) + extra(ability.effects)),
        crowd: landed * ability.damage * ability.radius * 0.11,
      };
    }
    case 'punch': {
      if (away > ability.range + body * EDGE) return none;
      // Whoever gets hit many times walks out of the last ones.
      const all = ability.damage * (ability.hits ?? 1) * (ability.wild ? 1 - max(0, (ability.wild - 30) / 25) * (0.3 + 0.25 * (away / ability.range)) : ability.hits ? 0.92 : 0.96);
      return { alone: all + extra(ability.effects), crowd: all * 0.12 };
    }
    case 'dash': {
      const wide = (ability.radius ?? 0.55) + body * 0.5;
      if (away > ability.range + wide) return none;
      // A jump on somebody also brings them where they want to be.
      return { alone: hits([0], wide, seconds, away, target) * (ability.damage + extra(ability.effects)), crowd: ability.damage * 0.12 };
    }
    default:
      return none;
  }
}

/** What all supers of somebody are worth, on average. */
const superWorth = (def: BrawlerDef): number => {
  const all = [def.super, ...(def.otherSupers ?? [])];
  return all.reduce((sum, special) => sum + worthOf(def, special), 0) / all.length;
};

/** A fight, and the way to it, takes about so many seconds. A gadget that recharges longer is not there every time. */
const FIGHT = 10;
/** What the gadget brings to every fight, as extra health. */
const helped = (def: BrawlerDef): number => def.hp + (def.gadget ? worthOf(def, def.gadget) * (FIGHT / def.gadget.recharge) : 0);

/** What a super or a gadget is worth, in damage, in a fight of three against three. */
export function worthOf(def: BrawlerDef, special: Ability = def.super): number {
  const foe = BRAWLERS[0];
  const near = min(5, 'range' in special ? special.range * 0.7 : 4);
  /** Damage of the normal attack every second, when it goes on for a while. */
  const usual = damageAt(def.attack, reachOf(def) * 0.7, foe).alone / max(def.reload, special.cooldown ?? 0, 0.3);
  /** Whoever has to stand close spends much of the time on the way. */
  const busy = def.attack.kind === 'punch' ? 0.35 : 0.6;
  switch (special.kind) {
    case 'shoot': {
      const { alone } = damageAt(special, near, foe);
      // In every direction at once hits the others who are close, too.
      return alone * (special.pierce ? 1.6 : (special.spread ?? 0) > 200 ? 1.5 : 1.15);
    }
    case 'throw': {
      const { alone } = damageAt(special, near, foe);
      // A big puddle keeps people away for as long as it lasts.
      return alone * (1 + special.radius * 0.28) + (special.pool ? (special.pool.damage ?? 0) * special.pool.seconds * 0.35 * (special.row ? 1 + ((special.count ?? 1) - 1) * 0.3 : 1) : 0);
    }
    case 'punch':
      return (special.damage * (special.hits ?? 1) * (special.hits ? 0.8 : 1) + extra(special.effects)) * (1 + special.range * 0.13);
    case 'dash': {
      const drops = special.drops ? special.drops.damage * special.drops.count * 0.3 + (special.drops.pool?.damage ?? 0) * (special.drops.pool?.seconds ?? 0) * 0.3 : 0;
      // Through a wall in no time is more than the same way with your feet. Whoever leaps over a wall is seldom chased
      // from so close that the bombs behind them matter.
      if (special.damage === 0) return special.range * (special.teleport ? 230 : special.jump ? 190 : 150) + (special.jump ? 0 : drops);
      const hop = (special.damage + extra(special.effects)) * (special.hugs ? 1.35 : 0.8) * (1 + (special.radius ?? 0.5) * 0.12) + (special.effects?.lifesteal ?? 0) * special.damage;
      // The way itself: to somebody who runs away, or out of trouble.
      return hop * (1 + ((special.hops ?? 1) - 1) * 0.55) + drops + special.range * 95;
    }
    case 'summon': {
      if (special.wall) return (special.count ?? 5) * 210 + special.hp * 0.3 * min(1, (special.seconds ?? 12) / 12) + (special.ducks ?? 0) * 500;
      if (special.heals) return special.heals.amount * 9 * 0.9 + special.hp * 0.25;
      // Everybody shoots at the wrong one for a while, and whoever stands next to it is sorry.
      if (special.decoy) return special.hp * 0.55 + (special.bursts ? special.bursts.damage * 0.45 : 0);
      const { weapon, house, hp } = special;
      if (!weapon) return hp * 0.4;
      const each = (weapon.damage / weapon.every) * 0.5;
      if (house) {
        // The house stands for about this long before somebody breaks it.
        const stands = min(special.seconds ?? 99, 6 + house.hp / 500);
        const out = min(house.count ?? 99, house.most ?? 99, stands / house.every);
        return each * out * (stands * 0.55 + hp / 450) * 0.8 + house.hp * 0.25;
      }
      return each * (special.count ?? 1) * min(special.seconds ?? 99, 2.5 + hp / 450) + hp * (special.count ?? 1) * 0.2;
    }
    case 'buff': {
      if (special.oneOf) return special.oneOf.reduce((sum, one) => sum + worthOf(def, { ...special, ...one, oneOf: undefined }), 0) / special.oneOf.length;
      const speed = ((special.speed?.percent ?? 0) / 100) * (special.speed?.seconds ?? 0) * WORTH.run;
      const seconds = special.speed?.seconds ?? 0;
      const ride = special.ride?.damage ? (special.ride.damage + extra(special.ride.effects)) * min(2.6, 0.5 + seconds * 0.38) : 0;
      const pump = special.pump ? usual * special.pump.seconds * busy * ((1 + (special.pump.damage * (special.pump.grows ? 2 : 1)) / 100) * (1 + special.pump.rate / 100) - 1) : 0;
      const dance = special.dance ? (special.dance.damage + extra(special.dance.effects)) * (special.dance.seconds / special.dance.every) * 0.2 * special.dance.radius * 0.75 : 0;
      // What helps the others too is worth more. In most fights one of them is close enough.
      const team = special.radius ? 1.4 : 1;
      const help = (special.heal ?? 0) * (special.radius ? 1.3 : 1) + (special.reloads ? usual * def.reload * (def.ammo ?? MAX_AMMO) * 0.62 : 0) + (special.climbs?.seconds ?? 0) * 330 + (special.rewinds?.seconds ?? 0) * 640 + (special.stands?.seconds ?? 0) * WORTH.standing;
      const hack = special.hack ? special.hack.seconds * WORTH.hacked + (special.hack.stun?.seconds ?? 0) * WORTH.stun * 1.5 : 0;
      return speed * team + ride + pump * team + dance + hack + (special.hides?.seconds ?? 0) * WORTH.hidden + (special.double ? usual * special.double.seconds * busy : 0) + (special.shield ? special.shield.percent * special.shield.seconds * 5 : 0) + help;
    }
  }
}

/** Everything one attack brings, with a bit of the next super, and with what it does to the others around. */
function valueAt(def: BrawlerDef, away: number, target: BrawlerDef): { damage: number; heals: number } {
  const both = [def.attack, ...(def.secondAttack ? [def.secondAttack] : [])];
  let [alone, crowd, steal] = [0, 0, 0];
  for (const attack of both) {
    const { alone: a, crowd: c } = damageAt(attack, away, target);
    alone += a / both.length;
    crowd += c / both.length;
    if ('effects' in attack) steal += ((attack.effects?.lifesteal ?? 0) * a) / both.length;
  }
  if (def.grudge?.against === target.id) alone *= 1 + def.grudge.percent / 100;
  return { damage: alone * (1 + superWorth(def) / def.super.charge) + crowd * 0.6, heals: steal };
}

interface Side {
  def: BrawlerDef;
  hp: number;
  ammo: number;
  wait: number;
}

/** One fight, as a sum. From 0 (always loses) to 1 (always wins), seen from `a`. `from`: how far apart they start. */
function duel(a: BrawlerDef, b: BrawlerDef, from: number): number {
  const sides: Side[] = [a, b].map((def) => ({ def, hp: helped(def), ammo: def.ammo ?? MAX_AMMO, wait: 0 }));
  const [near, far] = reachOf(a) < reachOf(b) ? [a, b] : [b, a];
  // The one who has to get closer does. The other one steps back, but not for ever: there are walls.
  const slowed = 'effects' in far.attack ? ((far.attack.effects?.slow?.percent ?? 0) / 100) * 0.6 : 0;
  const closing = max(0.75, speedOf(near) * (1 - slowed) - speedOf(far) * BACKWARDS);
  const goal = min(from, reachOf(near) * 0.78);
  const step = DT;
  let away = from;
  for (let time = 0; time < 40; time += step) {
    away = max(goal, away - closing * step);
    const took = [0, 0];
    for (const [i, side] of sides.entries()) {
      const { def } = side;
      side.wait -= step;
      side.ammo = min(def.ammo ?? MAX_AMMO, side.ammo + step / def.reload);
      if (side.wait > 0 || side.ammo < 1) continue;
      const { damage, heals } = valueAt(def, away, sides[1 - i].def);
      if (damage <= 0) continue;
      side.ammo--;
      side.wait = def.attack.cooldown ?? DEFAULT_COOLDOWN;
      took[1 - i] += damage;
      side.hp = min(helped(def), side.hp + heals);
    }
    sides[0].hp -= took[0];
    sides[1].hp -= took[1];
    if (sides[0].hp > 0 && sides[1].hp > 0) continue;
    // What the winner has left says how clear it was.
    const [left, right] = sides.map(({ hp, def }) => hp / helped(def));
    const clear = 1 - Math.exp(-2.2 * min(1, abs(left - right)));
    return 0.5 + (left > right ? 0.5 : -0.5) * clear;
  }
  return 0.5;
}

/** Something stands in between, and both only try to hurt the other one a bit. Throwing goes over it. */
function poke(a: BrawlerDef, b: BrawlerDef): number {
  const [x, y] = [[a, b], [b, a]].map(([def, target]) => {
    const { damage } = valueAt(def, min(5.4, 5), target);
    const over = def.attack.kind === 'throw' ? 1.35 : 1;
    return ((damage * over) / max(def.reload, def.attack.cooldown ?? DEFAULT_COOLDOWN) + 60) / helped(target);
  });
  return 0.25 + (0.5 * x) / (x + y);
}

export interface Chances {
  all: number;
  field: number;
  corner: number;
  poke: number;
}

/** How often one beats the other, in percent. */
export function chances(a: BrawlerDef, b: BrawlerDef): Chances {
  const field = 100 * duel(a, b, max(reachOf(a), reachOf(b)));
  const corner = 100 * duel(a, b, 3);
  const over = 100 * poke(a, b);
  return { all: field * 0.45 + corner * 0.3 + over * 0.25, field, corner, poke: over };
}

/** The same against everybody else. */
export function strength(def: BrawlerDef, others: readonly BrawlerDef[] = BRAWLERS): Chances {
  const rest = others.filter((o) => o.id !== def.id).map((o) => chances(def, o));
  const mean = (key: keyof Chances) => rest.reduce((sum, r) => sum + r[key], 0) / rest.length;
  return { all: mean('all'), field: mean('field'), corner: mean('corner'), poke: mean('poke') };
}

function show(only: string | undefined): void {
  const cell = (n: number, wide = 8) => n.toFixed(0).padStart(wide);
  const mark = (n: number) => (n > 55 ? ' ▲' : n < 45 ? ' ▼' : '  ');
  const one = BRAWLERS.find((b) => b.id === only);
  if (one) {
    console.log(`${one.id} against     all   field  corner    poke`);
    for (const [other, c] of BRAWLERS.filter((b) => b !== one).map((b) => [b, chances(one, b)] as const).sort(([, x], [, y]) => y.all - x.all)) {
      console.log(`${other.id.padEnd(12)}${cell(c.all)}${mark(c.all)}${cell(c.field, 6)}${cell(c.corner)}${cell(c.poke)}`);
    }
    return;
  }
  console.log('fights won in %   all   field  corner    poke   star 1  star 2  gadget 2   health  attack   super  worth of both gadgets');
  for (const [def, c] of BRAWLERS.map((b) => [b, strength(b)] as const).sort(([, x], [, y]) => y.all - x.all)) {
    const stars = ([0, 1] as const).map((n) => strength(withStar(def, n)).all);
    const other = strength({ ...def, gadget: def.secondGadget }).all;
    const { damage } = valueAt(def, reachOf(def) * 0.7, BRAWLERS[0]);
    console.log(`${def.id.padEnd(13)}${cell(c.all)}${mark(c.all)}${cell(c.field, 6)}${cell(c.corner)}${cell(c.poke)} ${stars.map((s) => cell(s)).join('')}${cell(other, 10)} ${cell(def.hp)}${cell(damage)}${cell(superWorth(def))}${gadgetsOf(def).map((gadget) => cell(worthOf(def, gadget))).join('')}`);
  }
}

if (import.meta.main) show(process.argv[2]);
