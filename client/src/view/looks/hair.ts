// Hair. A haircut is a list of numbers: from where the hair grows, where it ends, how long,
// curly and wild it is. `grow` turns that into a few dozen locks that lie on the head.

import { type BufferGeometry, Color, type ColorRepresentation, Vector3 } from 'three';
import type { HairStyle } from '../../../../shared/brawlers/types.ts';
import { ball, bend, darker, ease, flip, lighter, mix, paint, type Placement, type Rib, ribbon, ring, sheet, shell, steps, sweep, type Triple } from '../sculpt.ts';
import { Bone, type Body, HEAD } from './parts.ts';
import type { Skull } from './skull.ts';

const R = HEAD;
const GLOSS = 0.34;
const { abs, atan2, cos, max, min, PI, sin } = Math;

type Put = (shape: Parameters<Body['model']['add']>[1], color: ColorRepresentation | null, place?: Placement, bone?: number) => void;

interface Cut {
  /** The spot that the hair falls away from. To the side it makes a parting. */
  from: Triple;
  /** Height where the hair ends: over the forehead, at the temples, over the ears, in the neck. */
  ends: [front: number, temple: number, ear: number, neck: number];
  /** Where the hair on the skin ends, when that is lower. For short sides. */
  skin?: [front: number, temple: number, ear: number, neck: number];
  /** How far the hair stands off the head. */
  high: number;
  /** How different the locks are from each other. */
  wild: number;
  /** How far the ends stand up. */
  flick?: number;
  /** Extra length hanging down in the neck. */
  tail?: number;
  /** How blunt the ends are: 0 is pointed, 1 is cut straight. */
  blunt?: number;
  /** How many big blades go around. */
  strands: number;
  /** How much the strands wind like a snake. */
  wave?: number;
  /** All blades lean to the same side, so there is no gap over the forehead. */
  swept?: boolean;
  /** Real curls instead of strands, and how big they are. */
  curls?: number;
  /** How much of the forehead the front height is for. A small number opens the hair like a curtain. */
  open?: number;
}

