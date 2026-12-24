// All sounds are made on the spot by the browser, so there are no sound files.
// Each recipe below is a few beeps and bits of noise on top of each other.

import type { Ability } from '../../shared/brawlers/types.ts';

interface Beep {
  /** Pitch in Hz at the start and at the end. */
  from: number;
  to?: number;
  wave?: OscillatorType;
  seconds: number;
  volume?: number;
  delay?: number;
}

interface Hiss {
  /** Filter frequency at the start and at the end. */
  from: number;
  to?: number;
  filter?: BiquadFilterType;
  sharp?: number;
  seconds: number;
  volume?: number;
  delay?: number;
}

interface Recipe {
  beeps?: Beep[];
  hisses?: Hiss[];
  /** How much the pitch may differ each time, so it does not sound like a machine. */
  vary?: number;
}

const C = 523.25;
/** Notes counted in half steps from C. */
const note = (steps: number): number => C * 2 ** (steps / 12);
const melody = (steps: number[], gap: number, seconds: number, wave: OscillatorType, volume: number): Beep[] =>
  steps.map((step, i) => ({ from: note(step), wave, seconds, volume, delay: i * gap }));

const RECIPES = {
  tap: { beeps: [{ from: 520, to: 780, wave: 'triangle', seconds: 0.06, volume: 0.3 }] },
  back: { beeps: [{ from: 620, to: 380, wave: 'triangle', seconds: 0.07, volume: 0.3 }] },
  pick: { beeps: melody([0, 7], 0.05, 0.09, 'triangle', 0.32) },
  join: { beeps: melody([4, 11], 0.07, 0.12, 'triangle', 0.3) },

  shoot: {
    beeps: [{ from: 720, to: 170, wave: 'square', seconds: 0.09, volume: 0.2 }],
    hisses: [{ from: 3200, to: 700, seconds: 0.07, volume: 0.32 }],
    vary: 0.08,
  },
  shotgun: {
    beeps: [{ from: 230, to: 55, wave: 'sawtooth', seconds: 0.16, volume: 0.32 }],
    hisses: [{ from: 2600, to: 260, seconds: 0.2, volume: 0.55 }],
    vary: 0.08,
  },
  sniper: {
    beeps: [{ from: 1500, to: 120, wave: 'sawtooth', seconds: 0.16, volume: 0.22 }],
    hisses: [{ from: 5200, to: 500, seconds: 0.28, volume: 0.42 }],
    vary: 0.05,
  },
  laser: { beeps: [{ from: 1700, to: 280, wave: 'sawtooth', seconds: 0.13, volume: 0.17 }, { from: 860, to: 200, wave: 'square', seconds: 0.11, volume: 0.1 }], vary: 0.1 },
  strum: {
    beeps: [
      { from: 196, wave: 'sawtooth', seconds: 0.24, volume: 0.15 },
      { from: 294, wave: 'sawtooth', seconds: 0.22, volume: 0.13, delay: 0.012 },
      { from: 392, wave: 'sawtooth', seconds: 0.2, volume: 0.11, delay: 0.024 },
    ],
    vary: 0.12,
  },
  throw: { hisses: [{ from: 500, to: 2300, filter: 'bandpass', sharp: 1.4, seconds: 0.2, volume: 0.5 }], vary: 0.12 },
  whoosh: { hisses: [{ from: 2100, to: 420, filter: 'bandpass', sharp: 1.6, seconds: 0.15, volume: 0.6 }], vary: 0.15 },
  dash: { hisses: [{ from: 380, to: 3000, filter: 'bandpass', sharp: 1.1, seconds: 0.3, volume: 0.6 }] },
  jump: { beeps: [{ from: 190, to: 720, wave: 'triangle', seconds: 0.26, volume: 0.4 }] },
  buff: { beeps: melody([0, 4, 7, 12], 0.055, 0.2, 'triangle', 0.26) },
  toot: {
    beeps: Array.from({ length: 11 }, (_, i) => ({ from: 118 - i * 3 + (i % 3) * 14, to: 62, wave: 'sawtooth' as const, seconds: 0.045, volume: 0.34 - i * 0.02, delay: i * 0.034 })),
    hisses: [{ from: 420, to: 180, seconds: 0.4, volume: 0.35 }],
    vary: 0.22,
  },
  sneeze: { hisses: [{ from: 700, to: 1800, filter: 'bandpass', sharp: 1.2, seconds: 0.09, volume: 0.35 }, { from: 5200, to: 900, seconds: 0.22, volume: 0.6, delay: 0.08 }], beeps: [{ from: 520, to: 190, wave: 'sawtooth', seconds: 0.14, volume: 0.14, delay: 0.08 }], vary: 0.12 },
  rage: {
    beeps: [{ from: 90, to: 260, wave: 'sawtooth', seconds: 0.35, volume: 0.32 }, { from: 260, to: 120, wave: 'sawtooth', seconds: 0.4, volume: 0.3, delay: 0.33 }, { from: 62, to: 40, wave: 'square', seconds: 0.12, volume: 0.3, delay: 0.12 }, { from: 62, to: 40, wave: 'square', seconds: 0.12, volume: 0.3, delay: 0.38 }],
    hisses: [{ from: 2600, to: 5200, seconds: 0.7, volume: 0.22 }],
  },
  /** A big ship leaves the harbor. */
  /** An old tractor: puff, puff, puff. */
  engine: {
    beeps: Array.from({ length: 13 }, (_, i) => ({ from: 96 + (i % 2) * 14, to: 44, wave: 'sawtooth' as const, seconds: 0.09, volume: 0.36 - i * 0.018, delay: i * 0.095 - i * i * 0.002 })),
    hisses: Array.from({ length: 13 }, (_, i) => ({ from: 420, to: 160, seconds: 0.06, volume: 0.42 - i * 0.02, delay: i * 0.095 - i * i * 0.002 })),
    vary: 0.05,
  },
  /** A bottle that somebody shook. */
  fizz: { hisses: [{ from: 5200, to: 2400, filter: 'bandpass', sharp: 0.7, seconds: 0.5, volume: 0.7 }, { from: 1500, to: 300, seconds: 0.06, volume: 0.7 }], beeps: [{ from: 240, to: 900, wave: 'sine', seconds: 0.07, volume: 0.5 }], vary: 0.08 },
  horn: {
    beeps: [92, 116, 138.5].map((from, i) => ({ from, to: from * 0.98, wave: 'sawtooth' as const, seconds: 1.05, volume: 0.3 - i * 0.05, delay: i * 0.02 })),
    hisses: [{ from: 420, to: 260, seconds: 0.95, volume: 0.3 }],
  },
  /** Water at the bow. */
  waves: { hisses: [{ from: 700, to: 2600, filter: 'bandpass', sharp: 0.8, seconds: 0.2, volume: 0.34 }, { from: 2400, to: 500, filter: 'bandpass', sharp: 0.8, seconds: 0.3, volume: 0.28, delay: 0.16 }], vary: 0.2 },
  /** A shopping cart in the air: metal that rattles. */
  cart: {
    hisses: [{ from: 420, to: 1900, filter: 'bandpass', sharp: 1.2, seconds: 0.22, volume: 0.5 }],
    beeps: Array.from({ length: 6 }, (_, i) => ({ from: 1700 + ((i * 5) % 4) * 340, to: 1300, wave: 'triangle' as const, seconds: 0.04, volume: 0.15, delay: 0.03 + i * 0.055 })),
    vary: 0.1,
  },
  /** Fast keys, for a second. */
  typing: { beeps: Array.from({ length: 13 }, (_, i) => ({ from: 1500 + ((i * 7) % 5) * 260, to: 900, wave: 'square' as const, seconds: 0.025, volume: 0.09, delay: i * 0.072 })), hisses: Array.from({ length: 13 }, (_, i) => ({ from: 4200, to: 2600, seconds: 0.02, volume: 0.22, delay: i * 0.072 })) },
  hack: {
    beeps: [{ from: 1400, to: 60, wave: 'sawtooth', seconds: 0.55, volume: 0.2 }, ...melody([24, 19, 24, 12, 17, 5], 0.06, 0.07, 'square', 0.1)],
    hisses: [{ from: 6000, to: 200, seconds: 0.6, volume: 0.35 }],
  },
  /** Metal on metal: one hard knock that rings on. */
  hammer: { beeps: [{ from: 2300, to: 1500, wave: 'triangle', seconds: 0.09, volume: 0.32 }, { from: 3400, to: 2900, wave: 'sine', seconds: 0.16, volume: 0.12 }, { from: 210, to: 90, wave: 'square', seconds: 0.05, volume: 0.22 }], hisses: [{ from: 4200, to: 1200, seconds: 0.04, volume: 0.4 }], vary: 0.1 },
  /** Bricks on top of each other, and three knocks. */
  build: {
    hisses: Array.from({ length: 5 }, (_, i) => ({ from: 900 + (i % 2) * 400, to: 260, seconds: 0.07, volume: 0.55, delay: i * 0.055 })),
    beeps: [0.02, 0.15, 0.28].map((delay, i) => ({ from: 1500 + i * 260, to: 800, wave: 'triangle' as const, seconds: 0.07, volume: 0.26, delay })),
    vary: 0.06,
  },
  /** Three big breaths into a balloon, and the rubber squeaks. */
  inflate: {
    hisses: [0, 1, 2].map((i) => ({ from: 700 + i * 260, to: 2300 + i * 420, filter: 'bandpass' as const, sharp: 1.3, seconds: 0.2, volume: 0.6, delay: 0.13 + i * 0.33 })),
    beeps: [0, 1, 2].map((i) => ({ from: 340 + i * 130, to: 520 + i * 190, wave: 'triangle' as const, seconds: 0.19, volume: 0.16, delay: 0.14 + i * 0.33 })),
  },
  /** A balloon is no more. */
  bang: { hisses: [{ from: 7000, to: 1400, filter: 'highpass', seconds: 0.07, volume: 1 }, { from: 2600, to: 160, seconds: 0.3, volume: 0.8 }], beeps: [{ from: 520, to: 45, wave: 'square', seconds: 0.09, volume: 0.42 }, { from: 150, to: 34, wave: 'sine', seconds: 0.34, volume: 0.65 }], vary: 0.08 },
  /** A small cloud comes out all at once. */
  puff: { hisses: [{ from: 3400, to: 700, filter: 'bandpass', sharp: 0.7, seconds: 0.2, volume: 0.6 }], beeps: [{ from: 560, to: 260, wave: 'sine', seconds: 0.07, volume: 0.22 }], vary: 0.2 },
  /** Going, going, gone. */
  vanish: { beeps: [{ from: 1500, to: 260, wave: 'sine', seconds: 0.4, volume: 0.24 }, { from: 2250, to: 390, wave: 'sine', seconds: 0.36, volume: 0.12, delay: 0.05 }], hisses: [{ from: 4200, to: 500, filter: 'bandpass', sharp: 1.1, seconds: 0.45, volume: 0.35 }] },
  summon: { beeps: [{ from: 300, to: 900, wave: 'square', seconds: 0.12, volume: 0.13 }, { from: 500, to: 1400, wave: 'square', seconds: 0.12, volume: 0.12, delay: 0.11 }] },
  super: {
    beeps: [{ from: 260, to: 1050, wave: 'sawtooth', seconds: 0.22, volume: 0.16 }, ...melody([12, 19], 0.08, 0.16, 'square', 0.09)],
    hisses: [{ from: 900, to: 5200, seconds: 0.28, volume: 0.24 }],
  },

  shout: { beeps: [{ from: 330, to: 520, wave: 'sawtooth', seconds: 0.16, volume: 0.13 }, { from: 520, to: 390, wave: 'sawtooth', seconds: 0.34, volume: 0.14, delay: 0.15 }], hisses: [{ from: 900, to: 1500, filter: 'bandpass', sharp: 2, seconds: 0.45, volume: 0.35 }], vary: 0.06 },

  scream: { beeps: [{ from: 300, to: 620, wave: 'sawtooth', seconds: 0.2, volume: 0.22 }, { from: 620, to: 330, wave: 'sawtooth', seconds: 0.5, volume: 0.24, delay: 0.18 }, { from: 605, to: 318, wave: 'square', seconds: 0.5, volume: 0.1, delay: 0.18 }], hisses: [{ from: 1100, to: 2200, filter: 'bandpass', sharp: 1.6, seconds: 0.7, volume: 0.6 }] },
  /** Two hands meet. */
  clap: { hisses: [{ from: 2600, to: 900, filter: 'bandpass', sharp: 0.8, seconds: 0.05, volume: 1 }, { from: 1700, to: 600, filter: 'bandpass', sharp: 0.9, seconds: 0.09, volume: 0.8, delay: 0.012 }], beeps: [{ from: 900, to: 300, wave: 'triangle', seconds: 0.05, volume: 0.35 }], vary: 0.1 },
  beat: { beeps: [{ from: 190, to: 46, wave: 'sine', seconds: 0.13, volume: 0.9 }, { from: 523, wave: 'square', seconds: 0.07, volume: 0.07, delay: 0.02 }, { from: 784, wave: 'square', seconds: 0.09, volume: 0.07, delay: 0.25 }], hisses: [{ from: 7000, to: 5000, filter: 'highpass', seconds: 0.04, volume: 0.3, delay: 0.25 }] },
  dig: { hisses: Array.from({ length: 6 }, (_, i) => ({ from: 700 + (i % 2) * 300, to: 220, seconds: 0.09, volume: 0.5, delay: i * 0.13 })), beeps: [{ from: 70, to: 120, wave: 'triangle', seconds: 0.7, volume: 0.35 }] },

  hit: { beeps: [{ from: 420, to: 130, wave: 'triangle', seconds: 0.07, volume: 0.42 }], hisses: [{ from: 2400, to: 700, seconds: 0.05, volume: 0.32 }], vary: 0.14 },
  /** Under the sound of a hit that takes a lot. */
  smack: { beeps: [{ from: 210, to: 44, wave: 'sine', seconds: 0.16, volume: 0.75 }], hisses: [{ from: 3800, to: 420, seconds: 0.09, volume: 0.42 }], vary: 0.08 },
  /** A shot against a wall. */
  tock: { beeps: [{ from: 520, to: 210, wave: 'triangle', seconds: 0.045, volume: 0.3 }], hisses: [{ from: 2100, to: 500, seconds: 0.05, volume: 0.3 }], vary: 0.18 },
  rustle: { hisses: [{ from: 2600, to: 4600, filter: 'bandpass', sharp: 0.9, seconds: 0.09, volume: 0.24 }, { from: 4200, to: 2200, filter: 'bandpass', sharp: 0.9, seconds: 0.12, volume: 0.2, delay: 0.06 }], vary: 0.2 },
  hurt: { beeps: [{ from: 260, to: 85, wave: 'square', seconds: 0.13, volume: 0.24 }], hisses: [{ from: 900, to: 260, seconds: 0.12, volume: 0.42 }], vary: 0.08 },
  thud: { hisses: [{ from: 1300, to: 320, seconds: 0.06, volume: 0.32 }], vary: 0.2 },
  boom: { beeps: [{ from: 165, to: 32, wave: 'sine', seconds: 0.42, volume: 0.75 }], hisses: [{ from: 1500, to: 70, seconds: 0.45, volume: 0.75 }], vary: 0.1 },
  crumble: { hisses: [{ from: 1900, to: 240, seconds: 0.2, volume: 0.4 }, { from: 900, to: 180, seconds: 0.18, volume: 0.35, delay: 0.06 }], vary: 0.2 },
  knockout: { beeps: [{ from: 880, to: 110, wave: 'square', seconds: 0.32, volume: 0.18 }, ...melody([12, 16, 19], 0.06, 0.14, 'triangle', 0.24)], hisses: [{ from: 2600, to: 200, seconds: 0.28, volume: 0.4 }] },
  defeated: { beeps: melody([3, 0, -5], 0.12, 0.2, 'square', 0.15) },

  heal: { beeps: melody([7, 12], 0.06, 0.13, 'sine', 0.24) },
  star: { beeps: melody([12, 16, 19], 0.045, 0.11, 'triangle', 0.28) },
  power: { beeps: melody([0, 7, 12, 19], 0.05, 0.13, 'square', 0.12) },
  spawn: { beeps: [{ from: 200, to: 820, wave: 'sine', seconds: 0.3, volume: 0.32 }, ...melody([12], 0.2, 0.2, 'triangle', 0.18)] },
  ready: { beeps: melody([7, 12, 16, 19], 0.06, 0.18, 'square', 0.12) },
  empty: { beeps: [{ from: 180, to: 140, wave: 'square', seconds: 0.07, volume: 0.13 }] },

  kick: { beeps: [{ from: 300, to: 70, wave: 'sine', seconds: 0.12, volume: 0.8 }], hisses: [{ from: 1700, to: 300, seconds: 0.07, volume: 0.32 }], vary: 0.08 },
  goal: { beeps: [...melody([0, 4, 7, 12, 16], 0.09, 0.3, 'square', 0.12), ...melody([12, 16, 19, 24], 0.09, 0.3, 'triangle', 0.2)], hisses: [{ from: 1200, to: 2600, filter: 'bandpass', sharp: 0.5, seconds: 1.4, volume: 0.5 }] },
  beep: { beeps: [{ from: note(0), wave: 'square', seconds: 0.12, volume: 0.17 }] },
  go: { beeps: [{ from: note(12), wave: 'square', seconds: 0.4, volume: 0.17 }, { from: note(7), wave: 'square', seconds: 0.4, volume: 0.12 }] },
  versus: { beeps: [...melody([-12, -12, -5], 0.13, 0.22, 'sawtooth', 0.14), ...melody([0, 0, 7], 0.13, 0.26, 'square', 0.1)] },
  alarm: { beeps: melody([12, 7, 12, 7], 0.11, 0.11, 'square', 0.12) },
  win: { beeps: [...melody([0, 4, 7, 12, 7, 12, 16], 0.12, 0.28, 'square', 0.13), ...melody([-12, -8, -5, 0, -5, 0, 4], 0.12, 0.3, 'triangle', 0.3)] },
  lose: { beeps: [...melody([7, 5, 3, 0], 0.2, 0.34, 'square', 0.12), ...melody([-5, -7, -9, -12], 0.2, 0.4, 'triangle', 0.28)] },
  /** Glass, but blue. */
  crack: { beeps: [{ from: 1900, to: 700, wave: 'triangle', seconds: 0.1, volume: 0.3 }, { from: 2600, to: 1200, wave: 'triangle', seconds: 0.09, volume: 0.2, delay: 0.05 }], hisses: [{ from: 6500, to: 2600, filter: 'highpass', seconds: 0.12, volume: 0.35 }], vary: 0.1 },
  shield: { beeps: [{ from: 420, to: 1250, wave: 'sine', seconds: 0.22, volume: 0.26 }, { from: 840, to: 1700, wave: 'sine', seconds: 0.2, volume: 0.12, delay: 0.06 }] },
  /** A big fire that rolls on for a while. */
  blaze: { hisses: [{ from: 300, to: 1500, seconds: 0.35, volume: 0.7 }, { from: 1500, to: 220, seconds: 1.5, volume: 0.6, delay: 0.25 }, { from: 5200, to: 1800, filter: 'bandpass', sharp: 1.5, seconds: 1.3, volume: 0.16, delay: 0.2 }], beeps: [{ from: 95, to: 45, wave: 'triangle', seconds: 1.1, volume: 0.4 }], vary: 0.06 },
  miss: { hisses: [{ from: 900, to: 4200, filter: 'bandpass', sharp: 2, seconds: 0.16, volume: 0.6 }], vary: 0.1 },
  /** Three bites. */
  snack: { hisses: [0, 0.13, 0.26].map((delay) => ({ from: 2600, to: 900, filter: 'bandpass' as const, sharp: 0.9, seconds: 0.07, volume: 0.7, delay })), beeps: melody([7, 12, 16], 0.13, 0.12, 'sine', 0.16), vary: 0.08 },
  /** The whistle of a train that comes closer. */
  whistle: { beeps: [0, 0.62].flatMap((delay) => [523, 622, 784].map((from) => ({ from, to: from * 0.985, wave: 'square' as const, seconds: delay ? 0.8 : 0.42, volume: 0.09, delay }))), hisses: [{ from: 3200, to: 2600, filter: 'bandpass', sharp: 1.2, seconds: 1.3, volume: 0.2 }] },
  /** Wheels over the gaps between the rails. */
  chug: { hisses: [{ from: 900, to: 200, seconds: 0.12, volume: 0.6 }, { from: 700, to: 160, seconds: 0.14, volume: 0.5, delay: 0.13 }], beeps: [{ from: 82, to: 50, wave: 'triangle', seconds: 0.24, volume: 0.5 }], vary: 0.08 },
  /** In here, out there. */
  port: { beeps: [{ from: 280, to: 1700, wave: 'sine', seconds: 0.2, volume: 0.3 }, { from: 1900, to: 520, wave: 'triangle', seconds: 0.24, volume: 0.22, delay: 0.14 }], hisses: [{ from: 700, to: 5200, filter: 'bandpass', sharp: 2, seconds: 0.3, volume: 0.3 }] },
  /** A flash right next to you, and the rumble after it. */
  thunder: {
    hisses: [{ from: 8000, to: 1200, filter: 'highpass', seconds: 0.09, volume: 0.9 }, { from: 3200, to: 180, seconds: 0.35, volume: 0.8, delay: 0.03 }, { from: 420, to: 70, seconds: 0.9, volume: 0.7, delay: 0.16 }],
    beeps: [{ from: 95, to: 30, wave: 'sawtooth', seconds: 0.5, volume: 0.3, delay: 0.04 }],
    vary: 0.1,
  },
  /** A tape that runs backwards. */
  undo: { beeps: [...melody([24, 19, 16, 12, 7, 0], 0.045, 0.06, 'square', 0.1), { from: 260, to: 1300, wave: 'sine', seconds: 0.2, volume: 0.24, delay: 0.26 }], hisses: [{ from: 600, to: 4200, filter: 'bandpass', sharp: 1.6, seconds: 0.32, volume: 0.35 }] },
  /** A heavy ball on a wooden floor, and pins at the end of it. */
  bowling: { hisses: [{ from: 260, to: 420, seconds: 0.7, volume: 0.75 }], beeps: [{ from: 120, to: 60, wave: 'sine', seconds: 0.1, volume: 0.8 }, { from: 62, to: 74, wave: 'triangle', seconds: 0.7, volume: 0.35, delay: 0.05 }], vary: 0.06 },
  spring: { beeps: [{ from: 130, to: 620, wave: 'triangle', seconds: 0.16, volume: 0.5 }, { from: 420, to: 980, wave: 'sine', seconds: 0.22, volume: 0.22, delay: 0.08 }], vary: 0.08 },
  pop: { beeps: [{ from: 420, to: 1000, wave: 'sine', seconds: 0.08, volume: 0.36 }], vary: 0.2 },
} satisfies Record<string, Recipe>;

