// Hair. A haircut is a smooth mass on the head and a few big locks on top of it, each of them
// carved like clay: thick in the middle, a crisp edge, a curved point. Curls are short, fat hooks.

import { BufferAttribute, BufferGeometry, Color, type ColorRepresentation, Vector3 } from 'three';
import type { HairStyle } from '../../../../shared/brawlers/types.ts';
import { ball, bend, close, darker, ease, lighter, mix, paint, type Placement, ring, shell, steps, sweep, type Triple } from '../sculpt.ts';
import { Bone, type Body, HEAD } from './parts.ts';
import type { Skull } from './skull.ts';

const R = HEAD;
const GLOSS = 0.3;
const { abs, atan2, cos, max, min, PI, sin } = Math;

type Put = (shape: Parameters<Body['model']['add']>[1], color: ColorRepresentation | null, place?: Placement, bone?: number) => void;
/** Heights around the head: over the forehead, at the temples, over the ears, in the neck. */
type Edge = [front: number, temple: number, ear: number, neck: number];

/** One big lock: the way it lies on the head, from the root to the point. */
interface Lock {
  /** Degrees around the head (0 is the front, 90 the ear), degrees up, and how far off the head. */
  way: [around: number, up: number, off: number][];
  /** Half of its width, in head sizes. */
  wide: number;
  /** How thick it is, compared to its width. */
  thick?: number;
  /** 0 ends in a point, 1 is cut straight. */
  blunt?: number;
  /** The same lock on the other side as well. */
  both?: boolean;
  /** Lighter or darker than the others. */
  light?: number;
}

interface Cut {
  /** Where the smooth mass ends. The locks hide its edge. */
  ends: Edge;
  /** Where the hair on the skin ends, when that is lower. For short sides. */
  skin?: Edge;
  /** How thick the mass is on top, at the sides and in the back. */
  mass: [top: number, side: number, back: number];
  locks?: Lock[];
  /** Curls all over instead of locks, and how big they are. */
  curls?: number;
  /** Extra length hanging down in the neck. */
  tail?: number;
}

/** Locks that hang next to each other, like a fringe. */
const row = (arounds: number[], lock: (around: number, n: number) => Lock): Lock[] => arounds.map(lock);

