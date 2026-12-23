// Faces, hair, beards and glasses. Everything is placed around the middle of the head.

import type { ColorRepresentation } from 'three';
import type { HairStyle, HatStyle, Look } from '../../../../shared/brawlers/types.ts';
import { ball, bend, block, darker, ease, lighter, mix, type Placement, ring, shell, sweep, type Triple } from '../sculpt.ts';
import { Bone, type Body, HEAD } from './parts.ts';
import { buildHat } from './hats.ts';

const R = HEAD;
const INK = '#241a2e';
/** Hats that leave no room for hair on top. */
const COVERS: HatStyle[] = ['cap', 'backwards cap', 'beanie', 'bucket', 'chef', 'helmet', 'cowboy'];
/** Height of the eyes above the middle of the head, and the upper edge of an eye. */
const EYE = 0.09 * R;
const EYE_TOP = 0.092;

/** The middle of the head above the neck. */
export const HEAD_MIDDLE = R * 0.92;
/** Where the eyelids hang, seen from the neck. */
export const LIDS: Triple = [0, HEAD_MIDDLE + EYE + EYE_TOP, 0];
/** Where the swinging part of the hair hangs, seen from the neck. */
export const tailSpot = (look: Look): Triple =>
  look.hair?.style === 'ponytail' ? [0, HEAD_MIDDLE + R * 0.32, -R * 1.12] : [0, HEAD_MIDDLE - R * 0.1, -R * 0.7];

export type Put = (shape: Parameters<Body['model']['add']>[1], color: ColorRepresentation, place?: Placement, bone?: number) => void;

export function buildHead(body: Body): void {
  const { look, model } = body;
  const skin = look.skin;
  /** Places something around the middle of the head. */
  const put: Put = (shape, color, place = {}, bone = Bone.Head) => {
    const [x, y, z] = place.at ?? [0, 0, 0];
    const [tx, ty, tz] = bone === Bone.Tail ? tailSpot(look) : [0, 0, 0];
    model.add(bone, shape, color, { ...place, at: [x - tx, y + HEAD_MIDDLE - ty, z - tz] });
  };

  put(bend(ball(R, 24), cheeks), skin, { shine: 0.24, shade: 0.12 });
  for (const side of [-1, 1]) {
    put(ball(0.068), skin, { at: [side * R * 1.04, -0.02, -0.004], size: [0.52, 1.02, 0.86], shine: 0.2 });
    put(ball(0.04), darker(skin, 0.2), { at: [side * R * 1.115, -0.02, 0.006], size: [0.3, 0.95, 0.8], shine: 0, line: 0 });
  }
  put(bend(ball(0.047), (p) => p.set(p.x * (1 - p.y * 3), p.y * 0.9, p.z)), mix(skin, '#ff7a5a', 0.16), { at: [0, -0.04, R * 1.0], size: [1.04, 0.86, 0.92], shine: 0.5, shade: 0.1, line: 0.45 });

  const covered = look.hat !== undefined && COVERS.includes(look.hat.style);
  buildFace(body, covered, put);
  if (look.hair) buildHair(look.hair.style, look.hair.color, covered, put);
  buildBeard(body, put);
  buildGlasses(body, put);
  if (look.hat) buildHat(look.hat, look.hair && look.hair.style !== 'buzz' && !covered ? (BULK[look.hair.style] ?? 1.1) : 1.03, put);
}

/** Bends a ball into a head: round cheeks, a small chin and a flat face. */
function cheeks(p: { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown }): void {
  const low = Math.min(1, Math.max(0, -p.y / R));
  const face = Math.max(0, p.z / R);
  p.set(p.x * (1.035 + low * (1 - low) * 0.22), p.y * (1 - low * 0.05), p.z * (0.98 - face * (1 - low) * 0.03) + low * face * 0.018);
}

/** How far some hair sticks out, so headphones and headbands go around it. */
const BULK: Partial<Record<HairStyle, number>> = { afro: 1.72, curly: 1.24, long: 1.12 };

/** A spot on the front of the head. `x` and `y` are how far right and up, -1 to 1. */
function onFace(x: number, y: number, out = 1): Triple {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  return [x * R * 1.04 * out, y * R * out, z * R * 0.98 * out];
}

