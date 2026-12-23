// Faces, beards and glasses. Everything is placed around the middle of the head.

import { type ColorRepresentation, Vector3 } from 'three';
import type { FaceStyle, HatStyle, Look } from '../../../../shared/brawlers/types.ts';
import { ball, bend, block, cone, darker, ease, flip, lighter, mix, type Placement, type Rib, ribbon, ring, sheet, shell, steps, sweep, type Triple } from '../sculpt.ts';
import { buildHair, bulkOf } from './hair.ts';
import { buildHat } from './hats.ts';
import { Bone, type Body, HEAD } from './parts.ts';
import { EYE_Y, type Skull, skinOf, skullOf } from './skull.ts';

const R = HEAD;
const INK = '#241a2e';
/** Hats that leave no room for hair on top, and how low their rim is. */
const COVERS: Partial<Record<HatStyle, number>> = { cap: 0.24, 'backwards cap': 0.24, beanie: 0.2, bucket: 0.26, chef: 0.5, helmet: 0.3, cowboy: 0.5, captain: 0.44 };
/** The upper edge of an eye above its middle. */
const EYE_TOP = 0.082;

/** The middle of the head above the neck. */
export const HEAD_MIDDLE = R * 0.96;
/** Where the eyelids hang, seen from the neck. */
export const LIDS: Triple = [0, HEAD_MIDDLE + EYE_Y * R * 1.02 + EYE_TOP, 0];
/** Where the swinging part of the hair hangs, seen from the neck. */
export const tailSpot = (look: Look): Triple =>
  look.hair?.style === 'ponytail' ? [0, HEAD_MIDDLE + R * 0.32, -R * 1.12] : [0, HEAD_MIDDLE - R * 0.1, -R * 0.7];

/** Adds a shape to the head. Without a color it keeps its own. */
export type Put = (shape: Parameters<Body['model']['add']>[1], color: ColorRepresentation | null, place?: Placement, bone?: number) => void;

export function buildHead(body: Body): void {
  const { look, model } = body;
  const skull = skullOf(look);
  /** Places something around the middle of the head. */
  const put: Put = (shape, color, place = {}, bone = Bone.Head) => {
    const [x, y, z] = place.at ?? [0, 0, 0];
    const [tx, ty, tz] = bone === Bone.Tail ? tailSpot(look) : [0, 0, 0];
    model.add(bone, shape, color, { ...place, at: [x - tx, y + HEAD_MIDDLE - ty, z - tz] });
  };

  put(skinOf(look, skull), null, { shine: 0.26 });
  buildEars(look, skull, put);
  buildFace(body, skull, put);
  const under = look.hat ? COVERS[look.hat.style] : undefined;
  if (look.hair) buildHair(look.hair.style, skull, look.hair.color, look.hair.tips, under ?? null, put);
  buildBeard(body, skull, put);
  buildGlasses(body, skull, put);
  buildHalo(look, skull, put);
  if (look.hat) buildHat(look.hat, look.hair && under === undefined ? bulkOf(look.hair.style) : 1.03, put);
}