const CUTS: Partial<Record<HairStyle, Cut>> = {
  short: { from: [-0.25, 0.94, -0.2], ends: [0.45, 0.32, 0.16, -0.14], high: 0.12, wild: 0.6, flick: 0.1, strands: 9 },
  messy: { from: [0.12, 0.93, -0.36], ends: [0.3, 0.16, 0.04, -0.34], high: 0.23, wild: 1.1, flick: 0.13, strands: 9 },
  fringe: { from: [0.2, 0.9, -0.4], ends: [0.31, 0.2, 0.06, -0.3], high: 0.27, wild: 0.7, flick: 0.04, strands: 10, swept: true },
  bowl: { from: [0, 0.94, -0.34], ends: [0.36, 0.22, 0.0, -0.36], high: 0.22, wild: 0.5, flick: 0, blunt: 0.55, strands: 19, swept: true },
  crop: { from: [0, 0.95, -0.3], ends: [0.47, 0.42, 0.36, 0.1], skin: [0.52, 0.32, -0.02, -0.4], high: 0.12, wild: 0.3, flick: 0, blunt: 0.7, strands: 17, swept: true },
  shaggy: { from: [0.3, 0.92, -0.26], ends: [0.36, 0.08, -0.18, -0.62], high: 0.19, wild: 1, flick: 0.12, tail: 0.1, strands: 9 },
  curtain: { from: [-0.1, 0.92, 0.36], ends: [0.7, 0.06, -0.04, -0.34], high: 0.16, wild: 0.75, flick: 0.05, open: 0.03, strands: 9 },
  wavy: { from: [0.3, 0.88, -0.32], ends: [0.36, 0.28, 0.2, -0.06], skin: [0.5, 0.28, -0.02, -0.4], high: 0.34, wild: 1, flick: 0.14, strands: 9, wave: 0.5 },
  curly: { from: [0.1, 0.95, -0.24], ends: [0.42, 0.24, 0.02, -0.3], high: 0.27, wild: 0.9, flick: 0.16, strands: 10, curls: 1.0 },
  'curly top': { from: [0.1, 0.95, -0.2], ends: [0.46, 0.38, 0.34, 0.12], skin: [0.52, 0.34, -0.04, -0.44], high: 0.27, wild: 0.9, flick: 0.16, strands: 10, curls: 1.0 },
  mop: { from: [0.06, 0.97, -0.2], ends: [0.38, 0.06, -0.3, -0.66], high: 0.44, wild: 1, flick: 0.2, strands: 12, curls: 1.3 },
  mullet: { from: [0.1, 0.95, -0.2], ends: [0.5, 0.26, -0.1, -0.58], high: 0.29, wild: 1, flick: 0.18, tail: 0.15, strands: 11, curls: 1.0 },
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

/**
 * Hair is one carved piece: a few big blades that start at the crown. Every blade lies over the
 * next one with a crisp edge that catches the light, and ends in a point. Curls wind like a snake.
 */
function carve(cut: Cut, strands: number, skull: Skull, color: ColorRepresentation, tips: ColorRepresentation, under: number | null, put: Put): void {
  const roll = dice(11);
  const from = new Vector3(...cut.from).normalize();
  const forward = new Vector3(0, 0, 1).addScaledVector(from, -from.z).normalize();
  const right = new Vector3().crossVectors(from, forward).normalize();
  const walk = (a: number, d: number, to = new Vector3()) => to.copy(from).multiplyScalar(cos(d)).addScaledVector(forward, sin(d) * cos(a)).addScaledVector(right, sin(d) * sin(a));
  const d = new Vector3();
  const { blunt = 0, wave = 0, wild } = cut;
  const [root, main, tip] = [darker(color, 0.2), new Color(color), new Color(tips)];
  const [groove, shine] = [darker(mix(color, '#2a0f38', 0.2), 0.42), lighter(mix(tips, color, 0.25), 0.2)];
  // The long hair below, and a shorter layer that gives it height.
  const layers = under === null ? [[1, 0.4], [0.84, 0.85]] : [[1, 0.5]];

  for (const [layer, [long, high]] of layers.entries()) {
    const count = Math.max(5, strands - layer * 3);
    // Blades are not all as wide as each other.
    const widths = Array.from({ length: count }, () => 1 + (roll() - 0.5) * 0.8 * min(1, wild));
    const whole = widths.reduce((sum, w) => sum + w, 0);
    const own = widths.map(() => ({ long: roll() - 0.5, high: roll() - 0.5, turn: (roll() - 0.5) * 0.36 * wild, light: roll() - 0.5, phase: roll() * PI * 2, curl: 0.8 + roll() * 0.4 }));
    const across = steps(7, 4);
    const down = steps(wave ? 18 : 12, wave ? 9 : 6);
    const shift = (roll() - 0.5) * 0.5 + PI / count;
    interface Lane { way: number; first: number; last: number; body: number; edge: number; side: number; strand: (typeof own)[number] }
    const lanes: Lane[] = [];
    let begin = 0;
    for (const [i, width] of widths.entries()) {
      const middle = shift + ((begin + width / 2) / whole) * PI * 2;
      // Seen from the front, the blades open to both sides.
      const lean = cut.swept || sin(middle) >= 0 ? 1 : -1;
      for (let n = 0; n <= across; n++) {
        const u = n / across;
        const way = shift + ((begin + width * u) / whole) * PI * 2;
        /** From the edge that is hidden (0) to the edge that lies on top (1). */
        const k = lean > 0 ? u : 1 - u;
        let end = 0.2;
        while (end < 2.7) {
          walk(way, end, d);
          if (d.y < edgeAt(cut.ends, d.x, d.z, cut.open)) break;
          end += 0.025;
        }
        // The point is closer to the upper edge.
        const off = k < 0.68 ? (0.68 - k) / 0.68 : (k - 0.68) / 0.32;
        const point = (1 - blunt) * (0.3 * off ** 1.4) + blunt * 0.045 * off ** 4;
        const last = end * long * (1 + own[i].long * 0.24 * wild) * (1.05 - point);
        let first = 0;
        if (under !== null) while (first < last - 0.06 && walk(way, first, d).y > under - 0.03) first += 0.03;
        lanes.push({ way, first, last, body: 0.16 + 0.84 * sin(min(1, k / 0.8) * PI * 0.5) - 0.1 * ease(0.86, 1, k), edge: k, side: lean, strand: own[i] });
      }
      begin += width;
    }
    const columns = lanes.length;
    const shape = sheet(columns, down, (u, v) => {
      const lane = lanes[Math.round(u * columns) % columns];
      const { strand } = lane;
      // The last row goes back under the hair, so it has a thick edge.
      const fold = v > 0.999;
      const t = fold ? 0.96 : (v * down) / (down - 1);
      const winding = wave * ease(0.12, 0.5, t);
      const angle = strand.phase + t * PI * 2 * 1.55 * strand.curl;
      walk(lane.way + strand.turn * t * t + lane.side * 0.12 * t * t + sin(angle) * winding * 0.17, lane.first + (lane.last - lane.first) * t, d);
      const back = ease(0.1, -0.6, d.z);
      const arch = sin(PI * min(1, t * 0.68 + 0.26)) ** 0.6;
      // Curls bulge out and dive in again.
      const bulge = 1 + cos(angle) * winding * 0.34;
      const rise = cut.high * (0.5 + high * 0.9) * arch * (0.55 + 0.45 * lane.body) * (1 + strand.high * 0.45) * bulge;
      const flick = (cut.flick ?? 0) * t ** 3 * lane.body * (1 + strand.high) * 1.3;
      const at = skull.bare(d, fold ? 0.01 : 0.03 + layer * 0.03 + 0.075 * lane.body * ease(0.02, 0.3, t) + rise + flick);
      const tail = (cut.tail ?? 0) * back * t * t * (layer === 0 ? 2 : 0.8);
      return at.add(new Vector3(0, -1, -0.1).multiplyScalar(tail * R));
    }, true);
    outward(shape);
    paint(shape, (_, i) => {
      const { edge, strand } = lanes[i % columns];
      const row = Math.floor(i / columns);
      const t = min(1, row / (down - 1));
      const tint = root.clone().lerp(main, ease(0.0, 0.45, t)).lerp(tip, ease(0.5, 1.05, t) * 0.85);
      tint.multiplyScalar(1 + strand.light * 0.14);
      if (wave) tint.lerp(groove, max(0, -cos(strand.phase + t * PI * 2 * 1.55 * strand.curl)) * 0.24 * wave * ease(0.15, 0.4, t));
      // Dark where a blade comes out from under its neighbour, light along the upper edge.
      tint.lerp(groove, (1 - ease(0, 0.42, edge)) * 0.85);
      if (edge > 0.99 || (t >= 0.999 && edge > 0.2)) tint.lerp(shine, 0.6 * ease(0.1, 0.5, t));
      return row === down ? tint.lerp(groove, 0.8) : tint;
    });
    put(shape, null, { shine: GLOSS });
  }
}

/** Curls like snail shells: each one winds inwards and stands off the head. */
function curls(cut: Cut, size: number, skull: Skull, color: ColorRepresentation, tips: ColorRepresentation, under: number | null, put: Put): void {
  const roll = dice(5);
  const [deep, main, tip] = [darker(mix(color, '#2a0f38', 0.16), 0.34), new Color(color), new Color(tips)];
  const [side, down, d] = [new Vector3(), new Vector3(), new Vector3()];
  /** Hair is thickest on top and above the forehead. */
  const bulk = (y: number): number => cut.high * (0.35 + 0.75 * ease(-0.3, 0.75, y));
  // The dark mass under the curls.
  const [front, temple, ear, neck] = cut.ends;
  const edge: [number, number, number, number] = [front + 0.16, temple + 0.14, ear + 0.08, neck + 0.06];
  const mass = shell(1, (x, y, z) => min(y - edgeAt(edge, x, z), (under ?? 9) - 0.02 - y), 34);
  put(bend(mass, (q) => q.copy(skull.bare(d.copy(q).normalize(), 0.04 + bulk(d.y) * 0.62))), deep, { shine: 0.1, shade: 0.1 });

  const all = Math.round((98 * (1 + cut.high * 0.85) ** 2) / (size * size));
  const spots: Vector3[] = [];
  for (let i = 0; i < all; i++) {
    const y = 1 - (i + 0.5) * (2 / all);
    const a = i * 2.39996 + 0.4;
    const flat = Math.sqrt(1 - y * y);
    const spot = new Vector3(sin(a) * flat, y, cos(a) * flat).add(new Vector3(roll() - 0.5, roll() - 0.5, roll() - 0.5).multiplyScalar(0.13)).normalize();
    if (spot.y > edgeAt(cut.ends, spot.x, spot.z) + 0.09 && (under === null || spot.y < under - 0.1)) spots.push(spot);
  }
  for (const spot of spots) {
    down.set(0, -1, 0).addScaledVector(spot, spot.y);
    if (down.lengthSq() < 0.05) down.set(0, 0, 1).addScaledVector(spot, -spot.z);
    down.normalize();
    side.crossVectors(spot, down).normalize();
    const [turnsLeft, start, luck] = [roll() < 0.5 ? -1 : 1, roll() * PI * 2, roll()];
    const wide = size * (0.185 + luck * 0.05);
    const thick = size * R * (0.074 + luck * 0.014);
    const lift = 0.05 + bulk(spot.y) * (0.72 + roll() * 0.4);
    const tail = (cut.tail ?? 0) * ease(0.1, -0.5, spot.z) * ease(0.35, -0.4, spot.y);
    const light = (roll() - 0.5) * 0.12;
    const count = steps(15, 9);
    const ribs: Rib[] = [];
    for (let n = 0; n <= count; n++) {
      const t = n / count;
      const angle = start + turnsLeft * t * PI * 2 * 1.45;
      const far = wide * (1 - 0.8 * t ** 0.85);
      d.copy(spot).addScaledVector(side, cos(angle) * far).addScaledVector(down, sin(angle) * far).normalize();
      const at = skull.bare(d, lift - 0.05 + 0.13 * size * t);
      at.y -= tail * R * 1.6;
      const body = min(1, 0.35 + t * 3) * (1 - 0.5 * ease(0.55, 1, t));
      const tint = main.clone().lerp(deep, 0.5 * (1 - ease(0, 0.35, t))).lerp(tip, ease(0.25, 0.9, t) * 0.75).multiplyScalar(1 + light);
      ribs.push({ at, out: d.clone(), wide: thick * body, thick: thick * body * 0.95, color: tint });
    }
    put(ribbon(ribs, 7), null, { shine: GLOSS });
  }
}

/** Makes sure that the good side of a closed sheet is outside. */
function outward(shape: BufferGeometry): void {
  const [position, normal] = [shape.getAttribute('position'), shape.getAttribute('normal')];
  let sum = 0;
  for (let i = 0; i < position.count; i++) sum += position.getX(i) * normal.getX(i) + position.getY(i) * normal.getY(i) + position.getZ(i) * normal.getZ(i);
  if (sum >= 0) return;
  flip(shape);
  shape.computeVertexNormals();
}

/** `under` is the height of a hat's rim, or null without a hat. */
export function buildHair(style: HairStyle, skull: Skull, color: ColorRepresentation, tips: ColorRepresentation | undefined, under: number | null, put: Put): void {
  const cut = CUTS[style];
  if (cut) {
    if (cut.skin) cap(skull, cut.skin, 0.022, mix(color, '#b98a6a', 0.24), put);
    if (cut.curls) curls(cut, cut.curls, skull, color, tips ?? lighter(color, 0.24), under, put);
    else carve(cut, cut.strands, skull, color, tips ?? lighter(color, 0.2), under, put);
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