const CUTS: Partial<Record<HairStyle, Cut>> = {
  // Thick, straight and heavy, cut in one line over the eyes.
  bowl: {
    ends: [0.5, 0.3, 0.08, -0.26],
    mass: [0.24, 0.24, 0.24],
    locks: [
      ...row([180, 148, -150], (a) => ({ way: [[a, 60, 0.2], [a, 30, 0.28], [a, 4, 0.25], [a, -20, 0.12]], wide: 0.4, thick: 0.4, blunt: 0.7 })),
      { way: [[60, 78, 0.2], [100, 48, 0.28], [108, 14, 0.27], [106, -14, 0.14]], wide: 0.36, thick: 0.4, blunt: 0.6, both: true },
      { way: [[30, 80, 0.2], [66, 52, 0.28], [76, 20, 0.27], [77, -4, 0.15]], wide: 0.31, thick: 0.42, blunt: 0.6, both: true, light: 0.05 },
      ...row([-50, -30, 48, 28], (a, n) => ({ way: [[a * 0.5, 84, 0.2], [a * 0.9, 56, 0.31], [a, 36, 0.28], [a * 1.02, 15, 0.14]], wide: 0.25, thick: 0.42, blunt: 0.6, light: n % 2 ? 0.05 : -0.04 })),
      { way: [[20, 88, 0.2], [-6, 60, 0.34], [-10, 38, 0.31], [-11, 17, 0.16]], wide: 0.25, thick: 0.42, blunt: 0.55 },
      { way: [[-60, 86, 0.2], [6, 62, 0.35], [10, 38, 0.33], [11, 19, 0.17]], wide: 0.24, thick: 0.42, blunt: 0.5, light: 0.06 },
    ],
  },
  // Short, pushed to the front.
  crop: {
    ends: [0.6, 0.5, 0.42, 0.22],
    skin: [0.55, 0.34, -0.02, -0.4],
    mass: [0.17, 0.07, 0.07],
    locks: [
      ...row([-58, -36, 58, 36], (a) => ({ way: [[a * 1.2, 76, 0.1], [a * 1.05, 54, 0.2], [a, 34, 0.08]], wide: 0.21, thick: 0.45, blunt: 0.35 })),
      ...row([-14, 13], (a, n) => ({ way: [[a * 2, 80, 0.12], [a * 1.3, 56, 0.24], [a, 32, 0.09]], wide: 0.2, thick: 0.45, blunt: 0.35, light: n * 0.06 })),
      ...row([-90, 90], (a) => ({ way: [[a, 72, 0.12], [a * 0.95, 48, 0.16], [a * 0.9, 27, 0.05]], wide: 0.25, thick: 0.4, blunt: 0.4 })),
      { way: [[150, 72, 0.14], [30, 84, 0.24], [18, 62, 0.23]], wide: 0.2, thick: 0.45, both: true, light: 0.05 },
      { way: [[180, 40, 0.1], [180, 80, 0.22], [0, 72, 0.25]], wide: 0.22, thick: 0.45, light: -0.03 },
    ],
  },
  // Very short, in a clean line over the forehead.
  trim: {
    ends: [0.55, 0.46, 0.36, 0.12],
    skin: [0.52, 0.36, -0.02, -0.42],
    mass: [0.1, 0.04, 0.05],
    locks: [
      ...row([-62, -38, -13, 13, 38, 62], (a, n) => ({ way: [[a * 1.5, 66, 0.07], [a * 1.15, 50, 0.13], [a, 29, 0.045]], wide: 0.19, thick: 0.34, blunt: 0.72, light: n % 2 ? 0.05 : -0.03 })),
      ...row([-104, -62, -20, 20, 62, 104], (a, n) => ({ way: [[a * 1.4, 84, 0.08], [a * 1.15, 72, 0.15], [a, 53, 0.11]], wide: 0.2, thick: 0.34, blunt: 0.6, light: n % 2 ? -0.02 : 0.05 })),
      ...row([150, -150, 180], (a) => ({ way: [[a, 34, 0.05], [a, 58, 0.12], [a, 84, 0.14]], wide: 0.26, thick: 0.3, blunt: 0.5 })),
    ],
  },
  // Short and neat, with a parting: everything is combed over to one side.
  side: {
    ends: [0.62, 0.5, 0.4, 0.16],
    skin: [0.58, 0.36, -0.04, -0.42],
    mass: [0.15, 0.06, 0.07],
    locks: [
      { way: [[-50, 45, 0.05], [-18, 50, 0.2], [22, 48, 0.21], [58, 35, 0.05]], wide: 0.17, thick: 0.5, light: 0.05 },
      { way: [[-60, 56, 0.06], [-22, 65, 0.25], [28, 62, 0.25], [72, 43, 0.06]], wide: 0.18, thick: 0.5, light: 0.1 },
      { way: [[-72, 66, 0.07], [-28, 80, 0.25], [52, 74, 0.25], [86, 47, 0.06]], wide: 0.19, thick: 0.45 },
      { way: [[-98, 66, 0.07], [-150, 84, 0.22], [96, 74, 0.22], [104, 45, 0.06]], wide: 0.2, thick: 0.42, light: 0.06 },
      { way: [[-128, 62, 0.07], [180, 74, 0.18], [128, 62, 0.18], [122, 36, 0.05]], wide: 0.22, thick: 0.4, light: -0.03 },
      { way: [[-156, 50, 0.06], [172, 54, 0.15], [148, 38, 0.13], [142, 16, 0.04]], wide: 0.22, thick: 0.38 },
      // The other side of the parting goes straight down.
      { way: [[-66, 54, 0.06], [-80, 40, 0.12], [-86, 18, 0.03]], wide: 0.19, thick: 0.38, light: -0.05 },
      { way: [[-108, 56, 0.07], [-116, 38, 0.13], [-116, 14, 0.03]], wide: 0.22, thick: 0.36, light: -0.03 },
      { way: [[-152, 42, 0.06], [-158, 22, 0.11], [-158, 0, 0.03]], wide: 0.23, thick: 0.34, light: -0.05 },
    ],
  },
  // Short, thick, in all directions.
  short: {
    ends: [0.56, 0.4, 0.2, -0.08],
    skin: [0.52, 0.34, 0, -0.36],
    mass: [0.2, 0.12, 0.13],
    locks: [
      { way: [[70, 66, 0.12], [80, 36, 0.2], [70, 10, 0.05]], wide: 0.24, both: true },
      { way: [[110, 60, 0.12], [114, 30, 0.2], [104, 2, 0.05]], wide: 0.27, both: true, light: -0.05 },
      ...row([180, 145, -145], (a) => ({ way: [[a, 58, 0.12], [a, 24, 0.2], [a * 0.97, -12, 0.05]], wide: 0.32 })),
      { way: [[-70, 70, 0.14], [-50, 52, 0.26], [-34, 30, 0.1]], wide: 0.23 },
      { way: [[60, 72, 0.14], [50, 54, 0.26], [48, 30, 0.08]], wide: 0.24 },
      { way: [[-60, 82, 0.14], [-24, 60, 0.31], [-4, 33, 0.13]], wide: 0.23, light: 0.05 },
      { way: [[40, 84, 0.14], [22, 62, 0.33], [24, 36, 0.16]], wide: 0.23, light: 0.08 },
      { way: [[150, 60, 0.12], [140, 80, 0.3], [20, 80, 0.42]], wide: 0.22, light: 0.05 },
      { way: [[-140, 56, 0.12], [-130, 76, 0.28], [-60, 78, 0.44]], wide: 0.24 },
      { way: [[-10, 70, 0.14], [-60, 74, 0.32], [-100, 64, 0.42]], wide: 0.2, light: 0.1 },
    ],
  },
  // Not combed for a week.
  messy: {
    ends: [0.5, 0.3, 0.08, -0.26],
    mass: [0.27, 0.2, 0.2],
    locks: [
      { way: [[80, 60, 0.16], [92, 26, 0.3], [84, -8, 0.12], [70, -18, 0.1]], wide: 0.27, both: true },
      { way: [[120, 58, 0.16], [126, 22, 0.32], [118, -16, 0.2], [104, -24, 0.24]], wide: 0.3, both: true, light: -0.05 },
      ...row([180, 150, -150], (a) => ({ way: [[a, 56, 0.16], [a, 20, 0.32], [a * 0.96, -18, 0.16], [a * 0.92, -28, 0.2]], wide: 0.33 })),
      { way: [[60, 70, 0.18], [66, 44, 0.34], [58, 18, 0.16], [48, 10, 0.12]], wide: 0.25, both: true, light: 0.03 },
      { way: [[-80, 78, 0.18], [-42, 56, 0.38], [-30, 32, 0.24], [-12, 20, 0.12]], wide: 0.25 },
      { way: [[80, 80, 0.18], [36, 58, 0.38], [28, 32, 0.24], [34, 16, 0.12]], wide: 0.25, light: 0.05 },
      { way: [[150, 78, 0.18], [8, 66, 0.44], [2, 40, 0.32], [10, 21, 0.14]], wide: 0.25, light: 0.08 },
      { way: [[-170, 50, 0.16], [-170, 76, 0.36], [-60, 80, 0.45], [-44, 62, 0.46]], wide: 0.28 },
      { way: [[150, 46, 0.16], [140, 70, 0.36], [84, 74, 0.46], [68, 58, 0.48]], wide: 0.28, light: 0.05 },
      { way: [[-60, 66, 0.2], [-100, 68, 0.38], [-120, 50, 0.44], [-124, 36, 0.46]], wide: 0.27, light: 0.04 },
      { way: [[20, 74, 0.2], [100, 80, 0.42], [150, 62, 0.48], [156, 46, 0.5]], wide: 0.28, light: 0.09 },
    ],
  },
  // One heavy wave of hair that falls over the forehead.
  fringe: {
    ends: [0.52, 0.32, 0.12, -0.24],
    skin: [0.5, 0.3, -0.04, -0.4],
    mass: [0.3, 0.2, 0.2],
    locks: [
      { way: [[84, 60, 0.16], [94, 28, 0.28], [86, 0, 0.1]], wide: 0.28, both: true },
      { way: [[122, 58, 0.16], [126, 22, 0.3], [116, -12, 0.1]], wide: 0.31, both: true, light: -0.05 },
      ...row([180, 150, -150], (a) => ({ way: [[a, 58, 0.16], [a, 20, 0.3], [a * 0.97, -18, 0.08]], wide: 0.33 })),
      { way: [[60, 66, 0.2], [66, 40, 0.3], [62, 18, 0.12]], wide: 0.24 },
      { way: [[70, 78, 0.22], [44, 58, 0.38], [42, 36, 0.28], [52, 17, 0.12]], wide: 0.26, light: -0.03 },
      { way: [[90, 84, 0.24], [18, 64, 0.46], [18, 40, 0.38], [30, 19, 0.16]], wide: 0.29, light: 0.03 },
      { way: [[120, 84, 0.26], [-14, 66, 0.5], [-12, 40, 0.42], [6, 18, 0.18]], wide: 0.3, light: 0.06 },
      { way: [[150, 78, 0.26], [-48, 68, 0.48], [-46, 40, 0.4], [-24, 17, 0.18], [-12, 14, 0.14]], wide: 0.29, light: 0.02 },
      { way: [[-170, 66, 0.22], [-84, 62, 0.42], [-74, 34, 0.34], [-54, 14, 0.14]], wide: 0.28, light: -0.03 },
      { way: [[176, 40, 0.18], [170, 72, 0.4], [70, 84, 0.52]], wide: 0.3, light: 0.04 },
    ],
  },
  // Short sides, and on top nobody has seen a comb for days.
  tousled: {
    ends: [0.52, 0.38, 0.22, -0.02],
    skin: [0.5, 0.3, -0.08, -0.42],
    mass: [0.38, 0.14, 0.18],
    locks: [
      { way: [[84, 62, 0.18], [98, 36, 0.28], [92, 14, 0.09]], wide: 0.25, both: true, light: -0.05 },
      ...row([180, 145, -145], (a) => ({ way: [[a, 60, 0.18], [a, 30, 0.32], [a * 0.97, 0, 0.09]], wide: 0.32, light: -0.03 })),
      // Over the forehead, all of different lengths.
      { way: [[-96, 80, 0.24], [-68, 58, 0.42], [-60, 34, 0.32], [-66, 14, 0.2]], wide: 0.19, light: -0.02 },
      { way: [[-70, 84, 0.24], [-44, 60, 0.48], [-38, 38, 0.38], [-26, 21, 0.18]], wide: 0.18, light: 0.05 },
      { way: [[-40, 86, 0.24], [-20, 62, 0.5], [-20, 42, 0.42], [-30, 25, 0.26]], wide: 0.17, light: 0.1 },
      { way: [[60, 86, 0.24], [2, 64, 0.5], [-2, 42, 0.42], [-12, 22, 0.18]], wide: 0.19 },
      { way: [[70, 84, 0.24], [18, 62, 0.5], [18, 42, 0.42], [24, 24, 0.2]], wide: 0.18, light: 0.08 },
      { way: [[90, 82, 0.24], [36, 60, 0.48], [32, 38, 0.38], [40, 17, 0.18], [50, 7, 0.14]], wide: 0.19, light: 0.03 },
      { way: [[110, 78, 0.22], [60, 56, 0.42], [58, 34, 0.32], [72, 16, 0.22]], wide: 0.19, light: 0.1 },
      // On top they stand up and go wherever they like.
      { way: [[-30, 60, 0.3], [-40, 72, 0.52], [-52, 66, 0.68], [-70, 56, 0.74]], wide: 0.19, light: 0.08 },
      { way: [[20, 62, 0.3], [30, 74, 0.54], [46, 68, 0.7], [62, 58, 0.78]], wide: 0.19, light: 0.04 },
      { way: [[-10, 58, 0.3], [-10, 72, 0.56], [4, 78, 0.72], [40, 76, 0.82]], wide: 0.18, light: 0.12 },
      { way: [[-120, 58, 0.26], [-110, 74, 0.5], [-100, 64, 0.66], [-104, 50, 0.7]], wide: 0.21, light: 0.02 },
      { way: [[120, 56, 0.26], [112, 72, 0.5], [104, 62, 0.66], [110, 48, 0.7]], wide: 0.21, light: 0.08 },
      { way: [[180, 48, 0.24], [170, 70, 0.48], [160, 62, 0.64], [156, 46, 0.68]], wide: 0.22, light: 0.05 },
      { way: [[-160, 50, 0.24], [-150, 74, 0.5], [-160, 72, 0.68], [-172, 56, 0.74]], wide: 0.2, light: 0.11 },
    ],
  },
  // Long on the sides and in the neck, everything flips out.
  shaggy: {
    ends: [0.5, 0.24, -0.06, -0.44],
    mass: [0.24, 0.2, 0.2],
    tail: 0.12,
    locks: [
      { way: [[84, 60, 0.14], [96, 22, 0.28], [92, -18, 0.18], [84, -38, 0.26]], wide: 0.27, both: true },
      { way: [[122, 58, 0.14], [128, 16, 0.3], [124, -28, 0.22], [116, -46, 0.36]], wide: 0.3, both: true, light: -0.05 },
      ...row([180, 152, -152], (a) => ({ way: [[a, 56, 0.14], [a, 14, 0.3], [a * 0.98, -30, 0.24], [a * 0.95, -48, 0.4]], wide: 0.33 })),
      { way: [[60, 72, 0.18], [66, 42, 0.34], [68, 8, 0.2], [58, -12, 0.12]], wide: 0.25, both: true, light: 0.05 },
      { way: [[-60, 80, 0.2], [-44, 58, 0.38], [-44, 32, 0.28], [-58, 13, 0.16]], wide: 0.25 },
      { way: [[-20, 84, 0.2], [-16, 62, 0.42], [-12, 38, 0.32], [-30, 18, 0.16]], wide: 0.25, light: 0.06 },
      { way: [[40, 84, 0.2], [14, 62, 0.42], [16, 38, 0.32], [6, 18, 0.14]], wide: 0.25, light: 0.03 },
      { way: [[70, 78, 0.2], [42, 58, 0.38], [42, 32, 0.28], [34, 14, 0.14]], wide: 0.25, light: 0.09 },
      { way: [[180, 44, 0.16], [178, 74, 0.36], [60, 84, 0.46], [50, 70, 0.5]], wide: 0.27, light: 0.05 },
      { way: [[-140, 50, 0.16], [-130, 74, 0.34], [-70, 70, 0.46]], wide: 0.25, light: 0.02 },
    ],
  },
  // Parted in the middle, open like a curtain.
  curtain: {
    ends: [0.66, 0.3, 0.04, -0.3],
    mass: [0.2, 0.18, 0.18],
    locks: [
      { way: [[122, 58, 0.14], [128, 18, 0.28], [122, -22, 0.12]], wide: 0.31, both: true, light: -0.05 },
      ...row([180, 152, -152], (a) => ({ way: [[a, 58, 0.14], [a, 18, 0.28], [a * 0.98, -24, 0.1]], wide: 0.33 })),
      { way: [[60, 70, 0.16], [88, 34, 0.28], [90, 2, 0.18], [80, -14, 0.08]], wide: 0.28, both: true, light: -0.02 },
      { way: [[4, 66, 0.16], [40, 56, 0.34], [64, 26, 0.26], [64, -4, 0.12], [58, -14, 0.1]], wide: 0.27, both: true, light: 0.04 },
      { way: [[-4, 60, 0.12], [-22, 48, 0.24], [-42, 24, 0.17], [-44, 6, 0.08]], wide: 0.17, light: 0.1 },
      { way: [[6, 60, 0.12], [26, 46, 0.24], [46, 22, 0.17], [46, 0, 0.08]], wide: 0.18, light: 0.1 },
      { way: [[178, 56, 0.14], [150, 84, 0.26], [10, 76, 0.24]], wide: 0.24, both: true },
    ],
  },
  // Short sides, and a big soft wave on top.
  wavy: {
    ends: [0.58, 0.46, 0.4, 0.14],
    skin: [0.52, 0.32, -0.04, -0.42],
    mass: [0.32, 0.1, 0.12],
    locks: [
      ...row([180, 145, -145], (a) => ({ way: [[a, 66, 0.2], [a, 40, 0.28], [a * 0.97, 10, 0.06]], wide: 0.31 })),
      { way: [[100, 70, 0.2], [100, 46, 0.26], [92, 20, 0.06]], wide: 0.29, both: true, light: -0.04 },
      { way: [[66, 34, 0.08], [58, 50, 0.3], [84, 62, 0.42], [110, 52, 0.42]], wide: 0.22, light: 0.02 },
      { way: [[52, 32, 0.08], [30, 50, 0.36], [50, 70, 0.54], [90, 72, 0.6], [104, 62, 0.54]], wide: 0.25, light: 0.05 },
      { way: [[30, 32, 0.08], [2, 48, 0.4], [6, 70, 0.6], [80, 84, 0.68], [104, 74, 0.62]], wide: 0.26, light: 0.08 },
      { way: [[2, 33, 0.08], [-26, 46, 0.38], [-36, 66, 0.6], [-70, 82, 0.7], [160, 80, 0.62]], wide: 0.26, light: 0.04 },
      { way: [[-28, 33, 0.08], [-52, 46, 0.32], [-66, 64, 0.5], [-110, 74, 0.58], [-150, 66, 0.5]], wide: 0.25 },
      { way: [[-52, 34, 0.08], [-76, 46, 0.24], [-100, 58, 0.4], [-132, 58, 0.44]], wide: 0.21, light: 0.04 },
    ],
  },
  curly: { ends: [0.48, 0.3, 0.1, -0.24], mass: [0.26, 0.18, 0.2], curls: 1 },
  'curly top': { ends: [0.52, 0.44, 0.4, 0.16], skin: [0.52, 0.34, -0.04, -0.44], mass: [0.3, 0.12, 0.14], curls: 1 },
  'curly fringe': { ends: [0.37, 0.17, 0.06, -0.2], mass: [0.36, 0.19, 0.2], curls: 1 },
  'short curls': { ends: [0.52, 0.42, 0.3, 0.02], skin: [0.5, 0.32, -0.04, -0.42], mass: [0.2, 0.09, 0.1], curls: 0.76 },
  mop: { ends: [0.42, 0.14, -0.2, -0.56], mass: [0.42, 0.34, 0.36], curls: 1.2 },
  mullet: { ends: [0.52, 0.32, -0.02, -0.5], mass: [0.28, 0.18, 0.22], curls: 1, tail: 0.15 },
};

