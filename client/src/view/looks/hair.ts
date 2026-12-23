// Hair. A haircut is a list of numbers: from where the hair grows, where it ends, how long,
// curly and wild it is. `grow` turns that into a few dozen locks that lie on the head.

import { Color, type ColorRepresentation, Vector3 } from 'three';
import type { HairStyle } from '../../../../shared/brawlers/types.ts';
import { ball, bend, darker, ease, lighter, mix, type Placement, type Rib, ribbon, ring, shell, steps, sweep, type Triple } from '../sculpt.ts';
import { Bone, type Body, HEAD } from './parts.ts';
import type { Skull } from './skull.ts';

const R = HEAD;
const GLOSS = 0.34;
const { abs, atan2, cos, min, PI, sin } = Math;

type Put = (shape: Parameters<Body['model']['add']>[1], color: ColorRepresentation | null, place?: Placement, bone?: number) => void;

interface Cut {
  /** The spot that the hair falls away from. To the side it makes a parting. */
  from: Triple;
  /** Height where the hair ends: over the forehead, at the temples, over the ears, in the neck. */
  ends: [front: number, temple: number, ear: number, neck: number];
  /** Where the hair on the skin ends, when that is lower. For short sides. */
  skin?: [front: number, temple: number, ear: number, neck: number];
  /** Rows of locks from below to the top: where they start and end (0 to 1), and how many. */
  rows: [start: number, end: number, count: number][];
  /** Width of a lock. */
  wide: number;
  /** How far the hair stands off the head. */
  high: number;
  /** 0 is straight. */
  curl?: number;
  turns?: number;
  /** How different the locks are from each other. */
  wild: number;
  /** How far the ends stand up. */
  flick?: number;
  /** Extra length hanging down in the neck. */
  tail?: number;
  /** How blunt the ends are: 0 is pointed, 1 is cut straight. */
  blunt?: number;
  /** How much of the forehead the front height is for. A small number opens the hair like a curtain. */
  open?: number;
}

const CUTS: Partial<Record<HairStyle, Cut>> = {
  short: { from: [-0.25, 0.94, -0.2], ends: [0.45, 0.32, 0.16, -0.14], rows: [[0.42, 1, 17], [0.16, 0.86, 13], [0, 0.6, 9]], wide: 0.2, high: 0.12, wild: 0.6, flick: 0.1 },
  messy: { from: [0.12, 0.93, -0.36], ends: [0.3, 0.16, 0.04, -0.34], rows: [[0.42, 1, 20], [0.2, 0.92, 16], [0, 0.72, 11]], wide: 0.19, high: 0.23, wild: 1.1, flick: 0.13 },
  fringe: { from: [0.2, 0.9, -0.4], ends: [0.31, 0.2, 0.06, -0.3], rows: [[0.42, 1, 18], [0.2, 0.96, 15], [0, 0.8, 10]], wide: 0.22, high: 0.27, wild: 0.7, flick: 0.04 },
  bowl: { from: [0, 0.94, -0.34], ends: [0.33, 0.2, 0.0, -0.36], rows: [[0.36, 1, 22], [0.14, 0.97, 18], [0, 0.8, 11]], wide: 0.2, high: 0.17, wild: 0.24, flick: 0, blunt: 0.75 },
  crop: { from: [0, 0.95, -0.3], ends: [0.47, 0.42, 0.36, 0.1], skin: [0.52, 0.32, -0.02, -0.4], rows: [[0.4, 1, 20], [0.16, 0.95, 15], [0, 0.7, 9]], wide: 0.17, high: 0.09, wild: 0.3, flick: 0, blunt: 0.7 },
  shaggy: { from: [0.3, 0.92, -0.26], ends: [0.36, 0.08, -0.18, -0.62], rows: [[0.42, 1, 20], [0.2, 0.9, 15], [0, 0.68, 10]], wide: 0.17, high: 0.19, wild: 1, flick: 0.12, tail: 0.1 },
  curtain: { from: [-0.1, 0.92, 0.36], ends: [0.7, 0.06, -0.04, -0.34], rows: [[0.3, 1, 22], [0.1, 1, 19], [0, 0.7, 12]], wide: 0.15, high: 0.16, wild: 0.75, flick: 0.05, open: 0.03 },
  wavy: { from: [0.3, 0.88, -0.32], ends: [0.36, 0.28, 0.2, -0.06], skin: [0.5, 0.28, -0.02, -0.4], rows: [[0.5, 1, 17], [0.26, 0.86, 15], [0.04, 0.62, 11]], wide: 0.19, high: 0.34, curl: 0.1, turns: 0.85, wild: 1, flick: 0.14 },
  curly: { from: [0.1, 0.95, -0.24], ends: [0.42, 0.24, 0.02, -0.3], rows: [[0.64, 1.04, 19], [0.36, 0.8, 16], [0.12, 0.54, 11], [0, 0.34, 6]], wide: 0.16, high: 0.27, curl: 0.125, turns: 1.05, wild: 0.9, flick: 0.16 },
  'curly top': { from: [0.1, 0.95, -0.2], ends: [0.46, 0.38, 0.34, 0.12], skin: [0.52, 0.34, -0.04, -0.44], rows: [[0.6, 1.04, 18], [0.3, 0.8, 15], [0.02, 0.5, 9]], wide: 0.165, high: 0.27, curl: 0.125, turns: 1.05, wild: 0.9, flick: 0.16 },
  mop: { from: [0.06, 0.97, -0.2], ends: [0.38, 0.06, -0.3, -0.66], rows: [[0.72, 1.06, 24], [0.48, 0.86, 21], [0.22, 0.62, 15], [0, 0.38, 8]], wide: 0.19, high: 0.44, curl: 0.16, turns: 1.1, wild: 1, flick: 0.2 },
  mullet: { from: [0.1, 0.95, -0.2], ends: [0.5, 0.26, -0.1, -0.58], rows: [[0.68, 1.04, 21], [0.4, 0.8, 17], [0.14, 0.54, 12], [0, 0.34, 6]], wide: 0.16, high: 0.29, curl: 0.135, turns: 1.1, wild: 1, flick: 0.18, tail: 0.15 },
};