export type SoundName = keyof typeof RECIPES;
export const SOUNDS = Object.keys(RECIPES) as SoundName[];

/** The sound that fits an ability, so new brawlers have one without any work. */
export function soundOf(ability: Ability): SoundName {
  switch (ability.kind) {
    case 'shoot': {
      const { shape } = ability.look;
      if (ability.from) return ability.from === 'nose' ? 'sneeze' : 'toot';
      if (ability.holds?.shape === 'paddle') return 'kick';
      if (ability.holds?.shape === 'rootbeer') return 'fizz';
      if (shape === 'wave' && ability.effects?.stun) return 'scream';
      if (shape === 'wave' || shape === 'note') return 'strum';
      if (shape === 'laser') return 'laser';
      if (shape === 'hand') return 'whoosh';
      if (shape === 'snowball' || shape === 'javelin' || shape === 'stone') return 'throw';
      if (shape === 'football') return 'kick';
      if (shape === 'bowling ball') return 'bowling';
      if (shape === 'sausage' || shape === 'boomerang' || shape === 'card' || shape === 'garland' || shape === 'anchor') return 'throw';
      if (shape === 'nail') return 'hammer';
      if (shape === 'cart') return 'cart';
      if (shape === 'flame') return 'blaze';
      if ((ability.bullets ?? 1) >= 4) return 'shotgun';
      return ability.range >= 9 ? 'sniper' : 'shoot';
    }
    case 'throw':
      return 'throw';
    case 'punch':
      if (ability.style === 'confetti') return 'bang';
      if (ability.style === 'lightning') return 'thunder';
      if (ability.style === 'glow') return 'power';
      if (ability.style === 'stomp') return 'boom';
      if (ability.holds?.shape === 'hammer') return 'hammer';
      return ability.yell ? 'scream' : 'whoosh';
    case 'dash':
      if (ability.teleport) return 'port';
      if (ability.drops && ability.damage === 0) return 'toot';
      return ability.jump ? 'jump' : 'dash';
    case 'buff':
      if (ability.sends === 'music') return 'strum';
      if (ability.rewinds) return 'undo';
      if (ability.reloads) return 'ready';
      if (ability.ride?.as === 'tractor') return 'engine';
      if (ability.drinks?.shape === 'cup') return 'snack';
      if (ability.drinks?.shape === 'sandwich') return 'snack';
      return 'buff';
    case 'summon':
      return ability.wall ? 'build' : 'summon';
  }
}

