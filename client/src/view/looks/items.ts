// What brawlers hold. Everything is drawn pointing forward (+z) with its handle at
// the middle, then put into the right hand.

import type { BufferGeometry, ColorRepresentation } from 'three';
import type { ItemStyle } from '../../../../shared/brawlers/types.ts';
import { ball, block, cone, darker, lighter, pill, type Placement, ring, Sculpture, tube } from '../sculpt.ts';
import { Bone, type Body } from './parts.ts';

/** How the arms behave: aiming with both hands, fists up, or holding something with one or both hands. */
export type Grip = 'aim' | 'fists' | 'hold' | 'carry';

export const gripOf = (item: ItemStyle | undefined): Grip => {
  if (item === 'blaster' || item === 'shotgun' || item === 'sniper') return 'aim';
  if (item === 'gloves' || item === 'none' || item === undefined) return 'fists';
  return item === 'speaker' || item === 'gamepad' || item === 'book' ? 'carry' : 'hold';
};

/** Where the left hand helps, seen from the right one. */
export const SECOND_HAND: Partial<Record<ItemStyle, [number, number, number]>> = {
  blaster: [0.05, 0.0, 0.14],
  shotgun: [0.03, -0.01, 0.25],
  sniper: [0.03, 0.0, 0.27],
  speaker: [0.2, 0.0, 0.14],
  gamepad: [0.2, 0.0, 0.0],
  book: [0.17, 0.03, 0.04],
};