/** How far some hair sticks out, so headphones and headbands go around it. */
export const bulkOf = (style: HairStyle): number => ({ afro: 1.72, buzz: 1.03, long: 1.12 } as Partial<Record<HairStyle, number>>)[style] ?? 1.06 + (CUTS[style]?.high ?? 0.05) * 0.62;

/** Always the same surprises, so a brawler looks the same on every phone. */
function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** The height of an edge around the head: over the forehead, the temples, the ears and the neck. */
function edgeAt([front, temple, ear, neck]: [number, number, number, number], x: number, z: number, open = 0.2): number {
  const around = abs(atan2(x, z)) / PI;
  if (around < open) return front;
  if (around < 0.36) return front + (temple - front) * ease(open, 0.36, around);
  if (around < 0.52) return temple + (ear - temple) * ease(0.36, 0.52, around);
  return ear + (neck - ear) * ease(0.52, 0.86, around);
}

/** The hair lying flat on the skin, under the locks. */
function cap(skull: Skull, edge: [number, number, number, number], thick: number, color: ColorRepresentation, put: Put, below = 9): void {
  const direction = new Vector3();
  const shape = shell(1, (x, y, z) => min(y - edgeAt(edge, x, z), below - y), 34);
  put(bend(shape, (p) => p.copy(skull.bare(direction.copy(p).normalize(), thick))), color, { shine: 0.2, shade: 0.24, line: 0.6 });
}