/** Things that move around the head by themselves. */
function buildHalo(look: Look, skull: Skull, put: Put): void {
  if (look.extras?.includes('steam')) {
    for (const side of [-1, 1]) {
      const at = skull.bare(new Vector3(side, -0.02, -0.06).normalize());
      for (const [x, y, z, size] of [[0.07, 0.005, 0, 0.03], [0.105, 0.015, 0.01, 0.043], [0.155, 0.032, -0.01, 0.06], [0.22, 0.06, 0.015, 0.078], [0.2, 0.12, -0.02, 0.058], [0.285, 0.115, -0.015, 0.066], [0.26, 0.17, 0.02, 0.052]]) {
        put(ball(size), '#ffffff', { at: [at.x + side * (x + 0.045), at.y + y, at.z + z], shine: 0, shade: 0.24, line: 0.6 }, Bone.Halo);
      }
    }
  }
  if (look.extras?.includes('stars')) {
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2;
      const [x, z] = [Math.sin(angle) * R * 1.75, Math.cos(angle) * R * 1.75];
      const y = R * 0.95 + (i % 2) * 0.05;
      for (let k = 0; k < 5; k++) {
        const turn = (k / 5) * Math.PI * 2;
        const [dx, dy] = [Math.sin(turn) * 0.036, Math.cos(turn) * 0.036];
        put(cone(0.029, 0.062, 4), '#ffd23f', { at: [x + Math.cos(angle) * dx, y + dy, z - Math.sin(angle) * dx], turn: [0, (angle * 180) / Math.PI, (-turn * 180) / Math.PI], size: [1, 1, 0.6], shine: 0.8 }, Bone.Halo);
      }
      put(ball(0.03), '#ffd23f', { at: [x, y, z], turn: [0, (angle * 180) / Math.PI, 0], size: [1, 1, 0.6], shine: 0.8, line: 0 }, Bone.Halo);
    }
  }
}

function buildEars(look: Look, skull: Skull, put: Put): void {
  const size = 1 + (look.head?.ears ?? 0) * 0.42;
  const skin = mix(look.skin, '#ff5a45', 0.08);
  for (const side of [-1, 1]) {
    const at = skull.bare(new Vector3(side * 0.99, -0.03, -0.06).normalize());
    // They stand off the head a little, and lean back.
    const place = (x: number, y: number, z: number): Triple => [at.x + side * x * size, at.y + y * size, at.z + z * size];
    const turn: Triple = [-8, side * -24, side * -7];
    put(bend(ball(0.078 * size, 18), (p) => p.set(p.x * 0.34, p.y * (p.y < 0 ? 1.02 : 0.95), p.z * (p.y < 0 ? 0.6 + p.y * 1.2 : 0.74))), skin, { at: place(0.014, 0, 0), turn, shine: 0.2, shade: 0.14 });
    put(ring(0.052 * size, 0.0155 * size, 250, 14), skin, { at: place(0.032, 0.012, 0.004), turn: [turn[0], 90 + side * -24, side * -7], size: [0.82, 1.08, 1], shine: 0.3, line: 0 });
    put(ball(0.036 * size), darker(mix(skin, '#c0392b', 0.25), 0.2), { at: place(0.031, -0.002, 0.004), turn, size: [0.3, 1.05, 0.74], shine: 0, line: 0, shade: 0 });
    if (look.extras?.includes('earrings')) put(ring(0.034, 0.01), '#ffd23f', { at: place(0.026, -0.095, 0), turn: [0, 90, 0], shine: 1 });
  }
}

interface Mood {
  /** How far the eyes are open at the top (1 is all the way) and pushed up from below. */
  top: number;
  low: number;
  /** Turns the edge of the eyelid: plus is angry, minus is tired. */
  slant: number;
  /** Eyebrows: higher, turned (plus is angry), and how much they bow. */
  brow: number;
  tilt: number;
  bow: number;
  mouth: 'laugh' | 'open' | 'teeth' | 'goofy' | 'smile' | 'smirk' | 'calm' | 'pout' | 'frown' | 'grit' | 'round';
}

