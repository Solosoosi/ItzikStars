// The shape of a head: one smooth surface with a jaw, a nose, cheeks and sockets for the
// eyes. Everybody gets their own from the numbers in `look.head`. Hair, eyebrows, mouths
// and beards are laid on this surface, so they fit every face.

import { type BufferGeometry, Color, Vector3 } from 'three';
import type { Look } from '../../../../shared/brawlers/types.ts';
import { darker, ease, mix, paint, sheet, steps } from '../sculpt.ts';
import { HEAD } from './parts.ts';

const R = HEAD;
const { abs, exp, max, min, sqrt } = Math;
/** A soft hill around a spot. */
const hill = (dx: number, dy: number): number => exp(-dx * dx - dy * dy);

/** Where the middle of an eye is: how far to the side and how far up, on a ball of size 1. */
export const EYE_X = 0.325;
export const EYE_Y = 0.05;

export interface Skull {
  /** How far to the side the eyes are. */
  eyeX: number;
  /** The spot on the head in a direction (length 1), lifted off the skin by `out` head sizes. */
  at(direction: Vector3, out?: number): Vector3;
  /** The same without a nose, brows and sockets. For hair. */
  bare(direction: Vector3, out?: number): Vector3;
  /** A spot on the face: `x` and `y` are how far right and up, -1 to 1. */
  face(x: number, y: number, out?: number): Vector3;
}

export function skullOf(look: Look): Skull {
  const { wide: broad = 0, long = 0, jaw = 0, chin = 0, cheeks = 0, nose = 0, noseWide = 0, apart = 0 } = look.head ?? {};
  const eyeX = EYE_X * (1 + apart * 0.2);

  const shape = (d: Vector3, out: number, features: boolean): Vector3 => {
    // A ball above, and fuller around the jaw.
    const p = 2.2 + ease(0.2, -0.5, d.y) * (0.5 + jaw * 0.45);
    const box = (abs(d.x) ** p + abs(d.y) ** p + abs(d.z) ** p) ** (-1 / p);
    const [x, y, z] = [d.x * box, d.y * box, d.z * box];
    const [low, up, front] = [max(0, -y), max(0, y), max(0, z)];
    const behind = 1 - ease(-0.15, 0.55, z);
    const side = abs(x);
    // Widest at the ears, then the cheeks, the corner of the jaw and the chin.
    const narrow =
      1 - up * up * 0.05 + hill((low - 0.22) / 0.24, 0) * (0.015 + cheeks * 0.05) - ease(0.12, 0.95, low) * (0.27 - jaw * 0.14);
    let px = x * (0.905 - long * 0.05) * (1 + broad * 0.15) * narrow;
    let py = y * (y > 0 ? 1 : 1.03 + long * 0.13) - ease(0.25, 1, low) * front * (0.08 + long * 0.08);
    let pz = z * (z < 0 ? 1.05 : 0.94);
    // Under the jaw it goes up to the neck.
    py += low * low * behind * 0.3;
    if (z < 0) pz *= 1 - ease(0.15, 0.9, low) * 0.2;
    // The forehead leans back, the chin comes forward.
    pz += front * (ease(0.1, 0.95, low) * (0.07 + chin * 0.08) - up * up * 0.1);
    pz += hill(x / (0.34 - chin * 0.09), (y + 0.86) / 0.2) * front * (0.05 + chin * 0.08);
    if (features && z > 0) {
      // A strong edge over the eyes, and a nose like a wedge.
      pz += hill((side - 0.34) / 0.28, (y - 0.4) / 0.1) * 0.035 - hill((side - eyeX) / 0.2, (y - EYE_Y) / 0.2) * 0.02;
      const down = ease(0.3, -0.2, y) * ease(-0.33, -0.25, y);
      pz += exp(-((x / (0.085 + down * 0.03)) ** 2)) * down * (0.13 + nose * 0.09);
      // The tip is a ball, with a nostril on both sides. Flat from below.
      const tip = (y + 0.19) / (y < -0.19 ? 0.062 : 0.1);
      pz += hill(x / (0.125 + noseWide * 0.035), tip) * (0.075 + nose * 0.055);
      pz += hill((side - 0.115 - noseWide * 0.03) / 0.062, (y + 0.215) / 0.055) * (0.05 + noseWide * 0.025);
      py -= hill(x / 0.13, tip) * nose * 0.045;
    }
    if (out) {
      px += d.x * out;
      py += d.y * out;
      pz += d.z * out;
    }
    return new Vector3(px * R, py * R, pz * R);
  };

  return {
    eyeX,
    at: (d, out = 0) => shape(d, out, true),
    bare: (d, out = 0) => shape(d, out, false),
    face: (x, y, out = 0) => shape(new Vector3(x, y, sqrt(max(0, 1 - x * x - y * y))), out, true),
  };
}