/** How far some hair sticks out, so headphones and headbands go around it. */
export const bulkOf = (style: HairStyle): number => ({ afro: 1.72, buzz: 1.03, long: 1.12 } as Partial<Record<HairStyle, number>>)[style] ?? 1.08 + (CUTS[style]?.mass[1] ?? 0);

/** Always the same surprises, so a brawler looks the same on every phone. */
function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** The height of an edge around the head: over the forehead, the temples, the ears and the neck. */
function edgeAt([front, temple, ear, neck]: Edge, x: number, z: number, open = 0.2): number {
  const around = abs(atan2(x, z)) / PI;
  if (around < open) return front;
  if (around < 0.36) return front + (temple - front) * ease(open, 0.36, around);
  if (around < 0.52) return temple + (ear - temple) * ease(0.36, 0.52, around);
  return ear + (neck - ear) * ease(0.52, 0.86, around);
}

/** The hair lying flat on the skin, under the locks. */
function cap(skull: Skull, edge: Edge, thick: number, color: ColorRepresentation, put: Put, below = 9): void {
  const direction = new Vector3();
  const shape = shell(1, (x, y, z) => min(y - edgeAt(edge, x, z), below - y), 34);
  put(bend(shape, (p) => p.copy(skull.bare(direction.copy(p).normalize(), thick))), color, { shine: 0.2, shade: 0.24, line: 0.6 });
}