const MOODS: Record<FaceStyle, Mood> = {
  happy: { top: 0.86, low: 0.18, slant: -0.04, brow: 0.05, tilt: -4, bow: 1.1, mouth: 'open' },
  laugh: { top: 0.62, low: 0.42, slant: -0.1, brow: 0.05, tilt: -5, bow: 1.2, mouth: 'laugh' },
  smile: { top: 0.72, low: 0.22, slant: -0.06, brow: 0.02, tilt: -3, bow: 1, mouth: 'smile' },
  grin: { top: 0.8, low: 0.24, slant: 0, brow: 0.05, tilt: 2, bow: 1.1, mouth: 'teeth' },
  goofy: { top: 1.15, low: 0, slant: 0, brow: 0.12, tilt: -9, bow: 1.4, mouth: 'goofy' },
  cool: { top: 0.5, low: 0.12, slant: 0.05, brow: 0, tilt: 5, bow: 0.8, mouth: 'smirk' },
  proud: { top: 0.42, low: 0.14, slant: -0.03, brow: 0.05, tilt: 2, bow: 1, mouth: 'calm' },
  pout: { top: 0.58, low: 0.1, slant: 0.1, brow: -0.035, tilt: 11, bow: 0.6, mouth: 'pout' },
  grumpy: { top: 0.74, low: 0.06, slant: 0.22, brow: -0.045, tilt: 17, bow: 0.35, mouth: 'frown' },
  angry: { top: 0.72, low: 0.16, slant: 0.42, brow: -0.06, tilt: 27, bow: 0.25, mouth: 'grit' },
  sleepy: { top: 0.26, low: 0.1, slant: -0.12, brow: 0.05, tilt: -9, bow: 0.9, mouth: 'calm' },
  surprised: { top: 1.2, low: 0, slant: 0, brow: 0.13, tilt: -7, bow: 1.4, mouth: 'round' },
};

