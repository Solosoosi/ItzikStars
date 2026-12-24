// Faces, beards and glasses. Everything is placed around the middle of the head.

import { Color, type ColorRepresentation, Vector3 } from 'three';
import type { FaceStyle, HatStyle, Look } from '../../../../shared/brawlers/types.ts';
import { ball, bend, block, darker, ease, flip, lighter, mix, paint, type Placement, type Rib, ribbon, ring, sheet, shell, steps, sweep, type Triple } from '../sculpt.ts';
import { buildHair, bulkOf } from './hair.ts';
import { buildHat } from './hats.ts';
import { Bone, type Body, HEAD } from './parts.ts';
import { EYE_Y, type Skull, skinOf, skullOf } from './skull.ts';

const R = HEAD;
const INK = '#241a2e';
/** Hats that leave no room for hair on top, and how low their rim is. */
const COVERS: Partial<Record<HatStyle, number>> = { cap: 0.24, 'backwards cap': 0.24, beanie: 0.2, bucket: 0.26, chef: 0.5, helmet: 0.3, cowboy: 0.5, captain: 0.44, 'knitted cap': 0.64, 'straw hat': 0.5, 'top hat': 0.56, wizard: 0.5, viking: 0.3, spartan: 0, pirate: 0.54, 'space helmet': 0.6, ninja: -0.9, 'bear hood': 0.3 };
/** The upper edge of an eye above its middle. */
const EYE_TOP = 0.07;

/** The middle of the head above the neck. */
export const HEAD_MIDDLE = R * 0.94;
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
  buildSidelocks(look, skull, put);
  if (look.hat) buildHat(look.hat, look.hair && under === undefined ? bulkOf(look.hair.style) : 1.03, put);
}