const towards = (around: number, up: number): Vector3 => {
  const [a, e] = [(around * PI) / 180, (up * PI) / 180];
  return new Vector3(sin(a) * cos(e), sin(e), cos(a) * cos(e));
};

/** A smooth way through some values, like a bent wire. */
function through<T>(all: T[], t: number, blend: (a: T, b: T, c: T, d: T, f: number) => T): T {
  const far = t * (all.length - 1);
  const i = min(all.length - 2, Math.floor(far));
  return blend(all[max(0, i - 1)], all[i], all[i + 1], all[min(all.length - 1, i + 2)], far - i);
}
const bent = (a: number, b: number, c: number, d: number, f: number): number =>
  0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);

interface Tints {
  deep: Color;
  main: Color;
  tip: Color;
  edge: Color;
}

/**
 * The shape of a lock along a way in space. Seen from above it is a leaf with a curved point, and
 * across it is a dome with a sharp edge. A dark rim below draws a line around it.
 */
function carve(spots: { at: Vector3; out: Vector3 }[], wide: number, thick: number, blunt: number, tints: Tints, light: number, root = 0.62, round = false): BufferGeometry {
  const across = steps(6, 3);
  const [along, side, up, spot] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const points: number[] = [];
  const colors: number[] = [];
  const faces: number[] = [];
  const last = spots.length - 1;
  // The dome and the rim do not share points, so the edge between them stays sharp.
  const fine = close();
  const [dome, rim] = [across + 1, fine ? 6 : 2];
  const around = dome + rim;
  const push = (rib: { at: Vector3 }, x: number, y: number, tint: Color) => {
    spot.copy(rib.at).addScaledVector(side, x).addScaledVector(up, y);
    points.push(spot.x, spot.y, spot.z);
    colors.push(tint.r, tint.g, tint.b);
  };
  spots.forEach((rib, i) => {
    const t = i / last;
    along.copy(spots[min(last, i + 1)].at).sub(spots[max(0, i - 1)].at).normalize();
    side.crossVectors(along, rib.out).normalize();
    up.crossVectors(side, along).normalize();
    const end = max(0, (t - 0.42) / 0.58);
    const leaf = (root + (1 - root) * ease(0, 0.42, t)) * ((1 - blunt) * (1 - end ** 1.7) + blunt * (1 - 0.35 * end ** 3)) + 0.012;
    const high = thick * (0.5 + 0.5 * ease(0, 0.35, t)) * (1 - end ** 2.6 * (0.9 - blunt * 0.25));
    // Round at both ends, like a sausage.
    const taper = round ? Math.sqrt(min(1, max(0.02, 1 - max(0, 1 - t / 0.16) ** 2)) * min(1, max(0.004, 1 - max(0, (t - 0.76) / 0.24) ** 2))) : 1;
    const [w, h] = [wide * leaf * taper, high * taper];
    const tint = tints.main.clone().lerp(tints.deep, 0.62 * (1 - ease(0.0, 0.4, t))).lerp(tints.tip, 0.8 * ease(0.4, 1, t)).multiplyScalar(1 + light);
    for (let n = 0; n <= across; n++) {
      const s = (n / across) * 2 - 1;
      // The top of the dome is a little to one side.
      const lean = s + 0.16 * (1 - s * s);
      const round = max(0, 1 - abs(lean) ** 2.3) ** 0.72;
      push(rib, s * w, round * h, tint.clone().lerp(tints.edge, 0.55 * ease(0.82, 1, abs(s)) * ease(0.1, 0.4, t)));
    }
    // The dark rim.
    if (fine) push(rib, w, 0, tints.deep);
    push(rib, w + 0.007, -0.1 * h, tints.deep);
    if (fine) push(rib, w * 0.7, -0.4 * h - 0.004, tints.deep);
    if (fine) push(rib, -w * 0.7, -0.4 * h - 0.004, tints.deep);
    push(rib, -w - 0.007, -0.1 * h, tints.deep);
    if (fine) push(rib, -w, 0, tints.deep);
    if (i === last) return;
    for (let n = 0; n < around - 1; n++) {
      if (n === dome - 1) continue;
      const [a, b] = [i * around + n, i * around + n + 1];
      faces.push(a, b, a + around, b, b + around, a + around);
    }
  });
  const end = last * around;
  for (let n = 1; n < around - 1; n++) faces.push(0, n + 1, n, end, end + n, end + n + 1);
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  shape.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}