function buildFace(body: Body, skull: Skull, put: Put): void {
  const { look, model } = body;
  const mood = MOODS[look.face ?? 'happy'];
  const { eyes: eyeSize = 0, brows = 0, browHigh = 0, odd = 0 } = look.head ?? {};
  const lid = mix(look.skin, '#b0503a', 0.12);
  const browColor = look.hair ? darker(look.hair.color, 0.28) : darker(look.skin, 0.62);

  for (const side of [-1, 1]) {
    const big = 0.0745 * (1 + eyeSize * 0.3) * (1 + side * odd * 0.24);
    const at = skull.face(side * skull.eyeX, EYE_Y);
    const turn: Triple = [-6, side * 17, 0];
    /** Everything of an eye turns around its middle, which lies inside the head. */
    const inner = new Vector3(at.x - side * 0.008, at.y, at.z - big * 0.32);
    const eye = (size: number, tint: ColorRepresentation, dx: number, dy: number, out: number, stretch: Triple, shine: number) =>
      put(ball(size, 18), tint, { at: [inner.x + dx, inner.y + dy, inner.z + out], turn, size: stretch, shine, shade: 0, line: 0 });
    eye(big, '#ffffff', 0, 0, 0, [1.12, 1, 0.78], 0.5);
    // Both look a little to the middle.
    const inward = -side * big * 0.06;
    eye(big * 0.68, darker(look.eyes ?? '#5a3a22', 0.5), inward, 0, big * 0.385, [1, 1.06, 0.6], 0.3);
    eye(big * 0.595, look.eyes ?? '#5a3a22', inward, -big * 0.03, big * 0.45, [1, 1.06, 0.6], 0.5);
    eye(big * 0.37, '#0f0a16', inward, 0, big * 0.625, [1, 1.08, 0.5], 0.3);
    eye(big * 0.19, '#ffffff', inward + big * 0.2, big * 0.25, big * 0.72, [1, 1, 0.5], 0);
    eye(big * 0.09, '#ffffff', inward - big * 0.2, -big * 0.24, big * 0.7, [1, 1, 0.5], 0);

    // Eyelids lie around the ball of the eye. Their edge makes most of the look.
    const slant = -side * mood.slant;
    const edge = (x: number, from: number, bow: number) => from + slant * x - bow * x * x;
    const top = mood.top * 1.5 - 0.62;
    const low = -0.98 + mood.low * 0.9;
    const cover = (inside: (x: number, y: number) => number, size: number, tint: ColorRepresentation) =>
      put(shell(big * size, (x, y, z) => Math.min(inside(x, y), z + 0.25), 26), tint, { at: [inner.x, inner.y, inner.z], turn, size: [1.12, 1, 0.8], shine: 0.2, shade: 0.06, line: 0 });
    if (top < 1) {
      cover((x, y) => y - edge(x, top, 0.34), 1.1, lid);
      const lash: Rib[] = [];
      const count = steps(9, 5);
      for (let i = 0; i <= count; i++) {
        const x = -0.93 + (i / count) * 1.86;
        const y = Math.max(-0.4, edge(x, top, 0.34));
        const z = Math.sqrt(Math.max(0.02, 1 - x * x - y * y));
        const out = new Vector3(x * 0.4, y * 0.4, z).normalize();
        const thick = big * (0.075 + 0.055 * ease(-0.9, 0.9, x * side));
        lash.push({ at: new Vector3(x * big * 1.25, y * big * 1.11, z * big * 0.9), out, wide: thick, thick: big * 0.075, color: darker(INK, 0) });
      }
      put(ribbon(lash, 6), null, { at: [inner.x, inner.y, inner.z], turn, line: 0, shine: 0.2 });
    }
    if (mood.low > 0.02) cover((x, y) => edge(x, low, -0.3) - y, 1.09, lid);

    // Lids that come down when blinking. They hang on their own bone, just above the eyes.
    const drop = at.y - EYE_Y * R * 1.02 - EYE_TOP;
    model.add(Bone.Lids, ball(big * 1.14, 16), lid, { at: [inner.x, drop - 0.004, inner.z + 0.002], turn, size: [1.12, 1.04, 0.84], shine: 0.2, shade: 0.05, line: 0 });
    model.add(Bone.Lids, sweep([[-0.068, -0.02, 0], [0, -0.05, 0.022], [0.068, -0.02, 0]], [0.006, 0.0105, 0.006]), INK, { at: [inner.x, drop - 0.012, inner.z + big * 0.72], turn, shine: 0, line: 0 });

    // Eyebrows do most of the acting.
    const count = steps(9, 5);
    const ribs: Rib[] = [];
    const thick = 0.0235 * Math.max(0.35, 1 + brows * 0.85);
    const turned = (mood.tilt * Math.PI) / 180;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      // From the nose to the temple.
      const along = (t - 0.42) * 0.5;
      const x = skull.eyeX + along * Math.cos(turned);
      const y = EYE_Y + 0.25 + browHigh * 0.07 + Math.max(0, eyeSize) * 0.05 + mood.brow + along * Math.sin(turned) + Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.042 * mood.bow - t * t * 0.045;
      const d = new Vector3(side * x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y)));
      const body = Math.min(1, 0.62 + t * 1.6) * (1 - 0.8 * ease(0.5, 1, t));
      ribs.push({ at: skull.at(d, 0.022), out: d.clone(), wide: thick * body, thick: 0.017 * (0.5 + body * 0.5) * (1 + Math.max(0, brows) * 0.5), color: lighter(browColor, 0.04 * t) });
    }
    put(ribbon(ribs, 7), null, { shine: 0.12, line: 0.5 });
  }
  buildMouth(look, mood.mouth, skull, put);
  if (look.extras?.includes('freckles')) {
    for (const [x, y, size] of [[0.3, -0.13, 1], [0.44, -0.08, 0.8], [0.53, -0.2, 1], [0.38, -0.23, 0.9], [0.24, -0.24, 0.7], [0.62, -0.1, 0.8]]) {
      for (const side of [-1, 1]) {
        const at = skull.face(side * x + 0.01, y, 0.004);
        put(ball(0.0095 * size), darker(mix(look.skin, '#b5521c', 0.42), 0.08), { at: [at.x, at.y, at.z], turn: [0, side * 28, 0], size: [1, 1, 0.4], shine: 0, shade: 0, line: 0 });
      }
    }
  }
}

