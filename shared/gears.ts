// The blue add-ons. Every brawler can wear any two of them.

import type { Perk } from './brawlers/types.ts';

export type GearId = 'shield' | 'healing' | 'damage' | 'reload' | 'super' | 'grass' | 'eyes' | 'boots';

export interface Gear {
  id: GearId;
  name: string;
  description: string;
  hebrew: { name: string; description: string };
  perk: Perk;
}

export const GEARS: Gear[] = [
  {
    id: 'shield',
    name: 'Blue Shield',
    description: '700 extra health that comes back when nobody hits you for 6 seconds.',
    hebrew: { name: 'מגן כחול', description: '700 חיים נוספים שחוזרים אחרי 6 שניות בלי לחטוף.' },
    perk: { shield: { hp: 700, wait: 6 } },
  },
  {
    id: 'healing',
    name: 'Quick Healing',
    description: 'You heal 60% faster when nobody bothers you.',
    hebrew: { name: 'ריפוי מהיר', description: 'מתרפאים 60% יותר מהר כשאף אחד לא מפריע.' },
    perk: { healing: 60 },
  },
  {
    id: 'damage',
    name: 'Last Strength',
    description: 'Below half health you hit 15% harder.',
    hebrew: { name: 'שארית הכוח', description: 'מתחת לחצי חיים פוגעים 15% חזק יותר.' },
    perk: { low: { below: 50, damage: 15 } },
  },
  {
    id: 'reload',
    name: 'Quick Hands',
    description: 'Your attacks come back 10% faster.',
    hebrew: { name: 'ידיים זריזות', description: 'היריות נטענות 10% יותר מהר.' },
    perk: { reload: 10 },
  },
  {
    id: 'super',
    name: 'Super Battery',
    description: 'Your super fills up 15% faster.',
    hebrew: { name: 'סוללת אולטי', description: 'האולטי מתמלא 15% יותר מהר.' },
    perk: { charge: 15 },
  },
  {
    id: 'grass',
    name: 'Grass Shoes',
    description: 'You walk 20% faster inside bushes.',
    hebrew: { name: 'נעלי דשא', description: 'הולכים 20% יותר מהר בתוך שיחים.' },
    perk: { bush: { speed: 20 } },
  },
  {
    id: 'eyes',
    name: 'Sharp Eyes',
    description: 'Whoever you hit cannot hide in a bush for 3 more seconds.',
    hebrew: { name: 'עין חדה', description: 'מי שפגעתם בו לא יכול להתחבא בשיח עוד 3 שניות.' },
    perk: { sight: 3 },
  },
  {
    id: 'boots',
    name: 'Heavy Boots',
    description: 'Slowing, stunning and pushing only work half as much on you.',
    hebrew: { name: 'מגפיים כבדים', description: 'האטה, הימום ודחיפה עובדים עליכם רק חצי.' },
    perk: { tough: 50 },
  },
];

export const findGear = (id: string): Gear | undefined => GEARS.find((gear) => gear.id === id);
