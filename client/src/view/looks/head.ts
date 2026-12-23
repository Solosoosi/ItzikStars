// Faces, hair, beards and glasses. Everything is placed around the middle of the head.

import type { ColorRepresentation } from 'three';
import type { HairStyle, HatStyle } from '../../../../shared/brawlers/types.ts';
import { ball, block, cone, darker, ease, lighter, mix, pill, type Placement, ring, shell } from '../sculpt.ts';
import { Bone, type Body, HEAD } from './parts.ts';
import { buildHat } from './hats.ts';

const R = HEAD;
/** Hats that leave no room for hair on top. */
const COVERS: HatStyle[] = ['cap', 'backwards cap', 'beanie', 'bucket', 'chef', 'helmet', 'cowboy'];

export function buildHead(body: Body): void {
  const { look, model } = body;
  const skin = look.skin;
  const put = (shape: Parameters<typeof model.add>[1], color: ColorRepresentation, place: Placement = {}) => {
    const [x, y, z] = place.at ?? [0, 0, 0];
    model.add(Bone.Head, shape, color, { ...place, at: [x, y + R * 0.92, z] });
  };

  put(ball(R, 22), skin, { size: [1.04, 1, 0.98] });
  for (const side of [-1, 1]) {
    put(ball(0.065, 10), darker(skin, 0.06), { at: [side * R * 1.02, -0.02, 0], size: [0.6, 1, 0.9] });
  }
  put(ball(0.042, 10), darker(skin, 0.1), { at: [0, -0.035, R * 1.0], size: [1, 0.85, 0.9] });
  const covered = look.hat !== undefined && COVERS.includes(look.hat.style);
  buildFace(body, covered, put);
  if (look.hair) buildHair(look.hair.style, look.hair.color, covered, put);
  buildBeard(body, put);
  buildGlasses(body, put);
  if (look.hat) buildHat(look.hat, look.hair && !covered ? (BULK[look.hair.style] ?? 1.1) : 1.1, put);
}

/** How far some hair sticks out, so headphones and headbands go around it. */
const BULK: Partial<Record<HairStyle, number>> = { afro: 1.46, curly: 1.24, long: 1.12 };

export type Put = (shape: Parameters<Body['model']['add']>[1], color: ColorRepresentation, place?: Placement) => void;

/** A spot on the front of the head. `x` and `y` are how far right and up, -1 to 1. */
function onFace(x: number, y: number, out = 1): [number, number, number] {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  return [x * R * 1.04 * out, y * R * out, z * R * 0.98 * out];
}

