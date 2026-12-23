// Copy this file to make a brawler out of a friend.
//
//   1. Copy it to a new file, for example `itzik.ts`
//   2. Change the values below (your editor shows what every field means)
//   3. Add the brawler to the list in `index.ts`
//   4. Run `npm test`. It tells you if something is missing or far too strong
//
// Swap `attack` and `super` for any other kind. Look at these for examples:
//   shoot   boomer (fan), zippy (burst), scout (sniper), luna (wave), gizmo (bouncing)
//   throw   pepper
//   punch   bruno
//   dash    zippy (run), bruno (jump)
//   buff    luna
//   summon  gizmo

import type { BrawlerDef } from './types.ts';

export const template: BrawlerDef = {
  id: 'template',
  name: 'My Friend',
  title: 'Says something funny',
  role: 'Fighter',
  color: '#ffc93c',
  hp: 5000,
  speed: 'normal',
  reload: 1.6,

  attack: {
    kind: 'shoot',
    name: 'Football Kick',
    description: 'Kicks a ball at you.',
    damage: 1200,
    range: 8,
    speed: 11,
    size: 0.28,
    look: { shape: 'football', color: '#ffffff' },
  },

  super: {
    kind: 'throw',
    name: 'Pizza Party',
    description: 'Throws pizza over walls. It makes everyone slow.',
    charge: 6000,
    damage: 1200,
    range: 8,
    radius: 2,
    effects: { slow: { percent: 40, seconds: 2 } },
    look: { shape: 'pizza', color: '#ffb347' },
  },

  look: {
    skin: '#e0ac85',
    height: 1,
    width: 1,
    hair: { style: 'curly', color: '#3b2417' },
    beard: { style: 'stubble' },
    glasses: { style: 'round', color: '#222222' },
    face: 'happy',
    shirt: { style: 'jersey', color: '#2f7bff', accent: '#ffffff', text: '10' },
    pants: { style: 'shorts', color: '#ffffff' },
    shoes: '#222222',
    item: { style: 'football' },
  },

  // The same words in Hebrew. Leave out what you do not need.
  hebrew: {
    name: 'חבר שלי',
    title: 'אומר משהו מצחיק',
    attack: { name: 'בעיטה', description: 'כדורגל ישר אליכם.' },
    super: { name: 'מסיבת פיצה', description: 'פיצות שעפות מעל קירות ומאטות את כולם.' },
  },
};
