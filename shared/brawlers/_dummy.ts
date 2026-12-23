// The wooden people of the training ground. Nobody can choose them, so they are not in `index.ts`.

import { findBrawler } from './index.ts';
import type { BrawlerDef, StarPower } from './types.ts';

const nothing: StarPower = { name: 'Wood', description: 'Does nothing.', hebrew: { name: 'עץ', description: 'לא עושה כלום.' } };

export const dummy: BrawlerDef = {
  id: 'dummy',
  name: 'Dummy',
  title: 'Made of wood',
  role: 'Tank',
  color: '#d9a35f',
  hp: 6000,
  speed: 'slow',
  reload: 1.6,

  attack: {
    kind: 'shoot',
    name: 'Ball',
    description: 'A soft ball.',
    damage: 500,
    range: 7,
    speed: 8,
    size: 0.26,
    look: { shape: 'ball', color: '#ff6b5e' },
  },

  // Never used: a dummy does not fill it.
  super: {
    kind: 'throw',
    name: 'Nothing',
    description: 'Nothing.',
    charge: 100000,
    damage: 100,
    range: 5,
    radius: 1,
    look: { shape: 'ball', color: '#ff6b5e' },
  },

  stars: [nothing, nothing],

  look: {
    skin: '#d9a35f',
    head: { long: -0.3, wide: 0.3, nose: -1, ears: -1, brows: -0.6, eyes: -0.2 },
    face: 'surprised',
    shirt: { style: 'tshirt', color: '#f4e6c8', accent: '#e0443e', print: 'target' },
    pants: { style: 'long', color: '#a8733c' },
    shoes: '#7a5128',
    item: { style: 'none' },
  },

  hebrew: { name: 'בובת אימון', title: 'עשויה מעץ' },
};

/** Everybody who can stand on a map: the brawlers, and the dummies. */
export const findFighter = (id: string): BrawlerDef | undefined => findBrawler(id) ?? (id === dummy.id ? dummy : undefined);
