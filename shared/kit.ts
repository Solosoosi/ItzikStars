// What a player chose for their brawler: one of the two star powers, one of the two gadgets,
// two blue add-ons, and an outfit.

import type { BrawlerDef, GadgetAbility, Perk } from './brawlers/types.ts';
import { findGear, type GearId, GEARS } from './gears.ts';
import { WINS_FOR } from './skins.ts';

const BOTS_DRESSED = 0.25;

export interface Kit {
  star: 0 | 1;
  gadget: 0 | 1;
  gears: [GearId, GearId];
  /** Which outfit, see `skins.ts`. It changes nothing about the powers. */
  skin: number;
}

/** For everybody who has not chosen yet. */
export const USUAL_KIT: Kit = { star: 0, gadget: 0, gears: ['shield', 'healing'], skin: 0 };

/** Turns whatever somebody sent or saved into a real choice. */
export function readKit(raw: unknown): Kit {
  const { star, gadget, gears, skin } = (typeof raw === 'object' && raw !== null ? raw : {}) as { star?: unknown; gadget?: unknown; gears?: unknown; skin?: unknown };
  const known = (Array.isArray(gears) ? gears : []).filter((id): id is GearId => typeof id === 'string' && findGear(id) !== undefined);
  const [first = USUAL_KIT.gears[0]] = known;
  const second = [...known, ...USUAL_KIT.gears].find((id) => id !== first) as GearId;
  return { star: star === 1 ? 1 : 0, gadget: gadget === 1 ? 1 : 0, gears: [first, second], skin: WINS_FOR.findIndex((_, i) => i === skin) > 0 ? (skin as number) : 0 };
}

/** Computer players take what they find. */
export function randomKit(random: () => number): Kit {
  const first = Math.floor(random() * GEARS.length);
  const second = (first + 1 + Math.floor(random() * (GEARS.length - 1))) % GEARS.length;
  // Now and then one of them dresses up.
  const skin = random() < BOTS_DRESSED ? 1 + Math.floor(random() * (WINS_FOR.length - 1)) : 0;
  return { star: random() < 0.5 ? 0 : 1, gadget: random() < 0.5 ? 0 : 1, gears: [GEARS[first].id, GEARS[second].id], skin };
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

/** The two gadgets of a brawler, to choose from. */
export const gadgetsOf = (def: BrawlerDef): GadgetAbility[] => [def.gadget, def.secondGadget].filter((ability) => ability !== undefined);

/** The brawler with everything that somebody chose: the numbers of the star power, and their gadget on the green button. */
export function withKit(def: BrawlerDef, { star, gadget }: Pick<Kit, 'star' | 'gadget'>): BrawlerDef {
  const starred = withStar(def, star);
  if (!gadget || !def.secondGadget) return starred;
  const key = `${def.id} ${star} ${gadget}`;
  let made = changed.get(key);
  if (!made) changed.set(key, (made = { ...starred, gadget: starred.secondGadget }));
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