/** The smooth mass that gives the hair its size. */
function massOf(cut: Cut, skull: Skull, tints: Tints, under: number | null, tone: number, put: Put): (d: Vector3) => number {
  const [top, side, back] = cut.mass;
  // Under curls it ends earlier, so they hide its edge.
  const less = cut.curls ? 0.08 : 0;
  const edge = cut.ends.map((y) => y + less) as Edge;
  const d = new Vector3();
  const off = (q: Vector3): number => {
    const around = abs(atan2(q.x, q.z)) / PI;
    const low = around < 0.5 ? side : side + (back - side) * ease(0.5, 0.85, around);
    return low + (top - low) * ease(0.35, 0.95, q.y);
  };
  const shape = bend(shell(1, (x, y, z) => min(y - edgeAt(edge, x, z), (under ?? 9) - 0.02 - y), 40), (q) => {
    d.copy(q).normalize();
    // It gets thin at the edge, so there is no step on the skin.
    q.copy(skull.bare(d, 0.03 + off(d) * 0.86 * (0.25 + 0.75 * ease(0, 0.3, d.y - edgeAt(edge, d.x, d.z)))));
  });
  const main = tints.main.clone().lerp(tints.deep, tone);
  put(paint(shape, (q) => main.clone().lerp(tints.deep, 0.75 * (1 - ease(0, 0.4, q.y / R - edgeAt(edge, q.x, q.z))))), null, { shine: GLOSS * 0.7 });
  return off;
}