export function buildItem(body: Body): void {
  const { item } = body.look;
  if (!item || item.style === 'none' || item.style === 'gloves') return;
  const color = item.color ?? '#5b6472';
  const accent = item.accent ?? darker(color, 0.3);
  const held = new Sculpture();
  const put = (shape: BufferGeometry, tint: ColorRepresentation, place?: Placement) => held.add(0, shape, tint, { shine: 0.5, ...place });
  /** Lies along the pointing direction. */
  const along: [number, number, number] = [90, 0, 0];

  switch (item.style) {
    case 'blaster':
      put(block(0.11, 0.13, 0.34, 0.04), color, { at: [0, 0.05, 0.14] });
      put(tube(0.05, 0.062, 0.14, 12), accent, { at: [0, 0.06, 0.36], turn: along });
      put(block(0.07, 0.16, 0.09, 0.025), accent, { at: [0, -0.06, 0.02], turn: [-14, 0, 0] });
      put(ball(0.05, 10), accent, { at: [0, 0.13, 0.12], size: [0.8, 0.8, 1.5] });
      break;
    case 'shotgun':
      put(block(0.095, 0.12, 0.34, 0.035), color, { at: [0, 0.02, -0.02] });
      for (const x of [-0.034, 0.034]) put(tube(0.036, 0.036, 0.46, 10), '#4a4f5e', { at: [x, 0.075, 0.32], turn: along });
      put(block(0.12, 0.07, 0.17, 0.03), darker(color, 0.2), { at: [0, 0.025, 0.28] });
      put(ring(0.04, 0.016, 360, 12), '#2b2f3a', { at: [0, 0.075, 0.55], size: [1.6, 1, 1] });
      break;
    case 'sniper':
      put(block(0.085, 0.11, 0.42, 0.03), color, { at: [0, 0.03, 0.04] });
      put(tube(0.026, 0.032, 0.62, 10), darker(color, 0.25), { at: [0, 0.06, 0.54], turn: along });
      put(tube(0.042, 0.042, 0.09, 10), accent, { at: [0, 0.06, 0.85], turn: along });
      put(tube(0.04, 0.04, 0.22, 12), accent, { at: [0, 0.145, 0.1], turn: along });
      put(ball(0.036, 8), '#a8ecff', { at: [0, 0.145, 0.21] });
      break;
    case 'bat':
      put(tube(0.075, 0.032, 0.62, 12), color, { at: [0, 0.34, 0.08], turn: [14, 0, 0] });
      put(ball(0.045, 8), accent, { at: [0, 0.03, 0] });
      break;
    case 'bottle':
      put(tube(0.078, 0.078, 0.2, 12), color, { at: [0, 0.08, 0.05] });
      put(tube(0.03, 0.07, 0.09, 12), color, { at: [0, 0.225, 0.05] });
      put(tube(0.036, 0.036, 0.05, 10), accent, { at: [0, 0.29, 0.05] });
      break;
    case 'pan':
      put(tube(0.024, 0.024, 0.24, 8), darker(color, 0.25), { at: [0, 0.1, 0.04], turn: [12, 0, 0] });
      put(tube(0.19, 0.16, 0.06, 20), color, { at: [0, 0.38, 0.1], turn: [102, 0, 0] });
      put(tube(0.155, 0.155, 0.02, 20), darker(color, 0.3), { at: [0, 0.385, 0.128], turn: [102, 0, 0] });
      break;
    case 'guitar':
      put(ball(0.17, 14), color, { at: [0.02, 0.0, 0.1], size: [1, 1.05, 0.42] });
      put(ball(0.13, 14), color, { at: [0.02, 0.2, 0.1], size: [1, 0.95, 0.42] });
      put(tube(0.045, 0.045, 0.02, 12), '#2a1a12', { at: [0.02, 0.09, 0.165], turn: along });
      put(block(0.05, 0.46, 0.035, 0.012), accent, { at: [0.02, 0.5, 0.12] });
      put(block(0.085, 0.11, 0.04, 0.018), darker(color, 0.3), { at: [0.02, 0.77, 0.12] });
      break;
    case 'microphone':
      put(tube(0.036, 0.024, 0.22, 10), '#2b2f3a', { at: [0, 0.1, 0.05], turn: [16, 0, 0] });
      put(ball(0.07, 12), color, { at: [0, 0.25, 0.09] });
      break;
    case 'speaker':
      put(block(0.3, 0.38, 0.22, 0.05), color, { at: [0, 0.06, 0.18] });
      put(ring(0.085, 0.022, 360, 18), accent, { at: [0, 0.0, 0.295] });
      put(ball(0.055, 10), lighter(accent, 0.3), { at: [0, 0.0, 0.29], size: [1, 1, 0.5] });
      put(ring(0.042, 0.014, 360, 14), accent, { at: [0, 0.165, 0.295] });
      break;
    case 'wrench':
      put(block(0.06, 0.4, 0.04, 0.018), color, { at: [0, 0.2, 0.05], turn: [10, 0, 0] });
      put(ring(0.08, 0.034, 250, 14), color, { at: [0, 0.45, 0.095], turn: [10, 0, 145] });
      break;
    case 'phone':
      put(block(0.13, 0.24, 0.025, 0.02), color, { at: [0, 0.12, 0.07], turn: [-10, 0, 0] });
      put(block(0.105, 0.2, 0.01, 0.005), '#8fe3ff', { at: [0, 0.122, 0.054], turn: [-10, 0, 0] });
      break;
    case 'gamepad':
      put(block(0.27, 0.13, 0.08, 0.05), color, { at: [0.1, 0.07, 0.1], turn: [-40, 0, 0] });
      for (const [x, tint] of [[0.03, '#ff5a6e'], [0.17, '#5ef2d6']] as const) put(ball(0.024, 8), tint, { at: [x, 0.12, 0.075] });
      break;
    case 'football':
      put(ball(0.17, 16), '#ffffff', { at: [0.02, 0.07, 0.15] });
      for (const [x, y, z] of [[0, 0, 1], [0.9, 0.2, 0.3], [-0.9, 0.2, 0.3], [0, 0.95, 0.2], [0, -0.8, 0.5], [0, 0.4, -0.9]]) {
        put(ball(0.062, 8), '#26232f', { at: [0.02 + x * 0.125, 0.07 + y * 0.125, 0.15 + z * 0.125], size: [1, 1, 1] });
      }
      break;
    case 'book':
      put(block(0.24, 0.3, 0.075, 0.02), color, { at: [0, 0.12, 0.1], turn: [-14, 0, 0] });
      put(block(0.21, 0.27, 0.05, 0.01), '#fff6e0', { at: [0.022, 0.12, 0.1], turn: [-14, 0, 0] });
      break;
  }

  body.model.add(Bone.HandR, held.build(), null);
}