function buildFace(body: Body, covered: boolean, put: Put): void {
  const { look } = body;
  const face = look.face ?? 'happy';
  const ink = '#241a2e';
  const brows = look.hair ? darker(look.hair.color, 0.25) : darker(look.skin, 0.55);

  for (const side of [-1, 1]) {
    const at = onFace(side * 0.36, 0.1);
    const turn: [number, number, number] = [-6, side * 21, 0];
    const wide = face === 'surprised' ? 1.18 : 1;
    const open = face === 'sleepy' ? 0.5 : face === 'cool' ? 0.72 : wide;
    put(ball(0.074, 12), '#ffffff', { at, turn, size: [0.92 * wide, 1.12 * open, 0.5] });
    put(ball(0.044, 10), look.eyes ?? ink, {
      at: [at[0] * 0.95, at[1] + (face === 'sleepy' ? -0.012 : 0.004), at[2] + 0.03],
      turn,
      size: [0.95, 1.15 * Math.min(1, open + 0.1), 0.5],
    });
    put(ball(0.014, 6), '#ffffff', { at: [at[0] * 0.95 + 0.014, at[1] + 0.022, at[2] + 0.052] });
    if (face === 'sleepy' || face === 'cool') {
      // A heavy eyelid.
      put(ball(0.079, 12), darker(look.skin, 0.05), { at: [at[0], at[1] + 0.045, at[2] - 0.004], turn, size: [1, 0.62, 0.55] });
    }
    // Eyebrows do most of the acting. Under a hat there is only room for angry ones.
    if (covered && face !== 'angry') continue;
    const tilt = { angry: -20, cool: -7, grin: -6, happy: 7, sleepy: 10, surprised: 9 }[face] * side;
    const lift = covered ? 0.045 : { angry: 0.075, cool: 0.09, grin: 0.11, happy: 0.115, sleepy: 0.095, surprised: 0.145 }[face];
    put(block(0.115, 0.034, 0.035, 0.016), brows, { at: [at[0], at[1] + lift, at[2] + 0.012], turn: [0, side * 18, tilt] });
  }

  const mouth = onFace(0, -0.43, 1.0);
  switch (face) {
    case 'grin':
      put(block(0.17, 0.062, 0.03, 0.028), ink, { at: mouth, turn: [16, 0, 0] });
      put(block(0.145, 0.036, 0.03, 0.012), '#ffffff', { at: [0, mouth[1] + 0.006, mouth[2] + 0.006], turn: [16, 0, 0] });
      break;
    case 'surprised':
      put(ball(0.042, 10), ink, { at: mouth, size: [0.9, 1.15, 0.5] });
      break;
    case 'angry':
      put(ring(0.055, 0.013, 150, 16), ink, { at: [0, mouth[1] - 0.045, mouth[2] + 0.004], turn: [14, 0, 15] });
      break;
    case 'sleepy':
      put(block(0.08, 0.02, 0.02, 0.01), ink, { at: mouth, turn: [14, 0, 0] });
      break;
    case 'cool':
      put(ring(0.06, 0.012, 95, 14), ink, { at: [0.015, mouth[1] + 0.045, mouth[2] + 0.004], turn: [14, 0, 236] });
      break;
    default:
      put(ring(0.062, 0.014, 160, 16), ink, { at: [0, mouth[1] + 0.035, mouth[2] + 0.004], turn: [14, 0, 190] });
  }

  const extras = look.extras ?? [];
  if (extras.includes('blush')) {
    for (const side of [-1, 1]) put(ball(0.045, 8), mix(look.skin, '#ff5a6e', 0.45), { at: onFace(side * 0.58, -0.2, 0.97), turn: [0, side * 35, 0], size: [1, 0.7, 0.4] });
  }
  if (extras.includes('freckles')) {
    for (const [x, y] of [[0.36, -0.24], [0.52, -0.17], [0.56, -0.33]]) {
      for (const side of [-1, 1]) put(ball(0.021, 8), darker(look.skin, 0.38), { at: onFace(side * x, y, 0.985) });
    }
  }
  if (extras.includes('earrings')) {
    for (const side of [-1, 1]) put(ring(0.036, 0.011, 360, 12), '#ffd23f', { at: [side * R * 1.12, -0.105, 0], turn: [0, 90, 0] });
  }
}