function locks(cut: Cut, skull: Skull, tints: Tints, under: number | null, put: Put): void {
  for (const lock of cut.locks ?? []) {
    for (const side of lock.both ? [1, -1] : [1]) {
      const ways = lock.way.map(([around, up, off]) => ({ d: towards(around * side, up), off }));
      const at = (t: number): { at: Vector3; out: Vector3 } => {
        const d = new Vector3(...(['x', 'y', 'z'] as const).map((k) => through(ways.map((w) => w.d[k]), t, bent)));
        d.normalize();
        const spot = skull.bare(d, through(ways.map((w) => w.off), t, bent));
        spot.y -= (cut.tail ?? 0) * R * ease(0.1, -0.6, d.z) * t * t * 2;
        return { at: spot, out: d };
      };
      // A hat covers the beginning.
      let from = 0;
      if (under !== null) while (from < 0.95 && at(from).at.y > under * R - 0.02) from += 0.05;
      if (from > 0.88) continue;
      const count = steps(4 + lock.way.length * 3, 6);
      const spots = Array.from({ length: count + 1 }, (_, i) => at(from + (1 - from) * (i / count)));
      const wide = lock.wide * R;
      put(carve(spots, wide, wide * (lock.thick ?? 0.5), lock.blunt ?? 0, tints, lock.light ?? 0, from ? 0.95 : undefined), null, { shine: GLOSS });
    }
  }
}

