// Copy this file to make a brawler out of a friend.
//
//   1. Copy it to a new file, for example `itzik.ts`
//   2. Change the values below (your editor shows what every field means)
//   3. Add the brawler to the list in `index.ts`
//   4. Run `npm test`. It tells you if something is missing or far too strong
//
// Swap `attack` and `super` for any other kind. Look at these for examples:
//   shoot   yotkay (fan), rotem (burst), shaglil (sniper), iftach (rolls), heiblum (misses a lot)
//   throw   avinoam, yuval, alon (three at once, and a balloon)
//   punch   omrezi, avner (wild), nitzan (scream)
//   dash    tima (run), omrezi, odex (jump)
//   buff    amon, yotkay, iftach, yam, halias (nobody sees him)
//   summon  nir, goni, yuval (heals), tomi (a wall)
//
// `gadget` and `secondGadget` are for the green button: something small from the life of the friend,
// of any kind, and it comes back after `recharge` seconds. Players choose one of the two. Look at a few of them. `hillel` has several supers.
//
// Hair, clothes and faces are in docs/add-a-friend.md, with pictures. `head` makes the
// face somebody's own: a long or round face, big ears, thick eyebrows...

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
    damage: 1320,
    range: 6,
    speed: 11,
    size: 0.28,
    look: { shape: 'football', color: '#ffffff' },
  },

  super: {
    kind: 'throw',
    name: 'Pizza Party',
    description: 'Throws pizza over walls. It makes everyone slow.',
    charge: 7000,
    damage: 1320,
    range: 6,
    radius: 2,
    effects: { slow: { percent: 40, seconds: 2 } },
    look: { shape: 'pizza', color: '#ffb347' },
  },

  gadget: {
    kind: 'buff',
    logo: 'water',
    recharge: 15,
    name: 'Water Break',
    description: 'Drinks some water, and feels better.',
    cooldown: 0.6,
    heal: 1500,
    drinks: { shape: 'water', color: '#9fdcff' },
    color: '#9fdcff',
  },
  secondGadget: {
    kind: 'dash',
    logo: 'jump',
    recharge: 15,
    name: 'Quick Jump',
    description: 'Over the wall and away.',
    damage: 0,
    range: 4.5,
    speed: 9,
    jump: true,
    color: '#ffe45c',
  },

  stars: [
    {
      name: 'Two Balls',
      description: 'Kicks two balls instead of one. They are a bit softer.',
      hebrew: { name: 'שני כדורים', description: 'בועט שני כדורים במקום אחד. הם קצת יותר רכים.' },
      change: { attack: { bursts: 2, damage: 770 } },
    },
    {
      name: 'Second Wind',
      description: 'Every knockout gives a quarter of the health back.',
      hebrew: { name: 'אוויר חדש', description: 'כל נוק־אאוט מחזיר רבע מהחיים.' },
      perk: { afterKnockout: { heal: 25 } },
    },
  ],

  look: {
    skin: '#e0ac85',
    height: 1,
    width: 1,
    head: { long: 0.2, jaw: 0.2, nose: 0.3, ears: 0, brows: 0.3 },
    hair: { style: 'curly', color: '#3b2417', tips: '#7a5236' },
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
    gadget: { name: 'הפסקת מים', description: 'שותה קצת מים ומרגיש יותר טוב.' },
    secondGadget: { name: 'קפיצה מהירה', description: 'מעל הקיר, והלכנו.' },
  },
};