function buildMouth(look: Look, mouth: Mood['mouth'], skull: Skull, put: Put): void {
  const lips = look.head?.lips ?? 0;
  const lip = mix(look.skin, '#c2334a', 0.27 + Math.max(0, lips) * 0.08);
  const deep = '#3d0f1d';
  const low = -0.44;
  /** A flat piece on the face between two lines. `u` runs from -1 to 1. */
  const patch = (half: number, upper: (u: number) => number, lower: (u: number) => number, out: number, tint: ColorRepresentation, shine = 0) => {
    const shape = sheet(steps(14, 8), steps(4, 2), (s, v) => {
      const u = s * 2 - 1;
      return skull.face(u * half, low + lower(u) + (upper(u) - lower(u)) * v, out);
    });
    put(shape, tint, { shine, shade: 0, line: 0 });
  };
  /** A line on the face, for lips. */
  const stroke = (half: number, height: (u: number) => number, wide: number, tint: ColorRepresentation, out = 0.012, thick = 0.6, shine = 0.35, middle = 1) => {
    const count = steps(12, 7);
    const ribs: Rib[] = [];
    for (let i = 0; i <= count; i++) {
      const u = (i / count) * 2 - 1;
      const [x, y] = [u * half, low + height(u)];
      const d = new Vector3(x, y, Math.sqrt(1 - x * x - y * y));
      const body = 0.38 + 0.62 * (1 - Math.abs(u) ** 2.2) * middle;
      ribs.push({ at: skull.at(d, out), out: d, wide: wide * body, thick: wide * body * thick, color: mix(tint, tint, 0) });
    }
    put(ribbon(ribs, 6), null, { shine, line: 0 });
  };
  const full = 0.0125 * (1 + lips * 0.9);
  const size = 1 + (look.head?.mouth ?? 0) * 0.35;
  const arc = (from: number, rise: number) => (u: number) => from + rise * u * u;
  /** Rounded like a half moon. */
  const bowl = (from: number, deepness: number, rise: number) => (u: number) => from + rise * u * u - deepness * Math.sqrt(Math.max(0, 1 - u * u));
  /** Thin lines between the teeth, more of them to the sides. */
  const gaps = (half: number, upper: (u: number) => number, lower: (u: number) => number, out: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const u = Math.sin(((i + 0.5) / count - 0.5) * 2.5) / Math.sin(1.25);
      const [a, b] = [skull.face(u * half, low + upper(u), out), skull.face(u * half, low + lower(u) + 0.006, out)];
      put(sweep([a.toArray(), a.clone().lerp(b, 0.5).toArray(), b.toArray()], [0.0028, 0.0024, 0.0028]), '#b9a9b4', { line: 0, shine: 0, shade: 0 });
    }
  };
  /** Metal on the teeth. */
  const braces = (half: number, height: (u: number) => number, out: number) => {
    if (!look.extras?.includes('braces')) return;
    stroke(half, height, 0.0042, '#7f8ba0', out, 0.6, 1);
    for (let i = 0; i < 6; i++) {
      const u = ((i + 0.5) / 6) * 1.7 - 0.85;
      const at = skull.face(u * half, low + height(u), out + 0.004);
      put(block(0.019, 0.02, 0.012, 0.004), '#b7c6dc', { at: [at.x, at.y, at.z], turn: [8, u * 24, 0], shine: 1, line: 0 });
    }
  };

  switch (mouth) {
    case 'laugh':
    case 'open': {
      const half = (mouth === 'laugh' ? 0.33 : 0.26) * size;
      const upper = arc(0.0, mouth === 'laugh' ? 0.1 : 0.075);
      const lower = bowl(0.0, mouth === 'laugh' ? 0.19 : 0.17, mouth === 'laugh' ? 0.1 : 0.075);
      const teeth = (u: number) => Math.max(lower(u), upper(u) - (mouth === 'laugh' ? 0.105 : 0.066) * (1 - 0.3 * u * u));
      patch(half, upper, lower, 0.012, deep);
      if (mouth === 'open') patch(half * 0.62, (u) => lower(u * 0.62) + 0.085 * (1 - u * u), (u) => lower(u * 0.62), 0.019, '#f2707f', 0.4);
      patch(half * 0.965, (u) => upper(u * 0.965), (u) => teeth(u * 0.965), 0.024, '#ffffff', 0.6);
      gaps(half * 0.95, upper, teeth, 0.026, mouth === 'laugh' ? 9 : 7);
      braces(half * 0.8, (u) => upper(u * 0.8) - 0.052, 0.027);
      stroke(half * 1.03, upper, full, lip, 0.02);
      stroke(half * 1.03, lower, full * 1.15, lip, 0.02);
      // Lines beside a big smile.
      if (mouth === 'laugh') {
        for (const side of [-1, 1]) {
          const path = [[0.33, -0.24], [0.4, -0.31], [0.42, -0.4]].map(([x, y]) => skull.face(side * x, y, 0).toArray());
          put(sweep(path, [0.001, 0.0055, 0.001]), darker(mix(look.skin, '#c0392b', 0.25), 0.1), { line: 0, shine: 0, shade: 0 });
        }
      }
      return;
    }
    case 'teeth': {
      const [upper, lower] = [arc(0.055, 0.045), arc(-0.075, 0.1)];
      patch(0.29, upper, lower, 0.012, deep);
      patch(0.275, (u) => upper(u) - 0.008, (u) => lower(u) + 0.01, 0.022, '#ffffff', 0.6);
      gaps(0.27, upper, lower, 0.024, 8);
      stroke(0.26, arc(-0.012, 0.07), 0.003, '#b9a9b4', 0.024, 0.6, 0);
      braces(0.25, (u) => 0.022 + 0.05 * u * u, 0.026);
      stroke(0.3, upper, full, lip, 0.02);
      stroke(0.3, lower, full * 1.15, lip, 0.02);
      return;
    }
    case 'grit': {
      // Clenched teeth, the corners pulled down.
      const wide = 0.27 * size;
      const [upper, lower] = [arc(0.085, -0.1), arc(-0.085, -0.06)];
      patch(wide, upper, lower, 0.012, deep);
      patch(wide * 0.95, (u) => upper(u) - 0.012, (u) => lower(u) + 0.012, 0.022, '#ffffff', 0.6);
      gaps(wide * 0.92, upper, lower, 0.024, 7);
      stroke(wide * 0.95, arc(0, -0.08), 0.0038, '#8f7f8c', 0.025, 0.6, 0);
      stroke(wide * 1.05, upper, full * 1.1, lip, 0.02);
      stroke(wide * 1.05, lower, full * 1.2, lip, 0.02);
      return;
    }
    case 'goofy': {
      // Wide open, with one proud tooth.
      const [upper, lower] = [arc(0.04, -0.02), bowl(0.02, 0.2, 0.0)];
      patch(0.32, upper, lower, 0.012, deep);
      patch(0.2, (u) => lower(u * 0.62) + 0.07 * (1 - u * u), (u) => lower(u * 0.62), 0.018, '#f2707f', 0.4);
      const tooth = skull.face(0.0, low + 0.004, 0.026);
      put(block(0.05, 0.036, 0.018, 0.008), '#ffffff', { at: [tooth.x, tooth.y, tooth.z], turn: [12, 0, 0], shine: 0.6, line: 0 });
      stroke(0.33, upper, full * 1.1, lip, 0.02);
      stroke(0.33, lower, full * 1.3, lip, 0.02);
      return;
    }
    case 'round': {
      const at = skull.face(0, low - 0.02, 0.008);
      put(ball(0.05, 16), lip, { at: [at.x, at.y, at.z], size: [0.88, 1.12, 0.36], shine: 0.3, line: 0 });
      put(ball(0.038, 16), deep, { at: [at.x, at.y, at.z + 0.009], size: [0.88, 1.12, 0.36], shine: 0, line: 0 });
      return;
    }
    default: {
      // A closed mouth: two lips with a dark line between them.
      const [half, line]: [number, (u: number) => number] = {
        smile: [0.25, arc(-0.02, 0.085)],
        smirk: [0.23, (u: number) => -0.01 + 0.035 * u * u + 0.045 * Math.max(0, u) ** 1.6],
        calm: [0.19, arc(0, 0.012)],
        pout: [0.165, arc(0.012, -0.028)],
        frown: [0.2, arc(0.03, -0.085)],
      }[mouth] as [number, (u: number) => number];
      const thick = full * (mouth === 'pout' ? 1.45 : 1.1);
      stroke(half * 0.9, (u) => line(u * 0.9) + thick / R * 0.72 * (1 - 0.35 * Math.exp(-((u / 0.18) ** 2))), thick * 0.86, lip, 0.006, 0.7);
      stroke(half * 0.84, (u) => line(u * 0.84) - thick / R * 0.86, thick * 1.08, mix(lip, '#ffffff', 0.08), 0.008, 0.8);
      stroke(half, line, 0.0062, '#5a1f2c', 0.021, 0.6, 0, 1);
    }
  }
}