/** Fat little hooks that wind inwards and stand off the head, big and small. */
function curls(cut: Cut, size: number, skull: Skull, tints: Tints, under: number | null, off: (d: Vector3) => number, put: Put): void {
  const roll = dice(5);
  const [side, down, d] = [new Vector3(), new Vector3(), new Vector3()];
  const all = Math.round((74 * (1 + cut.mass[0]) ** 2) / (size * size));
  const count = steps(11, 6);
  for (let i = 0; i < all; i++) {
    const y = 1 - (i + 0.5) * (2 / all);
    const a = i * 2.39996 + 0.4;
    const flat = Math.sqrt(1 - y * y);
    const spot = new Vector3(sin(a) * flat, y, cos(a) * flat).add(new Vector3(roll() - 0.5, roll() - 0.5, roll() - 0.5).multiplyScalar(0.16)).normalize();
    const [turn, start, luck, light, high] = [roll() < 0.5 ? -1 : 1, roll(), roll(), roll() - 0.5, roll()];
    if (spot.y < edgeAt(cut.ends, spot.x, spot.z) - 0.02 || (under !== null && spot.y > under - 0.1)) continue;
    down.set(0, -1, 0).addScaledVector(spot, spot.y);
    if (down.lengthSq() < 0.05) down.set(0, 0, 1).addScaledVector(spot, -spot.z);
    down.normalize();
    side.crossVectors(spot, down).normalize();
    const big = size * (1 + luck * 0.45);
    const tail = (cut.tail ?? 0) * ease(0.1, -0.5, spot.z) * ease(0.35, -0.4, spot.y);
    // It starts above, swings out to one side and hooks back in below.
    const begin = -PI * (0.5 + 0.35 * (start - 0.5)) - turn * 0.5;
    const spots = Array.from({ length: count + 1 }, (_, n) => {
      const t = n / count;
      const angle = begin + turn * t * PI * 2 * 0.8;
      const far = big * 0.15 * (1.05 - 0.75 * t);
      d.copy(spot).addScaledVector(side, cos(angle) * far).addScaledVector(down, sin(angle) * far + big * 0.05 * t).normalize();
      const at = skull.bare(d, off(spot) * (0.8 + high * 0.25) + big * (0.02 + 0.15 * sin(PI * min(1, t * 1.15)) + 0.03 * t));
      at.y -= tail * R * 1.6;
      return { at, out: spot.clone().addScaledVector(down, 0.15).normalize() };
    });
    put(carve(spots, big * R * 0.138, big * R * 0.14, 0.75, tints, light * 0.2, 0.9, true), null, { shine: GLOSS });
  }
}