function buildHair(style: HairStyle, color: ColorRepresentation, covered: boolean, put: Put): void {
  const shade = darker(color, 0.12);
  /** The base: hair over the skull, lower in the neck and with a free forehead. */
  const cap = (thick: number, front = 0.42, sides = -0.22) =>
    put(
      shell(R * thick, (x, y, z) => {
        const line = sides - 0.28 * ease(-0.1, -0.5, z) + (front - sides) * ease(0.12, 0.42, z);
        return y - line + 0.1 * Math.abs(x) * ease(0.3, 0.6, z);
      }),
      color,
      { size: [1.05, 1.02, 1.02] },
    );
  /** Round tufts, skipped where a hat would be. */
  const tuft = (x: number, y: number, z: number, size: number, tint = color) => {
    if (!covered || y < 0.18) put(ball(size, 9), tint, { at: [x * R, y * R, z * R] });
  };

  switch (style) {
    case 'buzz':
      cap(1.025, 0.45);
      return;

    case 'short':
      cap(1.09);
      if (!covered) {
        for (const [x, y, z, s] of [[-0.45, 0.72, 0.6, 0.1], [-0.1, 0.82, 0.62, 0.11], [0.28, 0.8, 0.58, 0.1], [0.58, 0.62, 0.5, 0.085]]) tuft(x, y, z, s);
      }
      return;

    case 'spiky':
      cap(1.06);
      if (!covered) {
        const rows = [[0.5, 5, 0.72], [0.0, 5, 0.86], [-0.5, 5, 0.72]];
        for (const [z, count, height] of rows) {
          for (let i = 0; i < count; i++) {
            const x = (i / (count - 1) - 0.5) * 1.35;
            const y = height - Math.abs(x) * 0.35;
            put(cone(0.085, 0.24, 7), i % 2 ? shade : color, {
              at: [x * R, y * R * 1.12, z * R],
              turn: [z * 42, 0, -x * 55],
            });
          }
        }
      }
      return;

    case 'curly':
      cap(1.05, 0.5);
      for (let ringIndex = 0; ringIndex < 3; ringIndex++) {
        const y = [0.86, 0.52, 0.12][ringIndex];
        const count = [5, 9, 9][ringIndex];
        const reach = [0.45, 0.86, 1.02][ringIndex];
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2 + ringIndex * 0.5;
          const z = Math.cos(angle) * reach;
          if (ringIndex === 2 && z > 0.45) continue; // keep the face free
          tuft(Math.sin(angle) * reach, y + (z > 0.5 ? 0.12 : 0), z, 0.098, i % 2 ? shade : color);
        }
      }
      tuft(0, 1.02, 0, 0.1);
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
      put(shell(R * 1.34, (_x, y, z) => y + 0.55 - 0.9 * ease(0.2, 0.55, z), 26), color, { at: [0, 0.06, -0.06] });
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
      cap(1.08, 0.46);
      if (!covered) {
        put(ball(0.2, 12), color, { at: [-0.05, R * 0.92, R * 0.42], size: [1.35, 0.5, 0.95], turn: [18, 0, 14] });
        put(ball(0.13, 12), shade, { at: [0.2, R * 0.72, R * 0.52], size: [0.9, 0.55, 0.9], turn: [20, 0, -28] });
      }
      return;

    case 'long':
      cap(1.09, 0.45, -0.5);
      put(ball(0.27, 14), color, { at: [0, -R * 0.75, -R * 0.62], size: [1.12, 1.45, 0.58] });
      for (const side of [-1, 1]) {
        put(pill(0.07, 0.3, 8), shade, { at: [side * R * 0.98, -R * 0.55, R * 0.12], turn: [0, 0, side * 5] });
      }
      if (!covered) for (const side of [-1, 1]) put(ball(0.14, 10), color, { at: [side * 0.12, R * 0.78, R * 0.52], size: [1.1, 0.5, 0.8], turn: [25, 0, side * -22] });
      return;

    case 'ponytail':
      cap(1.07, 0.48);
      put(ring(0.06, 0.026, 360, 12), '#ff5a6e', { at: [0, R * 0.32, -R * 1.12], turn: [20, 0, 0] });
      put(ball(0.115, 12), color, { at: [0, R * 0.18, -R * 1.38], size: [1, 1.1, 1] });
      put(ball(0.1, 12), shade, { at: [0, -R * 0.2, -R * 1.55], size: [0.9, 1.4, 0.9], turn: [-12, 0, 0] });
      put(cone(0.075, 0.2, 8), color, { at: [0, -R * 0.72, -R * 1.5], turn: [188, 0, 0] });
      return;

    case 'bun':
      cap(1.07, 0.48);
      put(ball(0.135, 12), shade, { at: covered ? [0, -R * 0.1, -R * 1.12] : [0, R * 1.12, -R * 0.42] });
      return;

    case 'mohawk':
      cap(1.02, 0.5);
      if (!covered) {
        for (let i = 0; i < 7; i++) {
          const angle = ((i / 6) * 150 - 55) * (Math.PI / 180);
          put(cone(0.078, 0.25 - Math.abs(i - 2.5) * 0.018, 6), i % 2 ? shade : color, {
            at: [0, Math.cos(angle) * R * 1.22, -Math.sin(angle) * R * 1.22],
            turn: [(-angle * 180) / Math.PI, 0, 0],
            size: [0.62, 1, 1.15],
          });
        }
      }
      return;

    case 'bald on top':
      put(shell(R * 1.08, (_x, y, z) => Math.min(y + 0.4, 0.36 - y, 0.22 - z)), color, { size: [1.05, 1, 1.02] });
      return;
  }
}