function buildFace(body: Body, covered: boolean, put: Put): void {
  const { look, model } = body;
  const face = look.face ?? 'happy';
  const brows = look.hair ? darker(look.hair.color, 0.3) : darker(look.skin, 0.6);
  const wide = face === 'surprised' ? 1.12 : 1;
  const open = face === 'sleepy' ? 0.6 : face === 'cool' ? 0.78 : face === 'angry' ? 0.92 : wide;

  for (const side of [-1, 1]) {
    const at = onFace(side * 0.37, 0.09);
    const turn: Triple = [-5, side * 21, 0];
    const eye = (shape: number, tint: ColorRepresentation, dx: number, dy: number, out: number, size: Triple, shine = 1) =>
      put(ball(shape, 18), tint, { at: [at[0] + dx, at[1] + dy, at[2] + out], turn, size, shine, shade: 0, line: 0 });
    // A dark edge, the white, the colored ring, the pupil and two lights.
    eye(0.087, INK, 0, 0.004, -0.008, [0.95 * wide, 1.06 * open, 0.4], 0);
    eye(0.08, '#ffffff', 0, 0, 0, [0.95 * wide, 1.06 * open, 0.44], 0.6);
    const down = face === 'sleepy' ? -0.014 : 0;
    const inward = -side * 0.008;
    eye(0.05, look.eyes ?? '#6b4426', inward, down, 0.0225, [0.94, 1.1 * Math.min(1, open + 0.12), 0.36], 0.4);
    eye(0.034, '#120c1c', inward, down, 0.03, [0.94, 1.1 * Math.min(1, open + 0.12), 0.34], 0.4);
    eye(0.0145, '#ffffff', inward + 0.015, down + 0.02, 0.044, [1, 1, 0.5], 0);
    eye(0.007, '#ffffff', inward - 0.014, down - 0.016, 0.043, [1, 1, 0.5], 0);

    if (face === 'sleepy' || face === 'cool' || face === 'angry') {
      // A heavy eyelid.
      const heavy = face === 'angry' ? 0.062 : 0.046;
      put(ball(0.09), darker(look.skin, 0.1), { at: [at[0], at[1] + heavy, at[2] - 0.002], turn: [turn[0], turn[1], face === 'angry' ? side * 16 : 0], size: [0.98, 0.52, 0.5], shine: 0.2, line: 0.35 });
    }
    // Lids that come down when blinking. They hang on their own bone, just above the eyes.
    const drop = at[1] - EYE - EYE_TOP;
    model.add(Bone.Lids, ball(0.09), darker(look.skin, 0.06), { at: [at[0], drop - 0.002, at[2] + 0.008], turn, size: [0.98, 1.08, 0.46], shine: 0.2, shade: 0.05, line: 0 });
    model.add(Bone.Lids, sweep([[-0.07, 0.006, 0], [0, -0.016, 0.014], [0.07, 0.006, 0]], [0.006, 0.01, 0.006]), INK, { at: [at[0], drop - 0.052, at[2] + 0.034], turn, shine: 0, line: 0 });

    // Eyebrows do most of the acting. Under a hat there is only room for angry ones.
    if (covered && face !== 'angry') continue;
    const tilt = { angry: 21, cool: 7, grin: 5, happy: -5, sleepy: -11, surprised: -8 }[face] * side;
    const lift = covered ? 0.045 : { angry: 0.076, cool: 0.096, grin: 0.112, happy: 0.116, sleepy: 0.1, surprised: 0.142 }[face];
    put(sweep([[side * -0.064, -0.01, 0.014], [0, 0.009, 0.012], [side * 0.066, -0.008, -0.012]], [0.02, 0.0225, 0.011], 0.8), brows, { at: [at[0], at[1] + lift, at[2] + 0.014], turn: [0, side * 16, tilt], shine: 0.1, line: 0.4 });
  }

  const mouth = onFace(0, -0.44);
  const [, my, mz] = mouth;
  const dark = '#4a1526';
  const line = (path: Triple[], radii = [0.007, 0.0135, 0.007]) => put(sweep(path, radii), INK, { line: 0, at: [0, my, mz], turn: [14, 0, 0], shine: 0, shade: 0 });
  switch (face) {
    case 'grin':
      put(block(0.192, 0.078, 0.034, 0.034), INK, { line: 0, at: [0, my, mz - 0.004], turn: [15, 0, 0], shine: 0 });
      put(block(0.17, 0.056, 0.034, 0.024), '#ffffff', { line: 0, at: [0, my + 0.001, mz + 0.003], turn: [15, 0, 0], shine: 0.6, shade: 0.06 });
      for (const x of [-0.042, 0, 0.042]) put(block(0.0045, 0.054, 0.034, 0.002), '#b9b4c9', { line: 0, at: [x, my + 0.001, mz + 0.0045], turn: [15, 0, 0], shine: 0 });
      break;
    case 'surprised':
      put(ball(0.05), INK, { line: 0, at: mouth, size: [0.86, 1.15, 0.4], shine: 0 });
      put(ball(0.041), dark, { line: 0, at: [0, my, mz + 0.006], size: [0.86, 1.15, 0.4], shine: 0 });
      break;
    case 'angry':
      line([[-0.07, -0.03, -0.006], [-0.03, 0.004, 0.01], [0.03, 0.004, 0.01], [0.07, -0.03, -0.006]], [0.008, 0.014, 0.014, 0.008]);
      break;
    case 'sleepy':
      line([[-0.045, 0, 0.002], [0, -0.006, 0.01], [0.045, 0.004, 0.002]], [0.006, 0.011, 0.006]);
      break;
    case 'cool':
      line([[-0.055, -0.004, 0.002], [0.01, -0.012, 0.01], [0.062, 0.018, -0.002]], [0.007, 0.0125, 0.009]);
      put(ball(0.012), darker(look.skin, 0.2), { line: 0, at: [0.077, my + 0.024, mz - 0.024], shine: 0 });
      break;
    default: {
      // A big open smile with teeth and a tongue.
      const smile = (size: number) => bend(ball(size, 18), (p) => p.set(p.x * 1.18, p.y > 0 ? p.y * 0.16 : p.y * 0.86, p.z * 0.34));
      put(smile(0.08), INK, { line: 0, at: [0, my + 0.022, mz + 0.002], turn: [13, 0, 0], shine: 0, shade: 0 });
      put(smile(0.069), dark, { line: 0, at: [0, my + 0.018, mz + 0.0085], turn: [13, 0, 0], shine: 0, shade: 0 });
      put(ball(0.04), '#ff6f7d', { line: 0, at: [0, my - 0.022, mz + 0.0135], size: [1, 0.55, 0.45], turn: [13, 0, 0], shine: 0.4 });
      put(block(0.118, 0.02, 0.022, 0.008), '#ffffff', { line: 0, at: [0, my + 0.011, mz + 0.0205], turn: [13, 0, 0], shine: 0.5, shade: 0 });
    }
  }

  const extras = look.extras ?? [];
  if (extras.includes('blush')) {
    for (const side of [-1, 1]) put(ball(0.052), mix(look.skin, '#ff4d6a', 0.42), { at: onFace(side * 0.6, -0.2, 0.968), turn: [0, side * 37, 0], size: [1, 0.66, 0.4], shine: 0.1, shade: 0, line: 0 });
  }
  if (extras.includes('freckles')) {
    for (const [x, y] of [[0.36, -0.24], [0.5, -0.17], [0.55, -0.31], [0.43, -0.34]]) {
      for (const side of [-1, 1]) put(ball(0.0145), darker(mix(look.skin, '#c05a20', 0.35), 0.18), { at: onFace(side * x, y, 0.998), shine: 0, shade: 0, line: 0 });
    }
  }
  if (extras.includes('earrings')) {
    for (const side of [-1, 1]) put(ring(0.036, 0.011), '#ffd23f', { at: [side * R * 1.12, -0.105, 0], turn: [0, 90, 0], shine: 1 });
  }
}

