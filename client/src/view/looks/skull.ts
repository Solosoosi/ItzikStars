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
export const EYE_X = 0.36;
export const EYE_Y = 0.1;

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
    const { x, y, z } = d;
    const [low, up, front] = [max(0, -y), max(0, y), max(0, z)];
    const side = abs(x);
    // A face gets narrower towards the chin. A strong jaw stays wide for longer.
    const narrow = 1 - ease(0.1, 1, low) * (0.3 - jaw * 0.2) + hill((low - 0.55) / 0.2, 0) * (0.045 + jaw * 0.12);
    let px = x * (0.915 + up * 0.03 - long * 0.05) * (1 + broad * 0.16) * narrow;
    let py = y * (1.04 + long * 0.12) - ease(0.2, 0.95, low) * (0.09 + long * 0.12) * front;
    let pz = z * (z < 0 ? 1.06 : 0.985);
    // The jaw runs up to the ears, and the neck side is small.
    const behind = 1 - ease(-0.1, 0.6, z);
    py += low * low * behind * 0.3;
    if (z < 0) pz *= 1 - ease(0.05, 0.8, low) * 0.22;
    // The chin comes forward, the neck side stays back.
    pz += front * ease(0.15, 0.9, low) * 0.3;
    pz += hill(x / (0.3 - chin * 0.09), (y + 0.84) / 0.16) * front * (0.07 + chin * 0.1);
    // Flat between the temples.
    pz -= front ** 6 * 0.03;
    // Cheeks.
    const cheek = hill((side - 0.5) / 0.2, (y + 0.2) / 0.17) * front * (0.045 + cheeks * 0.075);
    px += Math.sign(x) * cheek * 0.75;
    pz += cheek * 0.7;
    if (features && z > 0) {
      // Eyes lie deeper, brows stick out.
      pz -= hill((side - eyeX) / 0.17, (y - EYE_Y) / 0.12) * 0.075;
      pz += hill((side - 0.33) / 0.24, (y - 0.33) / 0.075) * 0.035;
      // The nose: a narrow bridge between the eyes, a round tip and two sides.
      const down = ease(0.22, -0.12, y) * ease(-0.27, -0.17, y);
      const wide = 0.066 + down * (0.028 + noseWide * 0.034);
      const ridge = exp(-((x / wide) ** 2));
      const tip = hill(x / (0.092 + noseWide * 0.045), (y + 0.135) / (0.078 + max(0, noseWide) * 0.016));
      pz += ridge * down * (0.115 + nose * 0.09) + tip * (0.085 + nose * 0.09);
      pz += hill((side - 0.098 - noseWide * 0.045) / 0.05, (y + 0.17) / 0.045) * (0.05 + noseWide * 0.03 + nose * 0.02);
      py -= tip * (0.012 + nose * 0.05);
      // Under the lower lip, and the corners of the mouth.
      pz -= hill(x / 0.26, (y + 0.62) / 0.05) * 0.025;
    }
    if (out) {
      const lift = out / max(0.4, sqrt(x * x + y * y + z * z));
      px += x * lift;
      py += y * lift;
      pz += z * lift;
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

/** The skin of the head, with warm cheeks and nose and a bit of shadow painted on. */
export function skinOf(look: Look, skull: Skull): BufferGeometry {
  const skin = new Color(look.skin);
  const warm = mix(skin, '#ff5a45', 0.4);
  const shadow = darker(mix(skin, '#c0392b', 0.12), 0.26);
  const blush = look.extras?.includes('blush') ? 1 : 0.42;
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
    // Anger goes to the head.
    const hot = look.extras?.includes('steam') ? 0.42 * ease(-0.7, 0.15, y) * front : 0;
    const side = abs(x);
    const red = (hill((side - 0.5) / 0.19, (y + 0.17) / 0.14) * blush + hill(x / 0.13, (y + 0.15) / 0.09) * 0.5) * front;
    const dark = max(ease(-0.55, -1, y) * 0.75, hill((side - skull.eyeX) / 0.21, (y - EYE_Y) / 0.13) * 0.32 * front, hill(x / 0.22, (y + 0.25) / 0.028) * 0.34 * front, hill(x / 0.2, (y + 0.63) / 0.05) * 0.24 * front);
    return skin.clone().lerp(warm, min(1, red + hot)).lerp(shadow, dark).multiplyScalar(1.03);
  });
}