/** Shapes that fly through the air, also drawn pointing forward. */
export function projectileShape(shape: string, color: ColorRepresentation): BufferGeometry {
  const model = new Sculpture();
  const put = (part: BufferGeometry, tint: ColorRepresentation, place?: Placement) => model.add(0, part, tint, { shine: 0.5, ...place });
  switch (shape) {
    case 'laser':
      put(pill(0.75, 3.4, 8), color, { turn: [90, 0, 0] });
      put(pill(0.4, 3.4, 8), '#ffffff', { turn: [90, 0, 0], at: [0, 0.45, 0] });
      break;
    case 'ball':
      put(ball(1, 14), color);
      put(ball(0.45, 8), '#ffffff', { at: [-0.35, 0.65, 0.2], size: [1, 0.6, 1] });
      break;
    case 'football':
      put(ball(1, 16), '#ffffff');
      for (const [x, y, z] of [[0, 1, 0], [0.89, 0.45, 0], [-0.89, 0.45, 0], [0, 0.45, 0.89], [0, 0.45, -0.89], [0.7, -0.45, 0.55], [-0.7, -0.45, 0.55], [0, -0.45, -0.89]]) {
        put(ball(0.36, 8), '#26232f', { at: [x * 0.74, y * 0.74, z * 0.74] });
      }
      break;
    case 'star':
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * 360;
        put(cone(0.55, 1.15, 4), color, { at: [Math.sin((angle * Math.PI) / 180) * 0.8, 0, Math.cos((angle * Math.PI) / 180) * 0.8], turn: [90, 0, -angle], size: [1, 1, 0.55] });
      }
      put(ball(0.62, 10), lighter(color, 0.4), { size: [1, 0.6, 1] });
      break;
    case 'wave':
      for (const [z, size, tint] of [[0.5, 1, 0.55], [0, 0.82, 0.25], [-0.45, 0.62, 0]] as const) {
        put(ring(size, 0.13, 130, 22), lighter(color, tint), { at: [0, 0, z - size], turn: [90, 0, 25 + 0] });
      }
      break;
    case 'note':
      put(ball(0.62, 10), color, { at: [-0.45, 0, -0.6], size: [1, 0.7, 0.8] });
      put(ball(0.62, 10), color, { at: [0.65, 0, -0.4], size: [1, 0.7, 0.8] });
      for (const [x, z] of [[-0.02, 0.2], [1.08, 0.4]]) put(block(0.2, 0.3, 1.7, 0.08), color, { at: [x, 0, z] });
      put(block(1.3, 0.3, 0.42, 0.1), color, { at: [0.53, 0, 1.1], turn: [0, -10, 0] });
      break;
    case 'bottle':
      put(tube(0.62, 0.62, 1.5, 12), color, { turn: [90, 0, 0] });
      put(tube(0.26, 0.56, 0.5, 12), color, { at: [0, 0, 1], turn: [90, 0, 0] });
      put(tube(0.3, 0.3, 0.35, 10), '#fff1c9', { at: [0, 0, 1.4], turn: [90, 0, 0] });
      put(tube(0.65, 0.65, 0.6, 12), '#fff1c9', { turn: [90, 0, 0], at: [0, 0, -0.1] });
      break;
    case 'bomb':
      put(ball(1, 14), color);
      put(tube(0.3, 0.3, 0.35, 10), lighter(color, 0.3), { at: [0, 1, 0] });
      put(ball(0.26, 8), '#ffb13d', { at: [0, 1.4, 0] });
      break;
    case 'rocket':
      put(pill(0.6, 1.5, 10), color, { turn: [90, 0, 0] });
      put(cone(0.62, 0.9, 10), '#ff5a36', { at: [0, 0, 1.4], turn: [90, 0, 0] });
      for (const angle of [0, 90]) put(block(1.9, 0.14, 0.6, 0.05), '#ff5a36', { at: [0, 0, -1], turn: [0, 0, angle] });
      break;
    case 'card':
      put(block(1.3, 0.14, 1.9, 0.06), '#ffffff');
      put(ball(0.4, 8), color, { size: [1, 0.35, 1.2] });
      break;
    case 'pizza':
      put(cone(1.05, 1.9, 3), '#ffd36b', { turn: [90, 0, 0], size: [1, 1, 0.16] });
      put(pill(0.22, 1.5, 8), '#c98238', { at: [0, 0, -0.95], turn: [0, 0, 90] });
      for (const [x, z] of [[-0.3, -0.45], [0.35, -0.3], [0, 0.35]]) put(ball(0.24, 8), '#e2402e', { at: [x, 0.16, z], size: [1, 0.4, 1] });
      break;
    case 'book':
      put(block(1.5, 0.5, 2, 0.1), color);
      put(block(1.4, 0.34, 1.9, 0.05), '#fff6e0', { at: [0.12, 0, 0] });
      break;
    default:
      put(ball(1, 12), color, { size: [0.82, 0.82, 1.45] });
      put(ball(0.62, 8), lighter(color, 0.65), { at: [0, 0.3, 0.15], size: [0.8, 0.8, 1.45] });
  }
  return model.build();
}