/** Builds a sound inside any audio context. Also used by the sound test. */
export function perform(context: BaseAudioContext, target: AudioNode, name: SoundName, at: number, pitch = 1): void {
  const recipe: Recipe = RECIPES[name];
  for (const b of recipe.beeps ?? []) {
    const start = at + (b.delay ?? 0);
    const tone = context.createOscillator();
    tone.type = b.wave ?? 'sine';
    tone.frequency.setValueAtTime(b.from * pitch, start);
    tone.frequency.exponentialRampToValueAtTime(Math.max(20, (b.to ?? b.from) * pitch), start + b.seconds);
    tone.connect(fader(context, target, start, b.seconds, b.volume ?? 0.3));
    tone.start(start);
    tone.stop(start + b.seconds + 0.02);
  }
  for (const h of recipe.hisses ?? []) {
    const start = at + (h.delay ?? 0);
    const source = context.createBufferSource();
    source.buffer = noise(context);
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = h.filter ?? 'lowpass';
    filter.Q.value = h.sharp ?? 0.7;
    filter.frequency.setValueAtTime(h.from * pitch, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, (h.to ?? h.from) * pitch), start + h.seconds);
    source.connect(filter).connect(fader(context, target, start, h.seconds, h.volume ?? 0.3));
    source.start(start, Math.random() * 0.5);
    source.stop(start + h.seconds + 0.02);
  }
}