/** Long curls in front of the ears. They swing with the hair. */
function buildSidelocks(look: Look, skull: Skull, put: Put): void {
  if (!look.extras?.includes('sidelocks')) return;
  const color = darker(look.hair?.color ?? '#241a14', 0.35);
  for (const side of [-1, 1]) {
    const top = skull.bare(new Vector3(side * 0.93, 0.42, 0.2).normalize(), 0.1);
    const at = (t: number): Triple => [top.x + side * (0.03 + 0.05 * Math.sin(t * Math.PI)), top.y - t * R * 2.05, top.z + 0.02 + t * 0.03];
    // A twisted rope: fat beads that lean to one side.
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      put(ball(0.05 * (1 - t * 0.3), 12), i % 2 ? color : mix(color, look.hair?.color ?? color, 0.8), { at: at(t), turn: [0, 0, side * 32], size: [1.05, 0.72, 1], shine: 0.35, shade: 0.3 });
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
  pout: { top: 0.58, low: 0.14, slant: 0.04, brow: 0, tilt: 5, bow: 0.8, mouth: 'pout' },
  grumpy: { top: 0.74, low: 0.06, slant: 0.22, brow: -0.045, tilt: 17, bow: 0.35, mouth: 'frown' },
  angry: { top: 0.72, low: 0.16, slant: 0.42, brow: -0.06, tilt: 27, bow: 0.25, mouth: 'grit' },
  sleepy: { top: 0.26, low: 0.1, slant: -0.12, brow: 0.05, tilt: -9, bow: 0.9, mouth: 'calm' },
  surprised: { top: 1.2, low: 0, slant: 0, brow: 0.13, tilt: -7, bow: 1.4, mouth: 'round' },
};

/** Half the width and height of an eye, on a head of size 1. */
const EYE_WIDE = 0.205;
const EYE_TALL = 0.245;
/** A line on the face, or a piece of the face between two lines. */
type Line = (u: number) => number;

function buildFace(body: Body, skull: Skull, put: Put): void {
  const { look } = body;
  const mood = MOODS[look.face ?? 'happy'];
  const { eyes: eyeSize = 0, brows = 0, browHigh = 0, odd = 0 } = look.head ?? {};
  const browColor = look.hair ? darker(look.hair.color, 0.3) : darker(look.skin, 0.62);

  for (const side of [-1, 1]) {
    const size = (1 + eyeSize * 0.3) * (1 + side * odd * 0.22);
    const [wide, tall] = [EYE_WIDE * size, EYE_TALL * size];
    const [cx, cy] = [side * skull.eyeX, EYE_Y];
    const oval: Line = (u) => tall * Math.max(0, 1 - Math.abs(u) ** 2.3) ** (1 / 2.3);
    // The upper edge is cut by a straight line. How high and how slanted makes most of the look.
    const level = mood.top * 1.75 - 0.78;
    const upper: Line = (u) => Math.min(oval(u), tall * (level + mood.slant * 1.9 * u * side - 0.12 * u * u));
    const lower: Line = (u) => Math.min(upper(u), Math.max(-oval(u), tall * (-1.02 + mood.low * 0.85 - 0.2 * u * u)));
    /** A flat piece that lies on the face. `x` and `half` are seen from the middle of the eye. */
    const piece = (x: number, half: number, top: Line, bottom: Line, out: number, tint: ColorRepresentation, shine = 0, bone: number = Bone.Head, shade: Line = () => 0) => {
      const shape = sheet(steps(18, 9), steps(6, 3), (s, v) => {
        const u = s * 2 - 1;
        const [t, l] = [top(u), Math.min(top(u), bottom(u))];
        return skull.face(cx + x + u * half, cy + l + (t - l) * v, out);
      });
      if (bone === Bone.Lids) {
        put(shape, tint, { shine: 0.2, shade: 0, line: 0 }, bone);
        return;
      }
      const colors: Color[] = [new Color(tint), darker(tint, 0.3)];
      put(paint(shape, (_, i) => colors[0].clone().lerp(colors[1], shade(Math.floor(i / (steps(18, 9) + 1)) / steps(6, 3)))), null, { shine, line: 0 });
    };
    // A thin dark edge, the white, the color and the black.
    const rim = darker(mix(look.skin, '#5a1f33', 0.6), 0.3);
    piece(0, wide * 1.06, (u) => upper(u * 0.98) + 0.022, (u) => lower(u * 0.98) - 0.01, 0.008, rim);
    piece(0, wide, upper, lower, 0.016, '#ffffff', 0.25, Bone.Head, (v) => 0.55 * ease(0.62, 1, v));
    const round = (radius: number, dx: number, dy: number, out: number, tint: ColorRepresentation, shine = 0) => {
      const inside = (u: number) => (dx + u * radius) / wide;
      const arc = (u: number) => radius * 1.08 * Math.sqrt(Math.max(0, 1 - u * u));
      piece(dx, radius, (u) => Math.min(dy + arc(u), Math.max(upper(inside(u)), dy - arc(u))), (u) => Math.max(dy - arc(u), lower(inside(u))), out, tint, shine);
    };
    // Looks a little to the middle. Eyes that are half closed look out from under the lid.
    const [dx, dy] = [-side * wide * 0.16, tall * Math.min(0, level - 0.55) * 0.32 - tall * 0.02];
    const iris = tall * 0.64;
    round(iris * 1.06, dx, dy, 0.024, darker(look.eyes ?? '#6b4226', 0.55));
    round(iris * 0.94, dx, dy, 0.031, look.eyes ?? '#6b4226', 0.4);
    round(iris * 0.6, dx, dy, 0.038, '#0d0913');
    for (const [x, y, r] of [[0.36, 0.42, 0.27], [-0.36, -0.36, 0.13]]) {
      const at = skull.face(cx + dx + iris * x, cy + Math.min(dy + iris * y, upper((dx + iris * x) / wide) - 0.035), 0.044);
      put(ball(iris * r * R, 10), '#ffffff', { at: [at.x, at.y, at.z], turn: [0, side * 14, 0], size: [1, 1.1, 0.3], shine: 0, shade: 0, line: 0 });
    }
    // A thick line on top, thicker to the outside.
    const lash: Rib[] = [];
    const lid: Rib[] = [];
    const count = steps(12, 6);
    for (let i = 0; i <= count; i++) {
      const u = -1.02 + (i / count) * 2.04;
      const [x, y] = [cx + u * wide, cy + upper(Math.max(-0.96, Math.min(0.96, u))) + 0.012];
      const d = new Vector3(x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y)));
      const thin = 1 - 0.85 * ease(0.7, 1.02, Math.abs(u));
      lash.push({ at: skull.at(d, 0.03), out: d.clone(), wide: 0.0085 * thin, thick: 0.006, color: new Color(INK) });
      // The skin that folds over the eye.
      const over = d.clone().setY(d.y + 0.05).normalize();
      lid.push({ at: skull.at(over, 0.022), out: over, wide: 0.0155 * thin, thick: 0.0125 * thin, color: mix(look.skin, '#a03c2a', 0.14) });
    }
    put(ribbon(lash, 6), null, { line: 0, shine: 0.1 });
    put(ribbon(lid, 7), null, { line: 0, shine: 0.2 });

    // Lids that come down when blinking. Until then they are folded up inside the head.
    piece(0, wide * 1.13, (u) => oval(u * 0.98) + 0.035, (u) => -oval(u * 0.98) - 0.03, 0.052, mix(look.skin, '#b0503a', 0.1), 0, Bone.Lids);
    const shut: Rib[] = [];
    for (let i = 0; i <= 6; i++) {
      const u = -1.05 + (i / 6) * 2.1;
      const [x, y] = [cx + u * wide, cy - tall * 0.55 - (1 - u * u) * tall * 0.3];
      const d = new Vector3(x, y, Math.sqrt(1 - x * x - y * y));
      shut.push({ at: skull.at(d, 0.056), out: d, wide: 0.0085, thick: 0.006, color: new Color(INK) });
    }
    put(ribbon(shut, 5), null, { line: 0, shine: 0 }, Bone.Lids);

    // Eyebrows do most of the acting: two thick strokes.
    const strokes = steps(8, 5);
    const ribs: Rib[] = [];
    const thick = 0.0235 * Math.max(0.4, 1 + brows * 0.55);
    const turned = (mood.tilt * Math.PI) / 180;
    for (let i = 0; i <= strokes; i++) {
      const t = i / strokes;
      // From the nose to the temple.
      const along = (t - 0.45) * 0.46;
      const x = skull.eyeX + along * Math.cos(turned);
      const y = EYE_Y + tall + 0.085 + browHigh * 0.07 + mood.brow + along * Math.sin(turned) + Math.sin(Math.min(1, t * 1.1) * Math.PI) * 0.035 * mood.bow - t * t * 0.03;
      const d = new Vector3(side * x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y)));
      const body = Math.min(1, 0.6 + t * 1.8) * (1 - 0.86 * ease(0.4, 1, t));
      ribs.push({ at: skull.at(d, 0.03), out: d.clone(), wide: thick * body, thick: 0.018 * (0.6 + body * 0.4), color: lighter(browColor, 0.05 * t) });
    }
    put(ribbon(ribs, 7), null, { shine: 0.12, line: 0.5 });
  }
  buildMouth(look, mood.mouth, skull, put);
  if (look.extras?.includes('moles')) {
    for (const [x, y, size] of [[0.52, -0.42, 1], [0.4, -0.64, 0.85], [0.42, -0.2, 0.7]]) {
      const at = skull.face(x, y, 0.004);
      put(ball(0.0095 * size), darker(mix(look.skin, '#3a1f14', 0.72), 0.05), { at: [at.x, at.y, at.z], turn: [0, 30, 0], size: [1, 1, 0.4], shine: 0, shade: 0, line: 0 });
    }
  }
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
  const { lips = 0, mouth: size = 0 } = look.head ?? {};
  const grow = 1 + size * 0.35;
  const low = -0.52;
  const lip = look.extras?.includes('face paint') ? '#1a1820' : mix(look.skin, '#c9364f', 0.5);
  const under = darker(mix(look.skin, '#b0301f', 0.3), 0.2);
  /** A flat piece on the face between two lines. `u` runs from -1 to 1. */
  const patch = (half: number, upper: Line, lower: Line, out: number, tint: ColorRepresentation, shine = 0) =>
    put(
      sheet(steps(16, 8), steps(4, 2), (s, v) => {
        const u = s * 2 - 1;
        return skull.face(u * half, low + lower(u) + (Math.max(lower(u), upper(u)) - lower(u)) * v, out);
      }),
      tint,
      { shine, shade: 0, line: 0 },
    );
  /** A drawn line that gets thinner to the ends. */
  const stroke = (half: number, height: Line, wide: number, tint: ColorRepresentation, out = 0.02, ends = 0.4) => {
    const count = steps(12, 7);
    const ribs: Rib[] = [];
    for (let i = 0; i <= count; i++) {
      const u = (i / count) * 2 - 1;
      const [x, y] = [u * half, low + height(u)];
      const d = new Vector3(x, y, Math.sqrt(1 - x * x - y * y));
      const body = ends + (1 - ends) * (1 - Math.abs(u) ** 2.4);
      ribs.push({ at: skull.at(d, out), out: d, wide: wide * body, thick: wide * body * 0.55, color: new Color(tint) });
    }
    put(ribbon(ribs, 6), null, { shine: 0.1, line: 0 });
  };
  const arc = (from: number, rise: number): Line => (u) => from + rise * u * u;
  /** Rounded like a half moon. */
  const bowl = (from: number, deepness: number, rise: number): Line => (u) => from + rise * u * u - deepness * Math.max(0, 1 - Math.abs(u) ** 2.2) ** (1 / 2.2);
  /** An open mouth: ink around it, dark inside, then teeth and a tongue. */
  const open = (half: number, upper: Line, lower: Line, teeth: Line | null, tongue: number) => {
    if (lips > 0.3) patch(half * 1.2, (u) => upper(u) + 0.02 + lips * 0.02, (u) => lower(u) - 0.045 * lips - 0.02, 0.006, lip, 0.4);
    patch(half * 1.05, (u) => upper(u) + 0.018, (u) => lower(u) - 0.016, 0.012, '#3a0f22');
    patch(half, upper, lower, 0.02, '#6d1530');
    if (tongue) patch(half * 0.66, (u) => Math.min(upper(u * 0.66), lower(u * 0.66) + tongue * (1 - u * u)), (u) => lower(u * 0.66), 0.028, '#ff6d7d', 0.4);
    if (teeth) patch(half * 0.97, (u) => upper(u * 0.97), (u) => Math.max(lower(u * 0.97), teeth(u * 0.97)), 0.036, '#ffffff', 0.4);
  };
  /** Bold lines between the teeth. */
  const gaps = (half: number, upper: Line, lower: Line, spots: number[]) => {
    for (const u of spots) {
      const [a, b] = [skull.face(u * half, low + upper(u), 0.04), skull.face(u * half, low + lower(u), 0.04)];
      put(sweep([a.toArray(), a.clone().lerp(b, 0.5).toArray(), b.toArray()], [0.0024, 0.0024, 0.0024]), '#b9aec4', { line: 0, shine: 0, shade: 0 });
    }
  };
  /** Metal on the teeth. */
  const braces = (half: number, height: Line) => {
    if (!look.extras?.includes('braces')) return;
    stroke(half, height, 0.005, '#7f8ba0', 0.042, 1);
    for (let i = 0; i < 5; i++) {
      const u = ((i + 0.5) / 5) * 1.7 - 0.85;
      const at = skull.face(u * half, low + height(u), 0.05);
      put(block(0.024, 0.026, 0.012, 0.005), '#b7c6dc', { at: [at.x, at.y, at.z], turn: [8, u * 24, 0], shine: 1, line: 0 });
    }
  };

  switch (mouth) {
    case 'laugh': {
      const [half, upper, lower] = [0.4 * grow, arc(0.06, 0.09), bowl(0.06, 0.29, 0.09)];
      const teeth: Line = (u) => upper(u) - 0.125 + 0.03 * u * u;
      open(half, upper, lower, teeth, 0.09);
      braces(half * 0.8, (u) => upper(u * 0.8) - 0.062);
      return;
    }
    case 'open': {
      const [half, upper, lower] = [0.31 * grow, arc(0.05, 0.08), bowl(0.05, 0.25, 0.08)];
      open(half, upper, lower, (u) => upper(u) - 0.085 + 0.02 * u * u, 0.1);
      braces(half * 0.8, (u) => upper(u * 0.8) - 0.045);
      return;
    }
    case 'teeth': {
      const [half, upper, lower] = [0.34 * grow, arc(0.08, 0.05), arc(-0.1, 0.16)];
      open(half, upper, lower, lower, 0);
      braces(half * 0.85, (u) => 0.0 + 0.08 * u * u);
      return;
    }
    case 'grit': {
      // Clenched teeth, the corners pulled down.
      const [half, upper, lower] = [0.32 * grow, arc(0.12, -0.14), arc(-0.12, -0.06)];
      open(half, upper, lower, lower, 0);
      gaps(half, upper, lower, [-0.62, -0.22, 0.22, 0.62]);
      stroke(half * 0.96, arc(0, -0.1), 0.0032, '#a79ab5', 0.042, 1);
      return;
    }
    case 'goofy': {
      // Wide open, with one proud tooth.
      const [half, upper, lower] = [0.38 * grow, arc(0.09, -0.03), bowl(0.08, 0.32, -0.02)];
      open(half, upper, lower, null, 0.12);
      const tooth = skull.face(0.0, low + 0.045, 0.045);
      put(block(0.07, 0.056, 0.02, 0.012), '#ffffff', { at: [tooth.x, tooth.y, tooth.z], turn: [4, 0, 0], shine: 0.5, line: 0.5 });
      return;
    }
    case 'round':
      open(0.13 * grow, bowl(0, -0.15, 0), bowl(0, 0.17, 0), null, 0.06);
      return;
    default: {
      // A closed mouth is one bold line with a bit of shadow under it.
      const [half, line]: [number, Line] = {
        smile: [0.3, arc(-0.03, 0.12)],
        smirk: [0.26, (u: number) => -0.02 + 0.03 * u * u + 0.1 * Math.max(0, u) ** 1.7],
        calm: [0.2, arc(0, 0.025)],
        pout: [0.17, (u: number) => 0.012 - 0.03 * u * u - 0.014 * Math.exp(-((u / 0.25) ** 2))],
        frown: [0.25, arc(0.05, -0.14)],
      }[mouth] as [number, Line];
      const wide = half * grow;
      if (lips > 0.3 || mouth === 'pout') {
        // Pushed out for a kiss, or just full.
        const full = mouth === 'pout' ? 0.058 + lips * 0.012 : 0.05 + lips * 0.045;
        patch(wide * 0.86, (u) => line(u * 0.86) + full * (1 - u * u) * (1 - 0.35 * Math.exp(-((u / 0.2) ** 2))), (u) => line(u * 0.86) - full * 1.35 * Math.max(0, 1 - Math.abs(u) ** 2.2), 0.012, lip, 0.4);
      } else patch(wide * 0.5, (u) => line(0) - 0.085 + 0.02 * u * u, (u) => line(0) - 0.12 + 0.05 * u * u, 0.006, under);
      stroke(wide, line, 0.0098, darker(mix(look.skin, '#6a1a30', 0.72), 0.35), 0.022, 0.5);
    }
  }
}

