// What a player chose for their brawler: one of the two star powers, and two blue add-ons.

import type { BrawlerDef, Perk } from './brawlers/types.ts';
import { findGear, type GearId, GEARS } from './gears.ts';

export interface Kit {
  star: 0 | 1;
  gears: [GearId, GearId];
}

/** For everybody who has not chosen yet. */
export const USUAL_KIT: Kit = { star: 0, gears: ['shield', 'healing'] };

/** Turns whatever somebody sent or saved into a real choice. */
export function readKit(raw: unknown): Kit {
  const { star, gears } = (typeof raw === 'object' && raw !== null ? raw : {}) as { star?: unknown; gears?: unknown };
  const known = (Array.isArray(gears) ? gears : []).filter((id): id is GearId => typeof id === 'string' && findGear(id) !== undefined);
  const [first = USUAL_KIT.gears[0]] = known;
  const second = [...known, ...USUAL_KIT.gears].find((id) => id !== first) as GearId;
  return { star: star === 1 ? 1 : 0, gears: [first, second] };
}

/** Computer players take what they find. */
export function randomKit(random: () => number): Kit {
  const first = Math.floor(random() * GEARS.length);
  const second = (first + 1 + Math.floor(random() * (GEARS.length - 1))) % GEARS.length;
  return { star: random() < 0.5 ? 0 : 1, gears: [GEARS[first].id, GEARS[second].id] };
}

/** Everything that a choice does all the time. */
export const perksOf = (def: BrawlerDef, kit: Kit): Perk[] =>
  [def.stars[kit.star].perk, ...kit.gears.map((id) => findGear(id)?.perk)].filter((perk) => perk !== undefined);

const changed = new Map<string, BrawlerDef>();

/** The brawler with the numbers that the star power changes. */
export function withStar(def: BrawlerDef, star: 0 | 1): BrawlerDef {
  const { change } = def.stars[star];
  if (!change) return def;
  const key = `${def.id} ${star}`;
  let made = changed.get(key);
  if (!made) changed.set(key, (made = merge(def, change)));
  return made;
}

const isPlain = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A copy with the new numbers in it. */
function merge<T>(old: T, change: unknown): T {
  if (!isPlain(old) || !isPlain(change)) return (change ?? old) as T;
  const result: Record<string, unknown> = { ...old };
  for (const [name, value] of Object.entries(change)) result[name] = merge(old[name], value);
  return result as T;
}
