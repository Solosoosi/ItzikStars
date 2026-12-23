// Outfits: another look for the same brawler, with the same powers. You get them by winning.

import type { BrawlerDef, Look, Skin } from './brawlers/types.ts';

/** So many wins with a brawler unlock their first, second and third outfit. */
export const WINS_FOR = [0, 3, 8, 20];

const GOLD = '#f4b92c';
const PALE = '#fff0b0';

/** The last outfit is the same for everybody: all in gold, with a crown. */
const golden = ({ look }: BrawlerDef): Look => ({
  ...look,
  // A cap that somebody always wears stays, but in gold.
  hat: look.hat ? { ...look.hat, color: GOLD, accent: '#ffffff' } : { style: 'crown', color: '#ffc93c', accent: '#ff4f6d' },
  glasses: look.glasses && { ...look.glasses, color: '#b57a14' },
  shirt: { ...look.shirt, color: GOLD, accent: PALE },
  pants: { ...look.pants, color: '#c98518', ...(look.pants.stripes && { stripes: PALE }) },
  shoes: '#ffd84a',
  item: look.item && { ...look.item, color: '#e8a81f', accent: PALE },
  extrasColor: '#ffd23f',
});

/** Every outfit that there is for somebody, without the normal one. */
export const skinsOf = (def: BrawlerDef): Skin[] => [...(def.skins ?? []), { name: 'Golden', hebrew: 'מוזהב', look: golden(def), color: '#ffc72e' }];

const dressed = new WeakMap<BrawlerDef, BrawlerDef[]>();

/** The brawler in an outfit, only for drawing. 0 is how everybody knows them. They get another `id`, because their model is another one. */
export function dress(def: BrawlerDef, skin = 0): BrawlerDef {
  if (skin === 0) return def;
  const made = dressed.get(def) ?? [];
  dressed.set(def, made);
  if (!made[skin]) {
    const wears = skinsOf(def)[skin - 1];
    if (!wears) return def;
    made[skin] = { ...def, id: `${def.id}~${skin}`, color: wears.color ?? def.color, look: { ...def.look, ...wears.look } };
  }
  return made[skin];
}

/** How many outfits, and the normal one, somebody can wear after so many wins with a brawler. */
export const unlocked = (wins: number): number => WINS_FOR.filter((needed) => wins >= needed).length;