const BLACK_PAINT = new Color('#1a1820');

/** The skin of the head, with warm cheeks and nose and a bit of shadow painted on. */
export function skinOf(look: Look, skull: Skull): BufferGeometry {
  const skin = new Color(look.skin);
  const warm = mix(skin, '#ff4a35', 0.42);
  const shadow = darker(mix(skin, '#b0301f', 0.3), 0.2);
  const blush = look.extras?.includes('blush') ? 0.75 : 0.16;
  const painted = look.extras?.includes('face paint');
  const stubble = look.beard?.style === 'stubble' ? mix(skin, look.beard.color ?? look.hair?.color ?? '#4a3020', 0.62) : null;
  const direction = (u: number, v: number): Vector3 => {
    // More points on the face than on the back of the head, where the hair is.
    const s = u * 2 - 1;
    const around = Math.sign(s) * abs(s) ** 1.7 * Math.PI;
    const h = v * 2 - 1;
    const height = -0.07 + (Math.sign(h) * abs(h) ** 1.35 - 0) * Math.PI * 0.5;
    const flat = Math.cos(min(1.5707, max(-1.5707, height)));
    return new Vector3(Math.sin(around) * flat, Math.sin(min(1.5707, max(-1.5707, height))), Math.cos(around) * flat);
  };
  const [columns, rows] = [steps(56), steps(44)];
  const directions: Vector3[] = [];
  const shape = sheet(columns, rows, (u, v) => {
    const d = direction(u, v);
    directions.push(d);
    return skull.at(d);
  }, true);
  return paint(shape, (_, i) => {
    const { x, y, z } = directions[i];
    const front = ease(0.1, 0.5, z);
    const side = abs(x);
    const red = (hill((side - 0.56) / 0.2, (y + 0.2) / 0.13) * blush + hill(x / 0.14, (y + 0.15) / 0.1) * 0.55) * front;
    // Painted shadows: under the chin, the nose and the hair.
    const dark = max(ease(-0.62, -0.84, y) * 0.75, hill(x / 0.2, (y + 0.34) / 0.04) * 0.55 * front, hill(x / 0.2, (y + 0.72) / 0.05) * 0.3 * front, ease(0.4, 0.6, y) * 0.45, hill((side - EYE_X) / 0.26, (y - EYE_Y - 0.2) / 0.1) * 0.3 * front);
    const tint = skin.clone().lerp(warm, min(1, red) * (painted ? 0.15 : 1)).lerp(shadow, dark).multiplyScalar(1.03);
    if (stubble) {
      // Grows down from the ears, along the jaw and over the chin, and a bit under the nose.
      const edge = -0.6 + 0.68 * ease(0.3, 0.92, side);
      const jaw = ease(edge + 0.13, edge - 0.13, y) * ease(-0.2, 0.05, z);
      tint.lerp(stubble, max(jaw * 0.72, hill(x / 0.26, (y + 0.33) / 0.05) * 0.42 * front) * (1 - hill(x / 0.3, (y + 0.47) / 0.1)));
    }
    if (!painted) return tint;
    // Black all around the eyes, with a line that runs down from them.
    const eye = max(hill((side - EYE_X) / 0.3, (y - EYE_Y) / 0.27), hill((side - EYE_X) / 0.06, (y - EYE_Y + 0.3) / 0.24));
    return tint.lerp(BLACK_PAINT, ease(0.25, 0.55, eye) * front);
  });
}