function buildHair(style: HairStyle, color: ColorRepresentation, covered: boolean, put: Put): void {
  const shade = darker(color, 0.12);
  const glow = mix(color, '#ffffff', 0.035);
  const GLOSS = 0.42;
  /** The base: hair over the skull, lower in the neck and with a free forehead. */
  const cap = (thick: number, front = 0.42, sides = -0.22) =>
    put(
      shell(R * thick, (x, y, z) => {
        const line = sides - 0.28 * ease(-0.1, -0.5, z) + (front - sides) * ease(0.12, 0.42, z);
        return y - line + 0.1 * Math.abs(x) * ease(0.3, 0.6, z);
      }),
      color,
      { size: [1.05, 1.02, 1.02], shine: GLOSS, shade: 0.24 },
    );
  /** Round tufts, skipped where a hat would be. */
  const tuft = (x: number, y: number, z: number, size: number, tint: ColorRepresentation = color) => {
    if (!covered || y < 0.18) put(ball(size), tint, { at: [x * R, y * R, z * R], shine: 0.22, shade: 0.3 });
  };
  /** A lock of hair along some points around the head (1 is the skull). */
  const lock = (path: Triple[], thick: number, tint: ColorRepresentation = color, flat = 0.6, bone?: number, tip = 0.12) =>
    put(
      sweep(path.map(([x, y, z]): Triple => [x * R, y * R, z * R]), path.map((_, i) => thick * [0.75, 1, 0.9, 0.62][Math.min(3, i)] * (i === path.length - 1 ? tip / 0.62 : 1)), flat),
      tint,
      { shine: GLOSS, shade: 0.2 },
      bone,
    );

  switch (style) {
    case 'buzz':
      cap(1.03, 0.45);
      return;

    case 'short':
      cap(1.07);
      if (covered) return;
      // A fringe that is combed to the side.
      for (const [i, x] of [-0.62, -0.34, -0.04, 0.27, 0.56].entries()) {
        lock([[x - 0.1, 0.98 - Math.abs(x) * 0.42, 0.18], [x, 1.02 - Math.abs(x) * 0.42, 0.56], [x + 0.13, 0.66 - Math.abs(x) * 0.14, 0.9 - Math.abs(x) * 0.22]], 0.085, i % 2 ? shade : color, 0.62);
      }
      lock([[-0.3, 1.02, -0.5], [-0.05, 1.16, -0.05], [0.2, 1.1, 0.4]], 0.09, glow, 0.6);
      lock([[0.25, 0.98, -0.5], [0.35, 1.08, -0.05], [0.5, 0.98, 0.35]], 0.08, shade, 0.6);
      return;

    case 'spiky':
      cap(1.05);
      if (covered) return;
      for (const [row, z] of [0.52, 0.12, -0.32, -0.7].entries()) {
        const count = row === 3 ? 3 : 4 + (row % 2);
        for (let i = 0; i < count; i++) {
          const x = (i / (count - 1) - 0.5) * (row === 3 ? 0.9 : 1.35);
          const y = 0.94 - Math.abs(x) * 0.36 - (row === 3 ? 0.26 : row === 0 ? 0.1 : 0);
          const up = row === 0 ? 0.5 : 0.52;
          lock([[x * 0.92, y - 0.16, z], [x * 1.12, y + up * 0.55, z + 0.1], [x * 1.42, y + up, z + 0.02 - row * 0.12]], 0.086, (i + row) % 2 ? shade : color, 0.85, undefined, 0.05);
        }
      }
      return;

    case 'curly':
      cap(1.05, 0.5);
      for (let ringIndex = 0; ringIndex < 3; ringIndex++) {
        const y = [0.88, 0.52, 0.1][ringIndex];
        const count = [6, 11, 11][ringIndex];
        const reach = [0.48, 0.88, 1.02][ringIndex];
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2 + ringIndex * 0.5;
          const z = Math.cos(angle) * reach;
          if (ringIndex === 2 && z > 0.42) continue; // keep the face free
          tuft(Math.sin(angle) * reach, y + (z > 0.5 ? 0.14 : 0), z, 0.09 + (i % 3) * 0.008, [color, shade, glow][i % 3]);
        }
      }
      tuft(0, 1.04, 0, 0.1);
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
          const angle = ((i + 0.5) / count) * Math.PI * 2;
          const z = Math.cos(angle) * reach;
          if (y < 0.5 && z > 0.3) continue;
          tuft(Math.sin(angle) * reach, y + (z > 0.5 ? 0.17 : 0), z - 0.18, 0.14, i % 2 ? shade : color);
        }
      }
      return;

    case 'side':
      cap(1.06, 0.46);
      if (covered) return;
      // One big wave over the forehead.
      lock([[-0.72, 0.72, 0.1], [-0.35, 1.18, 0.42], [0.3, 1.12, 0.66], [0.86, 0.6, 0.56]], 0.135, color, 0.62, undefined, 0.2);
      lock([[-0.66, 0.6, 0.36], [-0.3, 0.94, 0.72], [0.26, 0.86, 0.86], [0.74, 0.46, 0.72]], 0.09, glow, 0.6);
      lock([[-0.5, 0.92, -0.42], [0, 1.2, -0.1], [0.62, 0.98, 0.1]], 0.12, shade, 0.6, undefined, 0.3);
      lock([[-0.3, 0.86, -0.75], [0.1, 1.1, -0.45], [0.6, 0.9, -0.3]], 0.11, color, 0.6, undefined, 0.3);
      return;

    case 'long':
      cap(1.08, 0.45, -0.5);
      for (const [i, x] of [-0.62, -0.22, 0.22, 0.62].entries()) {
        lock([[x, 0.2, -0.3 - Math.abs(0.62 - Math.abs(x)) * 0.4], [x * 1.2, -0.6, -0.42 + Math.abs(x) * 0.15], [x * 1.12, -1.3, -0.3 + Math.abs(x) * 0.1], [x * 0.9, -1.85, -0.3]], 0.115, i % 2 ? shade : color, 0.7, Bone.Tail);
      }
      for (const side of [-1, 1]) {
        lock([[side * 0.7, 0.62, 0.52], [side * 1.06, 0.1, 0.34], [side * 1.08, -0.6, 0.28], [side * 0.92, -1.25, 0.34]], 0.075, side > 0 ? glow : color, 0.7);
        if (!covered) lock([[side * 0.04, 1.06, 0.1], [side * 0.36, 0.98, 0.62], [side * 0.82, 0.42, 0.66]], 0.095, side > 0 ? color : shade, 0.6);
      }
      return;

    case 'ponytail':
      cap(1.06, 0.48);
      put(ring(0.05, 0.026), '#ff5a6e', { at: [0, R * 0.34, -R * 1.1], turn: [14, 0, 0], shine: 0.3 });
      lock([[0, 0.34, -1.05], [0.04, 0.42, -1.5], [0.02, -0.25, -1.86], [-0.06, -1.05, -1.6]], 0.13, color, 0.85, Bone.Tail);
      lock([[0, 0.36, -1.1], [0.16, 0.3, -1.52], [0.2, -0.3, -1.72], [0.12, -0.85, -1.62]], 0.075, shade, 0.85, Bone.Tail);
      if (!covered) {
        lock([[-0.4, 0.86, 0.42], [0.05, 1.04, 0.48], [0.56, 0.72, 0.62]], 0.08, glow, 0.6);
        lock([[0.62, 0.62, 0.58], [0.86, 0.3, 0.56], [0.9, -0.12, 0.5]], 0.042, color, 0.7);
      }
      return;

    case 'bun': {
      cap(1.06, 0.48);
      const at: Triple = covered ? [0, -R * 0.1, -R * 1.12] : [0, R * 1.14, -R * 0.42];
      put(ball(0.128), color, { at, size: [1.06, 0.92, 1.06], shine: GLOSS });
      put(ring(0.086, 0.045), shade, { at: [at[0], at[1] - 0.035, at[2]], turn: [covered ? 0 : 68, 0, 0], shine: GLOSS });
      if (!covered) for (const side of [-1, 1]) lock([[side * 0.1, 1.0, 0.2], [side * 0.5, 0.88, 0.58], [side * 0.86, 0.3, 0.52]], 0.07, side > 0 ? glow : shade, 0.6);
      return;
    }

    case 'mohawk':
      cap(1.02, 0.5);
      if (covered) return;
      for (let i = 0; i < 9; i++) {
        const a = ((i / 8) * 165 - 58) * (Math.PI / 180);
        const tall = 1.62 + Math.sin((i / 8) * Math.PI) * 0.18;
        const spot = (reach: number, shift: number): Triple => [0, Math.cos(a - shift) * reach, -Math.sin(a - shift) * reach];
        lock([spot(0.9, 0), spot(1.3, 0.02), spot(tall, 0.16)], 0.1, i % 2 ? shade : color, 0.62, undefined, 0.06);
      }
      return;

    case 'bald on top':
      put(shell(R * 1.08, (_x, y, z) => Math.min(y + 0.4, 0.36 - y, 0.22 - z)), color, { size: [1.05, 1, 1.02], shine: GLOSS });
      for (const side of [-1, 1]) lock([[side * 1.02, 0.34, -0.1], [side * 1.16, 0.16, 0], [side * 1.1, -0.14, 0.16]], 0.06, shade, 0.7);
      return;
  }
}

function buildBeard(body: Body, put: Put): void {
  const { beard, hair, skin } = body.look;
  if (!beard) return;
  const color = beard.color ?? hair?.color ?? '#4a3020';
  /** From ear to ear over the chin, with a gap for the mouth. */
  const jaw = (thick: number, tint: ColorRepresentation, shine = 0.2, long = 0) =>
    put(
      bend(
        shell(
          R * thick,
          (x, y, z) => {
            const side = 0.06 - 0.3 * ease(0.75, 0.35, Math.abs(x)) * ease(0.2, 0.5, z) - y;
            const mouth = z > 0.4 ? Math.hypot(x / 0.35, (y + 0.44) / 0.17) - 1 : 1;
            return Math.min(z + 0.05, side, mouth * 0.3);
          },
          40,
        ),
        (p) => {
          cheeks(p);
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
      jaw(1.008, mix(skin, color, 0.42), 0.1);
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

function buildGlasses(body: Body, put: Put): void {
  const { glasses } = body.look;
  if (!glasses) return;
  const frame = glasses.color ?? '#222233';
  const y = R * 0.1;
  const z = R * 1.02;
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