function buildBeard(body: Body, skull: Skull, put: Put): void {
  const { beard, hair, skin } = body.look;
  if (!beard) return;
  const color = beard.color ?? hair?.color ?? '#4a3020';
  const direction = new Vector3();
  /** From ear to ear over the chin, with a gap for the mouth. */
  const jaw = (thick: number, tint: ColorRepresentation, shine = 0.2, long = 0) =>
    put(
      bend(
        shell(
          1,
          (x, y, z) => {
            const side = 0.06 - 0.3 * ease(0.75, 0.35, Math.abs(x)) * ease(0.2, 0.5, z) - y;
            const mouth = z > 0.4 ? Math.hypot(x / 0.35, (y + 0.44) / 0.17) - 1 : 1;
            return Math.min(z + 0.05, side, mouth * 0.3);
          },
          40,
        ),
        (p) => {
          p.copy(skull.bare(direction.copy(p).normalize(), thick - 1 + 0.012));
          // A longer beard is the same shape, pulled down and a bit forward.
          const low = Math.max(0, -p.y / R - 0.25);
          p.set(p.x * (1 - low * long * 0.35), p.y - low * low * long * R, p.z + low * long * 0.03);
        },
      ),
      tint,
      { shine, shade: 0.22 },
    );
  const strand = (path: Triple[], radii: number[], tint: ColorRepresentation = color) =>
    put(sweep(path.map(([x, y, z]): Triple => [x * R, y * R, z * R]), radii, 0.8), tint, { shine: 0.3, shade: 0.2 });
  const mustache = () => {
    for (const side of [-1, 1]) {
      strand([[side * 0.02, -0.25, 1.06], [side * 0.2, -0.27, 1.05], [side * 0.36, -0.36, 0.96], [side * 0.47, -0.3, 0.88]], [0.03, 0.04, 0.028, 0.006], side > 0 ? color : darker(color, 0.08));
    }
  };
  /** Locks that run down over the beard. */
  const locks = (long: number) => {
    for (const [i, x] of [-0.62, -0.32, 0, 0.32, 0.62].entries()) {
      const z = 0.98 - Math.abs(x) * 0.6;
      const low = -0.98 + Math.abs(x) * 0.3;
      strand([[x * 1.06, -0.5 + Math.abs(x) * 0.12, z], [x * 1.0, low, z - 0.08], [x * 0.66, low - long * (1 - Math.abs(x) * 0.7), z - 0.24]], [0.02, 0.058, 0.01], i % 2 ? darker(color, 0.07) : color);
    }
  };
  switch (beard.style) {
    case 'stubble':
      jaw(1.006, mix(skin, color, 0.2), 0.1);
      return;
    case 'mustache':
      mustache();
      return;
    case 'goatee':
      strand([[0, -0.66, 0.84], [0, -0.92, 0.82], [0, -1.24, 0.72]], [0.05, 0.07, 0.008]);
      mustache();
      return;
    case 'full':
      jaw(1.08, color, 0.25, 0.7);
      locks(0.42);
      mustache();
      return;
    case 'long':
      jaw(1.08, color, 0.25, 2.2);
      locks(1.25);
      mustache();
      return;
  }
}