/** `under` is the height of a hat's rim, or null without a hat. */
export function buildHair(style: HairStyle, skull: Skull, color: ColorRepresentation, tips: ColorRepresentation | undefined, under: number | null, put: Put): void {
  const cut = CUTS[style];
  if (cut) {
    const main = new Color(color);
    const tip = main.clone().lerp(new Color(tips ?? lighter(color, 0.2)), 0.9);
    const tints: Tints = { deep: darker(mix(color, '#2a0f38', 0.2), 0.45), main, tip, edge: lighter(mix(color, tip, 0.6), 0.22) };
    if (cut.skin) cap(skull, cut.skin, 0.022, mix(color, '#b98a6a', 0.24), put);
    const off = massOf(cut, skull, tints, under, cut.curls ? 0.42 : 0.15, put);
    if (cut.curls) curls(cut, cut.curls, skull, tints, under, off, put);
    else locks(cut, skull, tints, under, put);
    return;
  }

  const covered = under !== null;
  const shade = darker(color, 0.12);
  const glow = mix(color, '#ffffff', 0.05);
  const base = (thick: number, front = 0.42, ear = 0, neck = -0.4) => cap(skull, [front, front - 0.14, ear, neck], thick, color, put);
  /** Round tufts, skipped where a hat would be. */
  const tuft = (x: number, y: number, z: number, size: number, tint: ColorRepresentation = color) => {
    if (!covered || y < 0.18) put(ball(size), tint, { at: [x * R, y * R, z * R], shine: 0.22, shade: 0.3 });
  };
  /** A lock of hair along some points around the head (1 is the skull). */
  const lock = (path: Triple[], thick: number, tint: ColorRepresentation = color, flat = 0.6, bone?: number, tip = 0.12) =>
    put(
      sweep(path.map(([x, y, z]): Triple => [x * R, y * R, z * R]), path.map((_, i) => thick * [0.75, 1, 0.9, 0.62][min(3, i)] * (i === path.length - 1 ? tip / 0.62 : 1)), flat),
      tint,
      { shine: GLOSS, shade: 0.2 },
      bone,
    );

  switch (style) {
    case 'buzz':
    {
      // Hardly any hair: the skin shines through, most of all at the edge.
      const edge: Edge = [0.5, 0.42, 0.02, -0.42];
      const direction = new Vector3();
      const [thin, full] = [mix(color, '#d9a283', 0.62), new Color(color)];
      const shape = bend(shell(1, (x, y, z) => y - edgeAt(edge, x, z), 34), (p) => p.copy(skull.bare(direction.copy(p).normalize(), close() ? 0.012 : 0.04)));
      put(paint(shape, (p) => {
        direction.copy(p).normalize();
        return thin.clone().lerp(full, ease(0.02, 0.34, direction.y - edgeAt(edge, direction.x, direction.z)));
      }), null, { shine: 0.12, line: 0 });
      return;
    }

    case 'spiky':
      base(0.05);
      if (covered) return;
      for (const [row, z] of [0.52, 0.12, -0.32, -0.7].entries()) {
        const count = row === 3 ? 3 : 4 + (row % 2);
        for (let i = 0; i < count; i++) {
          const x = (i / (count - 1) - 0.5) * (row === 3 ? 0.9 : 1.35);
          const y = 0.94 - abs(x) * 0.36 - (row === 3 ? 0.26 : row === 0 ? 0.1 : 0);
          const up = row === 0 ? 0.5 : 0.52;
          lock([[x * 0.92, y - 0.16, z], [x * 1.12, y + up * 0.55, z + 0.1], [x * 1.42, y + up, z + 0.02 - row * 0.12]], 0.086, (i + row) % 2 ? shade : color, 0.85, undefined, 0.05);
        }
      }
      return;

    case 'afro':
      if (covered) {
        for (const side of [-1, 1]) {
          tuft(side * 1.05, 0.05, -0.1, 0.17);
          tuft(side * 0.75, -0.05, -0.75, 0.17, shade);
        }
        tuft(0, -0.05, -1.05, 0.18);
        return;
      }
      // A big round cloud, with a gap for the face.
      put(shell(R * 1.34, (_x, y, z) => y + 0.55 - 0.9 * ease(0.2, 0.55, z)), color, { at: [0, 0.06, -0.06], shine: 0.1 });
      for (const [y, count, reach] of [[1.42, 1, 0], [1.2, 6, 0.74], [0.68, 10, 1.18], [0.08, 11, 1.3], [-0.46, 9, 1.1]]) {
        for (let i = 0; i < count; i++) {
          const angle = ((i + 0.5) / count) * PI * 2;
          const z = cos(angle) * reach;
          if (y < 0.5 && z > 0.3) continue;
          tuft(sin(angle) * reach, y + (z > 0.5 ? 0.17 : 0), z - 0.18, 0.14, i % 2 ? shade : color);
        }
      }
      return;

    case 'long':
      base(0.07, 0.45, -0.2, -0.7);
      for (const [i, x] of [-0.62, -0.22, 0.22, 0.62].entries()) {
        lock([[x, 0.2, -0.3 - abs(0.62 - abs(x)) * 0.4], [x * 1.2, -0.6, -0.42 + abs(x) * 0.15], [x * 1.12, -1.3, -0.3 + abs(x) * 0.1], [x * 0.9, -1.85, -0.3]], 0.115, i % 2 ? shade : color, 0.7, Bone.Tail);
      }
      for (const side of [-1, 1]) {
        lock([[side * 0.7, 0.62, 0.52], [side * 1.06, 0.1, 0.34], [side * 1.08, -0.6, 0.28], [side * 0.92, -1.25, 0.34]], 0.075, side > 0 ? glow : color, 0.7);
        if (!covered) lock([[side * 0.04, 1.06, 0.1], [side * 0.36, 0.98, 0.62], [side * 0.82, 0.42, 0.66]], 0.095, side > 0 ? color : shade, 0.6);
      }
      return;

    case 'ponytail':
      base(0.05, 0.48);
      put(ring(0.05, 0.026), '#ff5a6e', { at: [0, R * 0.34, -R * 1.12], turn: [14, 0, 0], shine: 0.3 });
      lock([[0, 0.34, -1.05], [0.04, 0.42, -1.5], [0.02, -0.25, -1.86], [-0.06, -1.05, -1.6]], 0.13, color, 0.85, Bone.Tail);
      lock([[0, 0.36, -1.1], [0.16, 0.3, -1.52], [0.2, -0.3, -1.72], [0.12, -0.85, -1.62]], 0.075, shade, 0.85, Bone.Tail);
      if (!covered) {
        lock([[-0.4, 0.86, 0.42], [0.05, 1.04, 0.48], [0.56, 0.72, 0.62]], 0.08, glow, 0.6);
        lock([[0.62, 0.62, 0.58], [0.86, 0.3, 0.56], [0.9, -0.12, 0.5]], 0.042, color, 0.7);
      }
      return;

    case 'bun': {
      base(0.05, 0.48);
      const at: Triple = covered ? [0, -R * 0.1, -R * 1.12] : [0, R * 1.14, -R * 0.42];
      put(ball(0.128), color, { at, size: [1.06, 0.92, 1.06], shine: GLOSS });
      put(ring(0.086, 0.045), shade, { at: [at[0], at[1] - 0.035, at[2]], turn: [covered ? 0 : 68, 0, 0], shine: GLOSS });
      if (!covered) for (const side of [-1, 1]) lock([[side * 0.1, 1.0, 0.2], [side * 0.5, 0.88, 0.58], [side * 0.86, 0.3, 0.52]], 0.07, side > 0 ? glow : shade, 0.6);
      return;
    }

    case 'mohawk':
      base(0.025, 0.5);
      if (covered) return;
      for (let i = 0; i < 9; i++) {
        const a = ((i / 8) * 165 - 58) * (PI / 180);
        const tall = 1.62 + sin((i / 8) * PI) * 0.18;
        const spot = (reach: number, shift: number): Triple => [0, cos(a - shift) * reach, -sin(a - shift) * reach];
        lock([spot(0.9, 0), spot(1.3, 0.02), spot(tall, 0.16)], 0.1, i % 2 ? shade : color, 0.62, undefined, 0.06);
      }
      return;

    case 'bald on top':
      cap(skull, [9, 9, -0.2, -0.45], 0.06, color, put, 0.34);
      for (const side of [-1, 1]) lock([[side * 1.02, 0.34, -0.1], [side * 1.12, 0.16, 0], [side * 1.06, -0.14, 0.16]], 0.06, shade, 0.7);
      return;
  }
}