function fader(context: BaseAudioContext, target: AudioNode, start: number, seconds: number, volume: number): GainNode {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(volume, start + Math.min(0.008, seconds / 4));
  gain.gain.exponentialRampToValueAtTime(0.0008, start + seconds);
  gain.connect(target);
  return gain;
}

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(context: BaseAudioContext): AudioBuffer {
  let buffer = noises.get(context);
  if (!buffer) {
    buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noises.set(context, buffer);
  }
  return buffer;
}

export class Sound {
  on = true;
  private context: AudioContext | null = null;
  private output: AudioNode | null = null;
  private readonly lastPlayed = new Map<SoundName, number>();

  constructor() {
    // Browsers only allow sound after the first tap or key press.
    const wake = () => this.wake();
    for (const kind of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(kind, wake, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.context?.suspend();
      else this.context?.resume().catch(() => {});
    });
  }

  private wake(): void {
    if (!this.on) return;
    if (!this.context) {
      try {
        this.context = new AudioContext({ latencyHint: 'interactive' });
      } catch {
        this.on = false;
        return;
      }
      // Keeps ten explosions at once from hurting anyone's ears.
      const limiter = this.context.createDynamicsCompressor();
      limiter.threshold.value = -14;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      const volume = this.context.createGain();
      volume.gain.value = 0.62;
      volume.connect(limiter).connect(this.context.destination);
      this.output = volume;
    }
    // iPhones also stop it for phone calls. The next tap brings it back.
    if (this.context.state !== 'running') this.context.resume().catch(() => {});
  }

  play(name: SoundName, options: { volume?: number; side?: number; pitch?: number } = {}): void {
    const { context, output } = this;
    if (!this.on || !context || !output || context.state !== 'running') return;
    const now = context.currentTime;
    // Many hits at the same moment would only be louder, not better.
    if (now - (this.lastPlayed.get(name) ?? -1) < 0.035) return;
    this.lastPlayed.set(name, now);
    const gain = context.createGain();
    gain.gain.value = options.volume ?? 1;
    let end: AudioNode = output;
    if (options.side) {
      const pan = context.createStereoPanner();
      pan.pan.value = Math.max(-0.7, Math.min(0.7, options.side));
      pan.connect(output);
      end = pan;
    }
    gain.connect(end);
    const vary = (RECIPES[name] as Recipe).vary ?? 0;
    perform(context, gain, name, now, (options.pitch ?? 1) * (1 + (Math.random() * 2 - 1) * vary));
    // Let go of the parts when the sound is over.
    setTimeout(() => {
      gain.disconnect();
      if (end !== output) end.disconnect();
    }, 2600);
  }
}