/** `under` is the height of a hat's rim: only hair below it is made. */
function grow(cut: Cut, skull: Skull, color: ColorRepresentation, tips: ColorRepresentation, under: number | null, put: Put): void {
  const roll = dice(7);
  const [root, tip] = [darker(color, 0.12), new Color(tips)];
  const from = new Vector3(...cut.from).normalize();
  const right = new Vector3(0, 1, 0).cross(from).lengthSq() > 0.02 ? new Vector3().crossVectors(new Vector3(0, 0, 1), from).normalize().negate() : new Vector3(1, 0, 0);
  const forward = new Vector3().crossVectors(right, from).normalize();
  if (forward.z < 0) {
    forward.negate();
    right.negate();
  }
  /** Walks away from the starting spot: `a` is the way to go, `d` how far. */
  const walk = (a: number, d: number, to = new Vector3()) => to.copy(from).multiplyScalar(cos(d)).addScaledVector(forward, sin(d) * cos(a)).addScaledVector(right, sin(d) * sin(a));
  const d = new Vector3();
  const curl = cut.curl ?? 0;
  const turns = cut.turns ?? 1;
  const rows = cut.rows;

  for (const [row, [start, end, wanted]] of rows.entries()) {
    const count = steps(wanted, 5);
    for (let i = 0; i < count; i++) {
      const wild = cut.wild;
      const a = ((i + row * 0.37 + (roll() - 0.5) * wild * 0.7) / count) * PI * 2;
      const [luck, more, phase] = [roll() - 0.5, roll(), roll() * PI * 2];
      // How far the hair goes in this direction.
      let reach = 0.2;
      while (reach < 2.7) {
        walk(a, reach, d);
        if (d.y < edgeAt(cut.ends, d.x, d.z, cut.open)) break;
        reach += 0.04;
      }
      let length = reach * (end - start) * (1 + luck * 0.3 * wild);
      let first = reach * start * (1 + (more - 0.5) * 0.16 * wild);
      if (under !== null) {
        // Nothing grows through a hat.
        const last = first + length;
        while (first < last && walk(a, first, d).y > under - 0.05) first += 0.04;
        length = last - first;
        if (length < 0.22) continue;
      }
      const swirl = (roll() - 0.5) * 0.34 * wild;
      walk(a, first + length * 0.6, d);
      const back = ease(0.1, -0.6, d.z);
      const tail = (cut.tail ?? 0) * back * (row === 0 ? 1 : 0.5);
      const lay = 0.05 + (row / rows.length) * cut.high * 0.5;
      const tint = mix(color, luck > 0 ? '#ffffff' : '#120a18', abs(luck) * 0.09);
      const count2 = steps(curl ? 11 : 8, curl ? 7 : 5);
      const wide = (cut.wide * R * (0.86 + more * 0.3) * wanted) / count ** 0.92 / wanted ** 0.08;
      const ribs: Rib[] = [];
      const [side, before] = [new Vector3(), new Vector3()];
      for (let n = 0; n <= count2; n++) {
        const t = n / count2;
        const way = a + swirl * t;
        const far = first + length * t;
        walk(way, far, d);
        walk(way, far - 0.05, before);
        const out = d.clone();
        side.copy(d).sub(before).cross(out).normalize();
        const puff = sin(PI * min(1, t * 0.82 + 0.16)) * cut.high * (0.8 + more * 0.4) + (cut.flick ?? 0) * t ** 3 * (0.4 + more);
        const at = skull.bare(d, lay + puff);
        const grown = ease(0, 0.35, t);
        if (curl) {
          const angle = phase + turns * t * PI * 2;
          at.addScaledVector(side, cos(angle) * curl * R * grown).addScaledVector(out, sin(angle) * curl * R * grown * 0.9);
        }
        if (tail) at.add(new Vector3(0, -1, -0.1).multiplyScalar(tail * R * t * t * 2));
        // Rounded at the root, full in the middle and thin at the end.
        const blunt = cut.blunt ?? 0;
        const body = min(1, 0.45 + t * 2.4) * (1 - (1 - blunt * 0.62) * ease(curl ? 0.4 : 0.42, 1, t) * 0.93);
        ribs.push({ at, out, wide: wide * body, thick: wide * body * (curl ? 0.82 : 0.46), color: root.clone().lerp(tint, ease(0, 0.4, t)).lerp(tip, ease(0.3, 0.95, t) * 0.85) });
      }
      put(ribbon(ribs, curl ? 6 : 7), null, { shine: GLOSS });
    }
  }
}

/** `under` is the height of a hat's rim, or null without a hat. */
export function buildHair(style: HairStyle, skull: Skull, color: ColorRepresentation, tips: ColorRepresentation | undefined, under: number | null, put: Put): void {
  const cut = CUTS[style];
  if (cut) {
    if (cut.skin) cap(skull, cut.skin, 0.022, mix(color, '#b98a6a', 0.24), put);
    const [front, temple, ear, neck] = cut.ends;
    cap(skull, [Math.min(0.72, front + 0.26), temple + 0.2, ear + 0.08, neck + 0.08], 0.05, darker(color, 0.22), put, under === null ? 9 : 0.8);
    grow(cut, skull, color, tips ?? lighter(color, 0.24), under, put);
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
      base(0.03, 0.47, 0.02, -0.44);
      return;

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

    case 'side':
      base(0.05, 0.46);
      if (covered) return;
      // One big wave over the forehead.
      lock([[-0.72, 0.72, 0.1], [-0.35, 1.18, 0.42], [0.3, 1.12, 0.66], [0.86, 0.6, 0.56]], 0.135, color, 0.62, undefined, 0.2);
      lock([[-0.66, 0.6, 0.36], [-0.3, 0.94, 0.72], [0.26, 0.86, 0.86], [0.74, 0.46, 0.72]], 0.09, glow, 0.6);
      lock([[-0.5, 0.92, -0.42], [0, 1.2, -0.1], [0.62, 0.98, 0.1]], 0.12, shade, 0.6, undefined, 0.3);
      lock([[-0.3, 0.86, -0.75], [0.1, 1.1, -0.45], [0.6, 0.9, -0.3]], 0.11, color, 0.6, undefined, 0.3);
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