function buildBeard(body: Body, skull: Skull, put: Put): void {
  const { beard, hair } = body.look;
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
      // Too short to stick out: `skinOf` paints it.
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
  const y = R * (({ pixels: 0.08, shades: 0.07, sunglasses: 0.08 } as Partial<Record<typeof glasses.style, number>>)[glasses.style] ?? 0.13);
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
          const tall = 0.066 * (1 - 0.35 * Math.max(0, u - 0.6) * 2.5) * (0.82 + 0.18 * Math.min(1, u * 5));
          const h = (v - 0.5) * 2;
          return new Vector3(side * across, y + 0.006 + h * tall + u * 0.02, z + 0.052 - (across / 0.33) ** 2.4 * 0.125 - h * h * 0.012);
        });
        if (side < 0) flip(glass);
        put(glass, lighter(frame, 0.05), { shine: 1, shade: 0.35 });
        for (const edge of [-1, 1]) {
          const path = [0, 0.3, 0.65, 1].map((u): Triple => {
            const across = 0.03 + u * 0.27;
            const tall = 0.066 * (1 - 0.35 * Math.max(0, u - 0.6) * 2.5) * (0.82 + 0.18 * Math.min(1, u * 5));
            return [side * across, y + 0.006 + edge * tall + u * 0.02, z + 0.044 - (across / 0.33) ** 2.4 * 0.125];
          });
          put(sweep(path, [0.013, 0.014, 0.013, 0.012]), darker(frame, 0.2), { shine: 1 });
        }
        put(sweep([[side * 0.07, y + 0.03, z + 0.052], [side * 0.13, y + 0.036, z + 0.036]], [0.004, 0.007]), '#ffffff', { shine: 0, line: 0 });
        break;
      }
      case 'pixels':
        // Drawn with big squares, with white ones that shine.
        for (const [dx, dy, w, h] of [[0.02, 0.036, 0.235, 0.046], [0.012, -0.01, 0.19, 0.046], [0.012, -0.056, 0.115, 0.046]]) {
          put(block(w, h + 0.002, 0.034, 0.003), frame, { at: [x + side * dx, y + dy, z + 0.012 - Math.abs(dx) * 0.2], turn, shine: 0.4, shade: 0 });
        }
        for (const [n, m] of [[-2, 0], [0, 0], [-1, -1], [1, -1]]) {
          put(block(0.034, 0.034, 0.034, 0.002), '#ffffff', { at: [x + side * 0.012 + n * 0.036 + 0.012, y + 0.014 + m * 0.036, z + 0.02 - side * n * 0.009], turn, shine: 0, shade: 0, line: 0 });
        }
        break;
      case 'sunglasses':
        put(block(0.215, 0.155, 0.05, 0.05), frame, { at: [x, y, z], turn, shine: 1 });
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