function buildGlasses(body: Body, skull: Skull, put: Put): void {
  const { glasses } = body.look;
  if (!glasses) return;
  const frame = glasses.color ?? '#222233';
  const y = R * 0.13;
  const z = Math.max(R * 1.03, skull.face(skull.eyeX, EYE_Y).z + 0.034);
  for (const side of [-1, 1]) {
    const x = side * R * 0.38;
    const turn: [number, number, number] = [0, side * 14, 0];
    switch (glasses.style) {
      case 'round':
        put(ring(0.096, 0.0145), frame, { at: [x, y, z], turn, shine: 0.8 });
        break;
      case 'square':
        for (const [dx, dy, w, h] of [[0, 0.07, 0.19, 0.024], [0, -0.07, 0.19, 0.024], [0.09, 0, 0.024, 0.15], [-0.09, 0, 0.024, 0.15]]) {
          put(block(w, h, 0.026, 0.01), frame, { at: [x + dx, y + dy, z], turn, shine: 0.8 });
        }
        break;
      case 'shades': {
        // Narrow and wrapped around the face.
        const glass = sheet(steps(12, 6), steps(5, 3), (u, v) => {
          const across = 0.03 + u * 0.27;
          const tall = 0.058 * (1 - 0.35 * Math.max(0, u - 0.6) * 2.5) * (0.82 + 0.18 * Math.min(1, u * 5));
          const h = (v - 0.5) * 2;
          return new Vector3(side * across, y + 0.006 + h * tall + u * 0.02, z + 0.052 - (across / 0.33) ** 2.4 * 0.125 - h * h * 0.012);
        });
        if (side < 0) flip(glass);
        put(glass, lighter(frame, 0.05), { shine: 1, shade: 0.35 });
        for (const edge of [-1, 1]) {
          const path = [0, 0.3, 0.65, 1].map((u): Triple => {
            const across = 0.03 + u * 0.27;
            const tall = 0.058 * (1 - 0.35 * Math.max(0, u - 0.6) * 2.5) * (0.82 + 0.18 * Math.min(1, u * 5));
            return [side * across, y + 0.006 + edge * tall + u * 0.02, z + 0.044 - (across / 0.33) ** 2.4 * 0.125];
          });
          put(sweep(path, [0.013, 0.014, 0.013, 0.012]), darker(frame, 0.2), { shine: 1 });
        }
        put(sweep([[side * 0.07, y + 0.03, z + 0.052], [side * 0.13, y + 0.036, z + 0.036]], [0.004, 0.007]), '#ffffff', { shine: 0, line: 0 });
        break;
      }
      case 'sunglasses':
        put(block(0.2, 0.14, 0.05, 0.05), frame, { at: [x, y, z], turn, shine: 1 });
        put(block(0.05, 0.022, 0.05, 0.01), lighter(frame, 0.55), { at: [x - 0.035, y + 0.03, z + 0.008], turn: [0, side * 14, -25] });
        break;
      case 'goggles':
        put(ring(0.1, 0.03), frame, { at: [x, y, z], turn, shine: 0.6 });
        put(ball(0.094), '#a8ecff', { at: [x, y, z - 0.01], turn, size: [1, 1, 0.4], shine: 1, shade: 0.35 });
        break;
    }
    // The arm that goes to the ear.
    if (glasses.style !== 'goggles') {
      put(sweep([[side * 0.225, y + 0.02, z - 0.045], [side * 0.298, y + 0.02, 0.15], [side * 0.327, y + 0.012, 0]], [0.012, 0.011, 0.01]), frame, { shine: 0.8 });
    }
  }
  if (glasses.style === 'goggles') {
    put(shell(R * 1.12, (_x, h, d) => Math.min(0.13 - Math.abs(h - 0.1), 0.75 - d)), darker(frame, 0.35), { size: [1.05, 1, 1] });
  } else {
    put(block(0.07, 0.02, 0.025, 0.008), frame, { at: [0, y + 0.02, z + 0.012] });
  }
}