function buildBeard(body: Body, put: Put): void {
  const { beard, hair, skin } = body.look;
  if (!beard) return;
  const color = beard.color ?? hair?.color ?? '#4a3020';
  /** From ear to ear over the chin, with a gap for the mouth. */
  const jaw = (thick: number, tint: ColorRepresentation) =>
    put(
      shell(
        R * thick,
        (x, y, z) => {
          const cheeks = 0.06 - 0.3 * ease(0.75, 0.35, Math.abs(x)) * ease(0.2, 0.5, z) - y;
          const mouth = z > 0.4 ? Math.hypot(x / 0.27, (y + 0.42) / 0.13) - 1 : 1;
          return Math.min(z + 0.05, cheeks, mouth * 0.3);
        },
        36,
      ),
      tint,
      { size: [1.05, 1.03, 1.02] },
    );
  const mustache = () => {
    for (const side of [-1, 1]) {
      put(pill(0.034, 0.075, 8), color, { at: [side * 0.055, -R * 0.27, R * 1.0], turn: [0, 0, side * 68], size: [1, 1, 0.8] });
    }
  };
  switch (beard.style) {
    case 'stubble':
      jaw(1.012, mix(skin, color, 0.38));
      return;
    case 'mustache':
      mustache();
      return;
    case 'goatee':
      put(ball(0.075, 10), color, { at: [0, -R * 0.82, R * 0.68], size: [1, 1.05, 0.7] });
      mustache();
      return;
    case 'full':
      jaw(1.1, color);
      mustache();
      return;
    case 'long':
      jaw(1.1, color);
      mustache();
      put(cone(0.19, 0.42, 12), color, { at: [0, -R * 1.45, R * 0.62], turn: [172, 0, 0], size: [1, 1, 0.62] });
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
        put(ring(0.092, 0.014, 360, 20), frame, { at: [x, y, z], turn });
        break;
      case 'square':
        for (const [dx, dy, w, h] of [[0, 0.07, 0.19, 0.024], [0, -0.07, 0.19, 0.024], [0.09, 0, 0.024, 0.15], [-0.09, 0, 0.024, 0.15]]) {
          put(block(w, h, 0.026, 0.01), frame, { at: [x + dx, y + dy, z], turn });
        }
        break;
      case 'sunglasses':
        put(block(0.195, 0.135, 0.05, 0.04), frame, { at: [x, y, z], turn });
        put(block(0.05, 0.022, 0.05, 0.01), lighter(frame, 0.55), { at: [x - 0.035, y + 0.03, z + 0.008], turn: [0, side * 14, -25] });
        break;
      case 'goggles':
        put(ring(0.1, 0.03, 360, 20), frame, { at: [x, y, z], turn });
        put(ball(0.09, 12), '#a8ecff', { at: [x, y, z - 0.01], turn, size: [1, 1, 0.35] });
        break;
    }
    // The arm that goes to the ear.
    if (glasses.style !== 'goggles') {
      put(block(0.02, 0.022, 0.28, 0.008), frame, { at: [side * R * 0.99, y + 0.02, R * 0.42], turn: [0, side * 9, 0] });
    }
  }
  if (glasses.style === 'goggles') {
    put(shell(R * 1.12, (_x, h, d) => Math.min(0.13 - Math.abs(h - 0.1), 0.75 - d)), darker(frame, 0.35), { size: [1.05, 1, 1] });
  } else {
    put(block(0.07, 0.02, 0.025, 0.008), frame, { at: [0, y + 0.02, z + 0.012] });
  }
}
