// What brawlers hold. Everything is drawn pointing forward (+z) with its handle at
// the middle, then put into the right hand.

import type { BufferGeometry, ColorRepresentation, Vector3 } from 'three';
import type { ItemStyle } from '../../../../shared/brawlers/types.ts';
import { ball, bend, block, cone, cutOut, darker, lighter, pill, type Placement, ring, Sculpture, sweep, tube } from '../sculpt.ts';
import { Bone, type Body } from './parts.ts';

/** How the arms behave: aiming with both hands, fists up, or holding something with one or both hands. */
export type Grip = 'aim' | 'fists' | 'hold' | 'carry';

export const gripOf = (item: ItemStyle | undefined): Grip => {
  if (item === 'blaster' || item === 'shotgun' || item === 'sniper') return 'aim';
  if (item === 'gloves' || item === 'none' || item === undefined) return 'fists';
  return ['speaker', 'gamepad', 'book', 'cart', 'crate'].includes(item) ? 'carry' : 'hold';
};

/** Where the left hand helps, seen from the right one. */
export const SECOND_HAND: Partial<Record<ItemStyle, [number, number, number]>> = {
  blaster: [0.05, 0.0, 0.14],
  shotgun: [0.03, -0.01, 0.25],
  sniper: [0.03, 0.0, 0.27],
  speaker: [0.2, 0.0, 0.14],
  gamepad: [0.2, 0.0, 0.0],
  book: [0.17, 0.03, 0.04],
  cart: [0.34, 0, 0],
  crate: [0.31, 0, 0.02],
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
    case 'megaphone':
      put(tube(0.17, 0.05, 0.26, 18), '#ffffff', { at: [0, 0.13, 0.24], turn: along, shade: 0.1 });
      put(ring(0.17, 0.02, 360, 18), color, { at: [0, 0.13, 0.37] });
      put(tube(0.15, 0.15, 0.01, 18), darker(color, 0.45), { at: [0, 0.13, 0.355], turn: along, line: 0 });
      put(tube(0.056, 0.062, 0.12, 14), color, { at: [0, 0.13, 0.06], turn: along });
      put(block(0.05, 0.13, 0.06, 0.02), accent, { at: [0, 0.03, 0.08] });
      break;
    case 'dumbbell':
      put(tube(0.024, 0.024, 0.36, 10), '#c3cad6', { turn: [0, 0, 90], shine: 1 });
      for (const side of [-1, 1]) {
        put(tube(0.115, 0.115, 0.055, 18), color, { at: [side * 0.13, 0, 0], turn: [0, 0, 90] });
        put(tube(0.085, 0.085, 0.05, 18), accent, { at: [side * 0.18, 0, 0], turn: [0, 0, 90] });
      }
      break;
    case 'crate':
      put(block(0.34, 0.26, 0.28, 0.03), color, { at: [0.145, 0.02, 0.15], shine: 0.1 });
      for (const y of [-0.09, 0.13]) put(block(0.36, 0.045, 0.3, 0.015), accent, { at: [0.145, y, 0.15], shine: 0.1 });
      for (const x of [0, 0.29]) put(block(0.045, 0.28, 0.3, 0.015), accent, { at: [x, 0.02, 0.15], shine: 0.1 });
      put(block(0.3, 0.035, 0.01, 0.004), accent, { at: [0.145, 0.02, 0.29], turn: [0, 0, 32], shine: 0.1 });
      break;
    case 'cup':
      put(tube(0.075, 0.055, 0.2, 14), color, { at: [0, 0.07, 0.07] });
      put(tube(0.077, 0.069, 0.06, 14), '#ffffff', { at: [0, 0.07, 0.07] });
      put(ball(0.076, 14), '#9fe4ff', { at: [0, 0.17, 0.07], size: [1, 0.7, 1], shine: 1 });
      put(tube(0.011, 0.011, 0.2, 8), accent, { at: [0.025, 0.26, 0.08], turn: [8, 0, -14] });
      break;
    case 'sandwich': {
      // A soft roll, cut open, with a bite taken out of one end.
      const roll: Placement = { at: [0, 0.115, 0.075], turn: [-12, 0, 0] };
      put(bend(ball(0.12, 18), (p) => p.set(p.x * 0.86, p.y * 1.25, p.z * (p.z > 0 ? 0.62 : 0.3))), color, { ...roll, at: [0, 0.115, 0.1], shine: 0.35 });
      put(bend(ball(0.12, 18), (p) => p.set(p.x * 0.84, p.y * 1.22, p.z * (p.z < 0 ? 0.5 : 0.25))), darker(color, 0.06), { ...roll, at: [0, 0.112, 0.045], shine: 0.3 });
      put(bend(tube(0.118, 0.118, 0.02, 26), (p) => p.set(p.x * 0.94 + Math.sin(p.z * 70) * 0.006, p.y, p.z * 1.3 + Math.cos(p.x * 60) * 0.006)), '#6cbf3f', { ...roll, at: [0, 0.114, 0.082], turn: [78, 0, 0], shine: 0.2 });
      put(tube(0.106, 0.106, 0.018, 20), '#e8452f', { ...roll, at: [0, 0.112, 0.066], turn: [78, 0, 0], size: [0.9, 1, 1.28], shine: 0.4 });
      for (const [x, y] of [[-0.04, 0.17], [0.03, 0.2], [0.05, 0.14], [-0.01, 0.13], [-0.05, 0.1]]) put(ball(0.008, 6), '#fff3d6', { at: [x, y, 0.172 - Math.abs(y - 0.13) * 0.3], size: [1, 1.5, 0.6], line: 0 });
      break;
    }
    case 'paddle':
      // A table tennis bat, red on one side and black on the other, and a ball in front of it.
      put(tube(0.021, 0.024, 0.15, 10), '#d9a866', { at: [0, 0.02, 0.03], shine: 0.2 });
      put(tube(0.13, 0.13, 0.016, 26), '#d9a866', { at: [0, 0.2, 0.03], turn: along, size: [1, 1, 1.08], shine: 0.2 });
      put(tube(0.126, 0.126, 0.014, 26), color, { at: [0, 0.204, 0.044], turn: along, size: [1, 1, 1.06], shine: 0.15 });
      put(tube(0.126, 0.126, 0.014, 26), accent, { at: [0, 0.204, 0.016], turn: along, size: [1, 1, 1.06], shine: 0.15 });
      put(block(0.17, 0.03, 0.05, 0.012), '#d9a866', { at: [0, 0.088, 0.03], shine: 0.2 });
      break;
    case 'pitchfork':
      put(tube(0.02, 0.022, 0.86, 8), '#a8713a', { at: [0, 0.16, 0.05], shine: 0.1 });
      put(block(0.2, 0.03, 0.03, 0.01), color, { at: [0, 0.6, 0.05] });
      for (const x of [-0.09, 0, 0.09]) put(tube(0.006, 0.014, 0.22, 8), color, { at: [x, 0.71, 0.05], shine: 1 });
      break;
    case 'hammer':
      // A heavy head with a flat face in front and a claw behind, on a wooden handle.
      put(tube(0.024, 0.03, 0.46, 12), accent, { at: [0, 0.17, 0.03], turn: [8, 0, 0], shine: 0.2 });
      put(tube(0.034, 0.036, 0.17, 12), darker(accent, 0.45), { at: [0, 0.01, 0.01], turn: [8, 0, 0], shine: 0.1 });
      put(block(0.085, 0.095, 0.15, 0.025), color, { at: [0, 0.42, 0.075], turn: [8, 0, 0], shine: 0.9 });
      put(tube(0.05, 0.05, 0.07, 14), darker(color, 0.12), { at: [0, 0.408, 0.175], turn: [98, 0, 0], shine: 0.9 });
      put(tube(0.068, 0.068, 0.045, 16), lighter(color, 0.15), { at: [0, 0.4, 0.225], turn: [98, 0, 0], shine: 1 });
      for (const side of [-1, 1]) put(sweep([[side * 0.022, 0.43, 0.01], [side * 0.03, 0.44, -0.06], [side * 0.036, 0.41, -0.13]], [0.03, 0.024, 0.012]), color, { shine: 0.9 });
      break;
    case 'cart':
      buildCart(body, color, accent);
      return;
  }

  // Food is held up to the mouth.
  body.model.add(Bone.HandR, held.build(), null, item.style === 'sandwich' ? { at: [0, 0.07, 0.02], turn: [-52, 0, 0] } : {});
}

/** The shopping cart that is pushed in front. */
function buildCart({ model, chest, legs }: Body, color: ColorRepresentation, accent: ColorRepresentation): void {
  const floor = -legs - 0.07;
  model.add(Bone.Cart, cartModel(color, accent, chest * 0.48 - floor), null, { at: [0, floor, 0.42] });
}

/** A shopping cart full of food. It stands on the floor, and the handle is this high. */
function cartModel(color: ColorRepresentation, accent: ColorRepresentation, handle: number): BufferGeometry {
  const model = new Sculpture();
  const put = (shape: BufferGeometry, tint: ColorRepresentation, at: [number, number, number], place: Placement = {}) => model.add(0, shape, tint, { shine: 0.6, ...place, at });
  put(tube(0.02, 0.02, 0.46, 8), accent, [0, handle, -0.08], { turn: [0, 0, 90] });
  // The basket gets wider to the top.
  for (const [y, wide, long] of [[0.24, 0.32, 0.42], [0.34, 0.36, 0.47], [0.45, 0.4, 0.52]]) {
    for (const side of [-1, 1]) {
      put(block(0.018, 0.022, long, 0.006), color, [(side * wide) / 2, y, 0.24]);
      put(block(wide, 0.022, 0.018, 0.006), color, [0, y, 0.24 + (side * long) / 2]);
    }
  }
  for (const side of [-1, 1]) {
    for (const z of [0.06, 0.18, 0.3, 0.42]) put(block(0.014, 0.23, 0.014, 0.004), color, [side * 0.178, 0.345, z], { turn: [0, 0, side * -10] });
    for (const x of [-0.09, 0, 0.09]) put(block(0.014, 0.23, 0.014, 0.004), color, [x, 0.345, 0.24 + side * 0.235], { turn: [side * 10, 0, 0] });
    put(block(0.024, handle - 0.1, 0.024, 0.008), color, [side * 0.17, handle / 2 + 0.05, -0.05], { turn: [4, 0, 0] });
    put(block(0.024, 0.024, 0.46, 0.008), color, [side * 0.15, 0.12, 0.2]);
    for (const z of [0, 0.42]) put(tube(0.045, 0.045, 0.03, 12), '#23232b', [side * 0.15, 0.05, z], { turn: [0, 0, 90], shine: 0.3 });
  }
  put(block(0.3, 0.02, 0.4, 0.006), color, [0, 0.235, 0.24]);
  put(ball(0.11, 16), '#3f9a45', [-0.07, 0.38, 0.33], { shine: 0.4 });
  put(block(0.12, 0.26, 0.07, 0.012), '#f2b632', [0.09, 0.42, 0.36], { turn: [0, 12, -6], shine: 0.2 });
  put(pill(0.032, 0.3), '#d99a4e', [0.03, 0.48, 0.14], { turn: [24, 0, 30], shine: 0.1 });
  put(ball(0.055), '#e5484d', [-0.09, 0.42, 0.12], { shine: 0.7 });
  put(tube(0.04, 0.045, 0.2, 10), '#f4f8ff', [0.1, 0.4, 0.14], { shine: 0.5 });
  return model.build();
}

/**
 * Shapes that fly through the air, also drawn pointing forward. A 'friend' is not here, that one
 * is made in view/flying.ts.
 */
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
      // The ball of the Football mode is white, so a brawler's own ball has another color.
      put(ball(1, 16), color);
      for (const [x, y, z] of [[0, 1, 0], [0.89, 0.45, 0], [-0.89, 0.45, 0], [0, 0.45, 0.89], [0, 0.45, -0.89], [0.7, -0.45, 0.55], [-0.7, -0.45, 0.55], [0, -0.45, -0.89]]) {
        put(ball(0.36, 8), color === '#ffffff' ? '#26232f' : '#ffd84a', { at: [x * 0.74, y * 0.74, z * 0.74] });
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
    case 'cloud':
      for (const [x, y, z, size] of [[0, 0, 0.35, 0.8], [0.62, 0.05, -0.1, 0.62], [-0.62, 0, -0.05, 0.66], [0.2, 0.25, -0.65, 0.58], [-0.3, 0.2, -0.75, 0.46]]) {
        put(ball(size, 12), lighter(color, 0.12 + y), { at: [x, y, z], shine: 0, shade: 0.3 });
      }
      break;
    case 'flame':
      // It flies with the tip behind it, like a comet.
      put(ball(0.78, 16), color, { at: [0, 0, 0.35], shine: 0, shade: 0.15 });
      for (const [x, y, z, size, tall, turn] of [[0, 0.05, -0.75, 0.68, 1.9, 0], [0.42, 0, -0.35, 0.36, 1.2, -16], [-0.42, 0, -0.4, 0.36, 1.3, 16]]) put(cone(size, tall, 14), color, { at: [x, y, z], turn: [-90, turn, 0], shine: 0, shade: 0.15 });
      put(ball(0.55, 14), '#ffb31f', { at: [0, 0.38, 0.45], shine: 0, shade: 0, line: 0 });
      put(ball(0.34, 12), '#fff0a0', { at: [0, 0.68, 0.55], shine: 0, shade: 0, line: 0 });
      break;
    case 'head': {
      const skin = '#f2c9a8';
      put(ball(0.95, 16), skin, { shine: 0.2 });
      for (let i = 0; i < 13; i++) {
        const [a, b] = [i * 2.4, Math.acos(1 - (1.15 * (i + 0.5)) / 13)];
        put(ball(0.36, 8), i % 2 ? color : darker(color, 0.12), { at: [Math.cos(a) * Math.sin(b) * 0.86, Math.cos(b) * 0.92, Math.sin(a) * Math.sin(b) * 0.86 - 0.16], shine: 0.2 });
      }
      for (const side of [-1, 1]) {
        put(ball(0.27, 10), '#ffffff', { at: [side * 0.35, 0.16, 0.82], size: [1, 1.1, 0.5], line: 0 });
        put(ball(0.14, 8), '#1b1430', { at: [side * 0.33, 0.16, 0.95], size: [1, 1.1, 0.5], line: 0 });
      }
      put(ball(0.3, 10), '#4a1526', { at: [0, -0.4, 0.8], size: [1.2, 0.8, 0.5], line: 0 });
      break;
    }
    case 'sandal':
      put(pill(0.55, 1.5, 12), darker(color, 0.35), { turn: [90, 0, 0], size: [1, 1, 0.3] });
      put(pill(0.5, 1.5, 12), color, { at: [0, 0.14, 0], turn: [90, 0, 0], size: [1, 1, 0.24] });
      for (const side of [-1, 1]) put(sweep([[0, 0.2, 0.75], [side * 0.3, 0.5, 0.35], [side * 0.55, 0.12, -0.2]], [0.12, 0.13, 0.1]), '#2b2b38');
      break;
    case 'crate':
      put(block(1.7, 1.5, 1.7, 0.1), color);
      for (const side of [-1, 1]) {
        put(block(1.84, 0.3, 0.3, 0.06), darker(color, 0.28), { at: [0, 0.68, side * 0.76] });
        put(block(0.3, 0.3, 1.84, 0.06), darker(color, 0.28), { at: [side * 0.76, 0.68, 0] });
        put(block(1.84, 0.3, 0.3, 0.06), darker(color, 0.28), { at: [0, -0.68, side * 0.76] });
      }
      put(block(1.9, 0.12, 0.3, 0.04), lighter(color, 0.2), { at: [0, 0.76, 0], turn: [0, 45, 0] });
      break;
    case 'nail':
      // A flat head, a long body and a sharp tip.
      put(tube(0.62, 0.62, 0.26, 18), color, { at: [0, 0, -1.5], turn: [90, 0, 0], shine: 1 });
      put(tube(0.24, 0.24, 2.3, 14), lighter(color, 0.12), { at: [0, 0, -0.25], turn: [90, 0, 0], shine: 1 });
      for (const z of [-1.1, -0.85, -0.6]) put(tube(0.275, 0.275, 0.09, 14), darker(color, 0.25), { at: [0, 0, z], turn: [90, 0, 0], shine: 0.7, line: 0 });
      put(cone(0.25, 0.9, 14), lighter(color, 0.3), { at: [0, 0, 1.3], turn: [90, 0, 0], shine: 1 });
      break;
    case 'balloon': {
      // The knot is behind, so it can be at the mouth.
      const pear = (p: Vector3) => {
        const back = Math.max(0, -p.z);
        p.set(p.x * (1 - back * back * 0.3), p.y * (1 - back * back * 0.3), p.z * (p.z < 0 ? 1.28 : 1.06));
      };
      put(bend(ball(1, 18), pear), color, { shine: 1, shade: 0.3 });
      put(cone(0.2, 0.26, 12), darker(color, 0.12), { at: [0, 0, -1.33], turn: [90, 0, 0], shine: 0.8 });
      put(ring(0.13, 0.05, 360, 12), darker(color, 0.2), { at: [0, 0, -1.44], line: 0 });
      // Where the light hits it.
      put(ball(0.24, 12), '#ffffff', { at: [-0.38, 0.72, 0.34], size: [1, 0.45, 1.5], line: 0, shine: 1 });
      put(ball(0.1, 10), '#ffffff', { at: [-0.62, 0.66, -0.12], size: [1, 0.5, 1], line: 0, shine: 1 });
      break;
    }
    case 'cloud stick':
      // A tube with stripes, a cap on one end, and a bit of cloud that already comes out of the other.
      put(tube(0.42, 0.42, 2.2, 16), color, { turn: [90, 0, 0], shine: 0.8 });
      for (const z of [-0.7, -0.2, 0.3]) put(tube(0.44, 0.44, 0.2, 16), '#ffffff', { at: [0, 0, z], turn: [90, 0, 0], shine: 0.6, line: 0 });
      put(ball(0.42, 14), darker(color, 0.25), { at: [0, 0, -1.1], size: [1.08, 1.08, 0.6], shine: 0.8 });
      for (const [x, y, z, size] of [[0, 0.05, 1.25, 0.46], [0.32, 0.2, 1.5, 0.32], [-0.3, 0.12, 1.55, 0.34], [0.02, 0.34, 1.75, 0.28]]) put(ball(size, 10), lighter(color, 0.55), { at: [x, y, z], shine: 0.1, line: 0.7 });
      break;
    case 'stone': {
      // A ball that lost a slice on every side.
      const cuts = [[0.2, 1, 0.1, 0.7], [1, 0.25, 0.3, 0.82], [-0.7, 0.5, 0.6, 0.78], [-0.5, 0.35, -0.9, 0.8], [0.6, 0.4, -0.8, 0.84], [0.3, -0.3, 1, 0.82], [-1, -0.4, -0.1, 0.84], [0.5, -1, 0.2, 0.74]];
      const chipped = (p: Vector3) => {
        for (const [x, y, z, reach] of cuts) {
          const long = Math.hypot(x, y, z);
          const over = (p.x * x + p.y * y + p.z * z) / long - reach;
          if (over > 0) p.set(p.x - (x / long) * over, p.y - (y / long) * over, p.z - (z / long) * over);
        }
      };
      put(bend(ball(1.05, 18), chipped), color, { size: [1.08, 0.9, 1.15], shine: 0.15, shade: 0.35 });
      // Light specks, and a bit of the grass where it was lying.
      for (const [x, y, z, size] of [[0.35, 0.58, 0.3, 0.13], [-0.25, 0.6, -0.35, 0.1], [0.78, 0.2, 0.05, 0.12]]) put(ball(size, 8), lighter(color, 0.3), { at: [x, y, z], shine: 0.1, line: 0 });
      put(ball(0.36, 10), '#6fa84a', { at: [-0.62, 0.3, 0.45], size: [1, 0.7, 1], shine: 0.05, line: 0 });
      break;
    }
    case 'carrot':
      put(cone(0.82, 2.4, 14), color, { at: [0, 0, 0.35], turn: [90, 0, 0] });
      put(ball(0.82, 14), color, { at: [0, 0, -0.82], size: [1, 1, 0.42] });
      for (const [x, z] of [[-0.35, -1.5], [0, -1.7], [0.35, -1.5]]) put(ball(0.3, 8), '#3fae4a', { at: [x, 0.1, z], size: [0.6, 0.6, 1.5], turn: [0, x * -50, 0] });
      break;
    case 'melon':
      put(ball(1, 16), color, { size: [1, 1, 1.2] });
      for (const angle of [0, 45, 90, 135]) put(ring(1, 0.09, 360, 20), darker(color, 0.42), { turn: [90, angle, 0], size: [1.01, 1.21, 1], line: 0 });
      break;
    case 'heart':
      for (const side of [-1, 1]) put(ball(0.62, 12), color, { at: [side * 0.46, 0, 0.45], size: [1, 0.6, 1] });
      put(cone(0.98, 1.5, 14), color, { at: [0, 0, -0.55], turn: [-90, 0, 0], size: [1, 1, 0.42] });
      put(ball(0.2, 8), '#ffffff', { at: [-0.5, 0.34, 0.65], size: [1.2, 0.5, 0.8], line: 0 });
      break;
    case 'cup':
      put(tube(0.75, 0.55, 1.6, 14), color, { turn: [90, 0, 0] });
      put(tube(0.79, 0.7, 0.5, 14), '#ffffff', { turn: [90, 0, 0], at: [0, 0, 0.1] });
      put(ball(0.74, 12), '#9fe4ff', { at: [0, 0, 0.85], size: [1, 1, 0.7], shine: 1 });
      break;
    case 'sandwich':
      put(ball(0.95, 14), color, { at: [0, 0.26, 0], size: [0.8, 0.5, 1.15] });
      put(ball(0.95, 14), darker(color, 0.08), { at: [0, -0.26, 0], size: [0.78, 0.42, 1.12] });
      put(tube(0.82, 0.82, 0.14, 16), '#6cbf3f', { size: [1, 1, 1.38] });
      put(tube(0.74, 0.74, 0.14, 14), '#e8452f', { at: [0, -0.12, 0], size: [1, 1, 1.38] });
      for (const [x, z] of [[-0.3, 0.4], [0.25, 0.5], [0.3, -0.1], [-0.15, -0.25], [0.1, -0.65]]) put(ball(0.09, 6), '#fff3d6', { at: [x, 0.71 - (x * x + z * z) * 0.2, z], size: [1, 0.6, 1.5], line: 0 });
      break;
    case 'drop':
      // A ball of water with splashes behind it.
      put(ball(0.95, 16), color, { at: [0, 0, 0.25], size: [1, 0.95, 1.05], shine: 1 });
      put(cone(0.72, 1.5, 16), color, { at: [0, 0, -0.85], turn: [-90, 0, 0], shine: 1 });
      put(ball(0.3, 10), '#ffffff', { at: [-0.35, 0.68, 0.55], size: [1.3, 0.5, 0.8], shine: 0, shade: 0, line: 0 });
      for (const [x, z, size] of [[0.85, -0.75, 0.24], [-0.8, -1.05, 0.2], [0.35, -1.7, 0.17]]) put(ball(size, 8), lighter(color, 0.3), { at: [x, 0.1, z], shine: 1 });
      break;
    case 'rootbeer':
      put(tube(0.6, 0.6, 1.4, 16), color, { turn: [90, 0, 0], shine: 0.9 });
      put(tube(0.25, 0.58, 0.55, 16), color, { at: [0, 0, 0.96], turn: [90, 0, 0], shine: 0.9 });
      put(tube(0.25, 0.25, 0.45, 12), lighter(color, 0.12), { at: [0, 0, 1.4], turn: [90, 0, 0], shine: 0.9 });
      put(tube(0.63, 0.63, 0.62, 16), '#fff1d6', { at: [0, 0, -0.08], turn: [90, 0, 0] });
      for (const side of [-1, 1]) put(ball(0.24, 10), '#e8a33d', { at: [0, side * 0.52, -0.08], size: [1, 0.6, 1], line: 0.4 });
      // Foam that comes out of the top and runs down the side.
      for (const [x, y, z, size] of [[0, 0, 1.72, 0.34], [0.22, 0.12, 1.6, 0.22], [-0.2, 0.16, 1.58, 0.2], [0.08, 0.27, 1.34, 0.15], [-0.1, -0.2, 1.62, 0.2]]) put(ball(size, 10), '#fffaf0', { at: [x, y, z], line: 0.6 });
      break;
    case 'headphones':
      put(ring(0.72, 0.1, 200, 24), color, { at: [0, 0.02, 0], turn: [0, 0, -10] });
      put(ring(0.7, 0.13, 110, 18), '#2a2733', { at: [0, 0.05, 0], turn: [0, 0, 35] });
      for (const side of [-1, 1]) {
        put(tube(0.4, 0.4, 0.26, 18), color, { at: [side * 0.74, -0.24, 0], turn: [0, 0, 90] });
        put(tube(0.36, 0.36, 0.2, 18), '#2a2733', { at: [side * 0.56, -0.24, 0], turn: [0, 0, 90], shine: 0.1 });
        put(tube(0.24, 0.24, 0.06, 16), '#ffffff', { at: [side * 0.89, -0.24, 0], turn: [0, 0, 90], line: 0.4 });
      }
      break;
    case 'shirt': {
      put(cutOut([[-0.42, -0.85], [0.42, -0.85], [0.44, 0.25], [0.72, 0.02], [0.98, 0.34], [0.52, 0.8], [0.2, 0.86], [0, 0.7], [-0.2, 0.86], [-0.52, 0.8], [-0.98, 0.34], [-0.72, 0.02], [-0.44, 0.25]], 0.2, 0.07), color, { shine: 0.05 });
      // An old print, a patch and the tag of the shop.
      for (const side of [-1, 1]) {
        put(ball(0.24, 10), '#ffffff', { at: [0, 0.1, side * 0.17], size: [1.1, 1, 0.12], line: 0, shine: 0 });
        put(block(0.24, 0.24, 0.05, 0.02), '#6fd3c0', { at: [-0.22, -0.52, side * 0.165], turn: [0, 0, 12], line: 0.4, shine: 0 });
        put(block(0.2, 0.3, 0.04, 0.02), '#ffe9b8', { at: [0.42, -0.72, side * 0.18], turn: [0, 0, -16], line: 0.4, shine: 0 });
      }
      break;
    }
    case 'jeans': {
      put(cutOut([[-0.45, 0.85], [0.45, 0.85], [0.56, -0.92], [0.12, -0.92], [0, 0.18], [-0.12, -0.92], [-0.56, -0.92]], 0.22, 0.07), color, { shine: 0.05 });
      put(block(1.02, 0.2, 0.4, 0.05), darker(color, 0.3), { at: [0, 0.82, 0], shine: 0.05 });
      put(ball(0.07, 8), '#ffcf3f', { at: [0, 0.82, 0.22], line: 0 });
      for (const side of [-1, 1]) {
        put(block(0.36, 0.13, 0.4, 0.04), lighter(color, 0.45), { at: [side * 0.33, -0.92, 0], turn: [0, 0, side * 3], shine: 0.05 });
        put(block(0.24, 0.2, 0.05, 0.02), '#ff9a4d', { at: [side * 0.3, -0.35, side * 0.18], turn: [0, 0, 10], line: 0.4, shine: 0 });
      }
      break;
    }
    case 'sock': {
      put(cutOut([[-0.3, 0.9], [0.24, 0.9], [0.24, -0.1], [0.62, -0.38], [0.72, -0.72], [0.46, -0.92], [0.02, -0.84], [-0.32, -0.42]], 0.24, 0.08), color, { shine: 0.05 });
      put(block(0.78, 0.28, 0.54, 0.08), '#ffffff', { at: [-0.03, 0.9, 0], shine: 0.05 });
      for (const y of [0.48, 0.16]) put(block(0.7, 0.13, 0.42, 0.05), '#ff5d8f', { at: [-0.03, y, 0], shine: 0.05, line: 0.5 });
      put(ball(0.26, 10), '#ff5d8f', { at: [0.52, -0.7, 0], size: [1, 1, 0.85], shine: 0.05, line: 0.5 });
      break;
    }
    case 'sunshine':
      // The smile looks along +z.
      put(ball(0.72, 18), color, { size: [1, 1, 0.62], shine: 0.35 });
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * 360;
        put(cone(0.2, 0.42, 8), '#ff9a1f', { at: [Math.sin((a * Math.PI) / 180) * 0.95, Math.cos((a * Math.PI) / 180) * 0.95, -0.04], turn: [0, 0, -a], line: 0.6 });
      }
      for (const side of [-1, 1]) {
        put(ball(0.11, 10), '#3a2415', { at: [side * 0.25, 0.17, 0.41], size: [1, 1.45, 0.6], line: 0 });
        put(ball(0.12, 10), '#ff8f5a', { at: [side * 0.45, -0.08, 0.36], size: [1, 0.7, 0.5], line: 0 });
      }
      put(ring(0.27, 0.05, 160, 16), '#3a2415', { at: [0, -0.07, 0.42], turn: [0, 0, 190], line: 0 });
      break;
    case 'javelin':
      // Most of it is behind the tip, so it comes out of the hand and not out of the chest.
      put(pill(0.36, 7, 12), '#f4f2ee', { at: [0, 0, -3.2], turn: [90, 0, 0] });
      // A broad blade: that is what hits.
      put(cone(0.86, 2.5, 4), '#c3cad6', { at: [0, 0, 1.25], turn: [90, 0, 0], size: [1, 1, 0.42], shine: 1 });
      put(cone(0.86, 0.8, 4), '#aab3c2', { at: [0, 0, -0.38], turn: [-90, 0, 0], size: [1, 1, 0.42], shine: 1 });
      for (const z of [-0.95, -1.5, -6.1, -6.7]) put(tube(0.48, 0.48, 0.34, 14), z > -2 ? '#ffd84a' : color, { at: [0, 0, z], turn: [90, 0, 0] });
      // The cord for the hand.
      put(tube(0.5, 0.5, 1.5, 14), color, { at: [0, 0, -3.4], turn: [90, 0, 0] });
      for (const z of [-2.95, -3.4, -3.85]) put(tube(0.56, 0.56, 0.14, 14), lighter(color, 0.3), { at: [0, 0, z], turn: [90, 0, 0], line: 0 });
      break;
    case 'water':
      put(tube(0.62, 0.62, 1.9, 18), color, { at: [0, 0, -0.2], turn: [90, 0, 0], shine: 1 });
      put(ball(0.62, 14), color, { at: [0, 0, 0.75], size: [1, 1, 0.55], shine: 1 });
      put(tube(0.24, 0.3, 0.6, 14), color, { at: [0, 0, 1.25], turn: [90, 0, 0], shine: 1 });
      put(tube(0.29, 0.29, 0.14, 14), '#ffffff', { at: [0, 0, 1.52], turn: [90, 0, 0] });
      // The label: a big blue drop, all the way around.
      put(tube(0.65, 0.65, 0.95, 18), '#ffffff', { at: [0, 0, -0.25], turn: [90, 0, 0] });
      for (const side of [-1, 1]) {
        put(ball(0.25, 12), '#2f8fe8', { at: [0, side * 0.6, -0.38], size: [1, 0.4, 1], line: 0 });
        put(cone(0.22, 0.42, 12), '#2f8fe8', { at: [0, side * 0.6, -0.08], turn: [90, 0, 0], size: [1, 1, 0.4], line: 0 });
      }
      break;
    case 'dumbbell':
      put(tube(0.16, 0.16, 2, 12), '#c3cad6', { turn: [90, 0, 0], shine: 1 });
      for (const side of [-1, 1]) {
        put(tube(0.78, 0.78, 0.32, 22), color, { at: [0, 0, side * 0.62], turn: [90, 0, 0], shine: 0.5 });
        put(tube(0.58, 0.58, 0.28, 22), '#f25f5c', { at: [0, 0, side * 0.92], turn: [90, 0, 0], shine: 0.5 });
        put(tube(0.24, 0.24, 0.16, 12), '#c3cad6', { at: [0, 0, side * 1.1], turn: [90, 0, 0], shine: 1 });
      }
      break;
    case 'bowling ball':
      put(ball(1, 22), color, { shine: 1 });
      // A lighter swirl shows that it rolls.
      put(ring(0.93, 0.1, 200, 26), lighter(color, 0.35), { turn: [30, 40, 0], shine: 1, line: 0 });
      put(ring(0.95, 0.07, 150, 22), lighter(color, 0.55), { turn: [80, -30, 60], shine: 1, line: 0 });
      for (const [x, z] of [[-0.19, 0.12], [0.19, 0.12], [0, -0.24]]) put(ball(0.13, 10), '#1b1430', { at: [x, 0.94, z], size: [1, 0.5, 1], line: 0, shade: 0 });
      break;
    case 'boomerang': {
      // Two arms around a corner, with the middle of it all at zero.
      for (const side of [-1, 1]) {
        put(block(1.16, 0.26, 0.42, 0.12), color, { at: [side * 0.5, 0, -0.06], turn: [0, side * 38, 0], shine: 0.7 });
        put(block(0.2, 0.28, 0.44, 0.06), '#ffffff', { at: [side * 0.72, 0, -0.23], turn: [0, side * 38, 0], line: 0.4 });
        put(ball(0.21, 12), '#ffffff', { at: [side * 0.94, 0, -0.41], size: [1, 0.62, 1] });
      }
      put(ball(0.26, 12), color, { at: [0, 0, 0.3], size: [1.15, 0.52, 0.9], shine: 0.7 });
      break;
    }
    case 'cricket bat':
      // Flat and wide, with a round handle.
      put(block(0.86, 0.34, 2.5, 0.14), color, { at: [0, 0, 1.55], shine: 0.4 });
      put(cone(0.42, 0.5, 4), color, { at: [0, 0, 0.16], turn: [-90, 45, 0], size: [1, 1, 0.42], line: 0.5 });
      put(block(0.62, 0.04, 0.9, 0.02), '#e5484d', { at: [0, 0.18, 1.85], line: 0 });
      put(block(0.62, 0.04, 0.12, 0.02), '#ffffff', { at: [0, 0.185, 1.3], line: 0 });
      put(tube(0.17, 0.17, 1.1, 12), '#2b2b38', { at: [0, 0, -0.45], turn: [90, 0, 0] });
      for (const z of [-0.8, -0.55, -0.3, -0.05]) put(ring(0.17, 0.04, 360, 12), '#5b6272', { at: [0, 0, z], line: 0 });
      break;
    case 'paddle':
      // A bat for table tennis: red on top, black below.
      put(tube(1, 1, 0.12, 28), '#d9a866', { at: [0, 0, 0.9], shine: 0.2 });
      put(tube(0.97, 0.97, 0.1, 28), color, { at: [0, 0.08, 0.9], shine: 0.2, line: 0.5 });
      put(tube(0.97, 0.97, 0.1, 28), '#23232b', { at: [0, -0.08, 0.9], shine: 0.2, line: 0.5 });
      put(block(1.2, 0.2, 0.34, 0.08), '#d9a866', { at: [0, 0, 0.12], shine: 0.2 });
      put(tube(0.17, 0.2, 0.95, 12), '#d9a866', { at: [0, 0, -0.45], turn: [90, 0, 0], shine: 0.2 });
      break;
    case 'guitar': {
      // The strings look up, and the neck goes forward.
      const wood = darker(color, 0.45);
      for (const [z, wide] of [[-1.15, 0.92], [-0.1, 0.72]]) {
        put(tube(wide, wide, 0.44, 26), wood, { at: [0, 0, z] });
        put(tube(wide * 0.94, wide * 0.94, 0.06, 26), color, { at: [0, 0.23, z], shine: 0.8, line: 0 });
      }
      put(block(0.94, 0.44, 0.7, 0.12), wood, { at: [0, 0, -0.55], line: 0.3 });
      put(block(0.86, 0.06, 0.7, 0.02), color, { at: [0, 0.23, -0.55], shine: 0.8, line: 0 });
      put(tube(0.27, 0.27, 0.05, 20), '#2a1a12', { at: [0, 0.26, -0.2], line: 0 });
      put(ring(0.29, 0.035, 360, 20), '#ffe0a3', { at: [0, 0.27, -0.2], turn: [90, 0, 0], line: 0 });
      put(block(0.62, 0.08, 0.13, 0.03), '#2a1a12', { at: [0, 0.29, -1.2] });
      put(block(0.27, 0.13, 2, 0.04), '#5a3422', { at: [0, 0.27, 1.05] });
      for (const z of [0.5, 0.85, 1.2, 1.55, 1.85]) put(block(0.28, 0.02, 0.035, 0.005), '#ffe0a3', { at: [0, 0.345, z], line: 0 });
      for (const x of [-0.08, 0, 0.08]) put(block(0.014, 0.014, 3.2, 0.004), '#ffffff', { at: [x, 0.365, 0.42], line: 0 });
      put(block(0.44, 0.14, 0.6, 0.06), wood, { at: [0, 0.22, 2.25] });
      for (const side of [-1, 1]) for (const z of [2.08, 2.3, 2.48]) put(ball(0.065, 8), '#f4f8ff', { at: [side * 0.27, 0.22, z], line: 0.4 });
      break;
    }
    case 'hammer': {
      // The head is across, so its flat face hits.
      put(tube(0.14, 0.17, 2.9, 14), '#b5763a', { at: [0, 0, 0.75], turn: [90, 0, 0], shine: 0.2 });
      put(tube(0.2, 0.22, 0.9, 14), '#23232b', { at: [0, 0, -0.5], turn: [90, 0, 0], shine: 0.1 });
      put(block(1.5, 0.78, 0.78, 0.14), color, { at: [0, 0, 2.15], shine: 0.9 });
      for (const side of [-1, 1]) {
        put(tube(0.5, 0.5, 0.24, 20), lighter(color, 0.2), { at: [side * 0.86, 0, 2.15], turn: [0, 0, 90], shine: 1 });
        put(tube(0.42, 0.42, 0.14, 20), darker(color, 0.2), { at: [side * 0.7, 0, 2.15], turn: [0, 0, 90], shine: 0.9 });
      }
      put(block(0.5, 0.82, 0.82, 0.04), '#ffc93c', { at: [0, 0, 2.15], line: 0.4 });
      break;
    }
    case 'cake': {
      // Biscuits, cream, biscuits, cream, and a cherry on top.
      const cream = '#fff4de';
      for (const [i, y] of [-0.62, -0.22, 0.18].entries()) {
        put(block(1.7, 0.2, 1.7, 0.08), i % 2 ? darker(color, 0.12) : color, { at: [0, y, 0], turn: [0, i * 4 - 4, 0], shine: 0.15 });
        put(bend(block(1.62, 0.22, 1.62, 0.1), (p) => p.set(p.x * (1 + 0.03 * Math.sin(p.z * 9)), p.y, p.z * (1 + 0.03 * Math.sin(p.x * 8)))), cream, { at: [0, y + 0.19, 0], shine: 0.4 });
      }
      for (const [x, z] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) put(ball(0.2, 12), cream, { at: [x, 0.56, z], size: [1, 1.2, 1], shine: 0.4 });
      put(ball(0.24, 14), '#e5243b', { at: [0, 0.68, 0], shine: 1 });
      put(tube(0.02, 0.025, 0.34, 6), '#5a7a2a', { at: [0.05, 0.98, 0], turn: [0, 0, -18], line: 0.4 });
      for (const [x, z, tint] of [[-0.3, 0.25, '#ff5da2'], [0.35, 0.15, '#3fd0ff'], [0.1, -0.45, '#ffd23f'], [-0.4, -0.2, '#5fcf5a'], [0.25, 0.5, '#8f5bff']] as const) put(pill(0.035, 0.13, 6), tint, { at: [x, 0.5, z], turn: [90, x * 200, 0], line: 0 });
      break;
    }
    case 'anchor': {
      // The arms are in front, and the ring for the rope is at the back.
      const steel = { shine: 0.8 };
      put(tube(0.16, 0.19, 2.1, 14), color, { turn: [90, 0, 0], ...steel });
      put(ring(0.27, 0.09, 360, 18), lighter(color, 0.15), { at: [0, 0, -1.28], turn: [90, 0, 0], ...steel });
      put(tube(0.11, 0.11, 1.15, 12), color, { at: [0, 0, -0.72], turn: [0, 0, 90], ...steel });
      for (const side of [-1, 1]) put(ball(0.16, 10), '#ffc93c', { at: [side * 0.6, 0, -0.72], ...steel });
      put(sweep([[-0.78, 0, 0.35], [-0.56, 0, 0.78], [0, 0, 1.06], [0.56, 0, 0.78], [0.78, 0, 0.35]], [0.08, 0.16, 0.2, 0.16, 0.08]), color, steel);
      for (const side of [-1, 1]) put(cone(0.27, 0.5, 4), lighter(color, 0.15), { at: [side * 0.78, 0, 0.32], turn: [-90, side * 24, 0], size: [1, 1, 0.45], ...steel });
      break;
    }
    case 'garland':
      // It lies flat and turns. Flowers in every color, and leaves between them.
      put(ring(0.72, 0.08, 360, 30), '#3f9a45', { turn: [90, 0, 0] });
      for (let i = 0; i < 12; i++) {
        const turn = (i / 12) * Math.PI * 2;
        const tint = [color, '#ffffff', '#ffb02e', '#ff5d5d'][i % 4];
        const [x, z] = [Math.cos(turn) * 0.72, Math.sin(turn) * 0.72];
        for (let n = 0; n < 5; n++) {
          const leaf = turn + (n / 5) * Math.PI * 2;
          put(ball(0.115, 8), tint, { at: [x + Math.cos(leaf) * 0.13, 0.07, z + Math.sin(leaf) * 0.13], size: [1, 0.6, 1], shine: 0.2, line: 0.5 });
        }
        put(ball(0.075, 8), '#ffe45c', { at: [x, 0.14, z], line: 0 });
      }
      break;
    case 'sausage': {
      // Fresh from the grill, bent like a smile.
      const curve = (p: Vector3) => p.set(p.x, p.y + p.z * p.z * 0.09 - 0.1, p.z);
      put(bend(pill(0.62, 1.9, 16).rotateX(Math.PI / 2), curve), color, { shine: 0.9 });
      for (const z of [-0.85, -0.3, 0.25, 0.8]) put(ring(0.625, 0.07, 150, 16), darker(color, 0.5), { at: [0, z * z * 0.09 - 0.1, z], turn: [0, 0, 15], line: 0, shine: 0.3 });
      for (const side of [-1, 1]) {
        put(cone(0.2, 0.3, 10), darker(color, 0.25), { at: [0, 0.16, side * 1.66], turn: [side * -90, 0, 0], line: 0.5 });
      }
      put(ball(0.2, 8), lighter(color, 0.45), { at: [-0.22, 0.5, 0.4], size: [0.6, 0.4, 2.2], line: 0, shade: 0 });
      break;
    }
    case 'totem':
      // It lies in the air and points ahead, like everything that flies. The middle is thin, for a fast hand.
      for (const [z, radius, tall, tint] of [[-0.95, 0.82, 0.46, 0], [-0.52, 0.66, 0.42, 0.18], [0, 0.42, 0.72, 0], [0.52, 0.66, 0.42, 0.18], [0.95, 0.82, 0.46, 0]] as const) {
        put(tube(radius, radius, tall, 20), lighter(color, tint), { at: [0, 0, z], turn: [90, 0, 0], shine: 0.6 });
      }
      for (const [z, tint] of [[-0.95, '#e5484d'], [0.95, '#2f9bff']] as const) put(tube(0.845, 0.845, 0.14, 20), tint, { at: [0, 0, z], turn: [90, 0, 0], line: 0 });
      for (const side of [-1, 1]) put(ball(0.13, 10), '#1b1430', { at: [side * 0.24, 0.62, 0.5], size: [1, 0.6, 1.3], line: 0, shade: 0 });
      put(ring(0.2, 0.05, 160, 12), '#1b1430', { at: [0, 0.6, 0.46], turn: [90, 0, 190], line: 0 });
      break;
    case 'snot':
      // A wet ball with bumps, and strings that it pulls behind it.
      put(ball(0.86, 18), color, { at: [0, 0, 0.2], size: [1.05, 0.9, 1], shine: 1 });
      for (const [x, y, z, size] of [[0.6, 0.1, 0.35, 0.42], [-0.56, 0.2, 0.1, 0.46], [0.15, 0.5, 0.3, 0.44], [-0.2, -0.1, 0.85, 0.36], [0.35, 0.3, -0.35, 0.5]]) put(ball(size, 12), lighter(color, 0.1 + y * 0.2), { at: [x, y, z], shine: 1, line: 0 });
      for (const [x, z, size] of [[0, -0.75, 0.5], [0.05, -1.3, 0.34], [-0.03, -1.75, 0.22], [0.02, -2.15, 0.13], [0.5, -0.6, 0.3], [0.56, -1.0, 0.18], [-0.48, -0.7, 0.32], [-0.52, -1.15, 0.2], [-0.5, -1.5, 0.11]]) put(ball(size, 12), darker(color, 0.05), { at: [x, 0, z], size: [1, 0.9, 1.5], shine: 1, line: 0.4 });
      for (const [x, y, z, size] of [[-0.3, 0.66, 0.5, 0.2], [0.42, 0.62, 0.42, 0.13], [-0.05, 0.8, 0.15, 0.1]]) put(ball(size, 8), '#ffffff', { at: [x, y, z], size: [1.3, 0.5, 0.9], shine: 0, shade: 0, line: 0 });
      break;
    case 'hand': {
      // Made standing up, then laid down: fingers first and the palm up, so it is a hand from every side.
      const dark = darker(color, 0.12);
      put(ball(0.66, 18), color, { at: [0, -0.12, 0], size: [0.98, 1.02, 0.44], shine: 0.25 });
      for (const [x, y, tall, turn] of [[-0.5, 0.52, 0.42, 12], [-0.18, 0.72, 0.56, 4], [0.16, 0.7, 0.54, -4], [0.47, 0.5, 0.4, -13]]) {
        put(pill(0.18, tall, 12), color, { at: [x, y, 0], turn: [0, 0, turn], shine: 0.25 });
        put(ball(0.13, 10), lighter(color, 0.22), { at: [x * 1.12, y + tall * 0.42, 0.1], size: [1, 1.2, 0.6], line: 0 });
      }
      put(pill(0.2, 0.42, 12), color, { at: [0.76, -0.12, 0.08], turn: [0, 0, -48], shine: 0.25 });
      // Lines of the palm, and the soft part under the thumb.
      put(ball(0.3, 12), lighter(color, 0.14), { at: [0.28, -0.3, 0.2], size: [1, 1.1, 0.5], line: 0 });
      put(ball(0.26, 12), lighter(color, 0.14), { at: [-0.32, -0.26, 0.19], size: [0.9, 1.2, 0.5], line: 0 });
      put(ring(0.42, 0.025, 110, 14), dark, { at: [0.02, -0.12, 0.29], turn: [0, 0, 35], line: 0 });
      put(ring(0.36, 0.025, 90, 14), dark, { at: [0.06, -0.3, 0.3], turn: [0, 0, 60], line: 0 });
      put(tube(0.36, 0.33, 0.4, 16), color, { at: [0, -0.8, 0], size: [1, 1, 0.72] });
      put(tube(0.47, 0.5, 0.42, 18), '#d3222c', { at: [0, -1.1, 0], size: [1, 1, 0.8] });
      put(tube(0.51, 0.51, 0.13, 18), '#ffffff', { at: [0, -0.9, 0], size: [1, 1, 0.8] });
      return model.build().rotateX((115 * Math.PI) / 180).rotateZ(Math.PI);
    }
    case 'snowball': {
      const lumps = (p: Vector3) => p.multiplyScalar(1 + 0.05 * Math.sin(p.x * 6 + 1) * Math.cos(p.z * 5) + 0.05 * Math.sin(p.y * 7 + p.x * 3));
      put(bend(ball(0.95, 18), lumps), color, { shine: 0.2, shade: 0.35 });
      for (const [a, b, size] of [[0.4, 0.6, 0.36], [2.1, 0.9, 0.3], [3.8, 0.7, 0.34], [5.3, 1.2, 0.28], [1.2, 1.8, 0.32], [4.4, 2.1, 0.34]]) {
        put(ball(size, 10), a > 3 ? '#cfe6ff' : '#ffffff', { at: [Math.cos(a) * Math.sin(b) * 0.7, Math.cos(b) * 0.7, Math.sin(a) * Math.sin(b) * 0.7], shine: 0.1, line: 0 });
      }
      break;
    }
    case 'barrel': {
      // It lies on its side and rolls. Light and dark boards show that it turns.
      const boards = 12;
      for (let i = 0; i < boards; i++) {
        const turn = (i / boards) * 360;
        const r = (turn * Math.PI) / 180;
        put(bend(block(1.9, 0.2, 0.5, 0.05), (p) => { const out = 1 - (p.x / 1.02) ** 2 * 0.22; p.set(p.x, (p.y + 0.82) * out, p.z * out); }), i % 2 ? color : lighter(color, 0.16), { turn: [turn, 0, 0], at: [0, 0, 0], shade: 0.4 });
        if (i === 0) put(tube(0.13, 0.13, 0.1, 10), '#3b2416', { at: [0, Math.cos(r) * 0.95, Math.sin(r) * 0.95], turn: [turn, 0, 0] });
      }
      for (const side of [-1, 1]) {
        put(tube(0.74, 0.74, 0.08, 24), darker(color, 0.25), { at: [side * 0.86, 0, 0], turn: [0, 0, 90] });
        put(tube(0.87, 0.87, 0.16, 24), '#5b6273', { at: [side * 0.72, 0, 0], turn: [0, 0, 90], shine: 0.8, line: 0.35 });
        put(tube(0.955, 0.955, 0.15, 24), '#5b6273', { at: [side * 0.3, 0, 0], turn: [0, 0, 90], shine: 0.8, line: 0.35 });
        put(block(0.06, 0.95, 0.2, 0.02), lighter(color, 0.1), { at: [side * 0.91, 0, 0] });
      }
      break;
    }
    case 'cart':
      // The wheels touch the floor when the middle is 1 high.
      model.add(0, cartModel(color, '#e5484d', 0.62), null, { at: [0, -1, -0.62], size: 3.1 });
      break;
    case 'laptop': {
      // The keys are on the side of +z, where the hands are.
      put(block(1.7, 0.12, 1.1, 0.05), color, { at: [0, 0, 0.5], shine: 0.6 });
      put(block(1.45, 0.03, 0.55, 0.01), '#2a2733', { at: [0, 0.065, 0.36] });
      put(block(0.5, 0.03, 0.28, 0.01), lighter(color, 0.3), { at: [0, 0.065, 0.84], line: 0.3 });
      put(block(1.7, 1.12, 0.1, 0.05), color, { at: [0, 0.56, -0.2], turn: [-16, 0, 0], shine: 0.6 });
      put(block(1.5, 0.92, 0.04, 0.02), '#10251c', { at: [0, 0.57, -0.14], turn: [-16, 0, 0], line: 0 });
      for (const [i, [x, wide]] of ([[-0.35, 0.6], [-0.15, 0.7], [-0.25, 0.5], [0, 0.9], [-0.4, 0.45]] as const).entries()) {
        const y = 0.86 - i * 0.15;
        put(block(wide, 0.06, 0.03, 0.01), i % 2 ? '#ffd23f' : '#4dff9a', { at: [x, y, -0.025 - (y - 0.57) * 0.287 - 0.08], turn: [-16, 0, 0], line: 0 });
      }
      // A carrot sticker on the back.
      put(cone(0.13, 0.46, 10), '#ff8a2b', { at: [0, 0.52, -0.29], turn: [-16, 0, 180], size: [1, 1, 0.3], line: 0.4 });
      put(ball(0.1, 8), '#5fd35a', { at: [0, 0.8, -0.36], size: [1.3, 1, 0.4], line: 0.4 });
      break;
    }
    case 'pistol':
      put(block(0.42, 0.5, 1.9, 0.14), color, { at: [0, 0.35, 0.35] });
      put(block(0.34, 0.16, 1.5, 0.06), lighter(color, 0.22), { at: [0, 0.6, 0.35] });
      put(tube(0.17, 0.17, 0.3, 12), darker(color, 0.4), { at: [0, 0.38, 1.36], turn: [90, 0, 0] });
      put(block(0.38, 0.95, 0.52, 0.14), '#9a5b32', { at: [0, -0.2, -0.42], turn: [14, 0, 0] });
      put(ring(0.2, 0.06, 360, 12), darker(color, 0.25), { at: [0, -0.02, 0.12], turn: [0, 90, 0] });
      put(block(0.1, 0.14, 0.12, 0.03), '#ffcf3f', { at: [0, 0.74, 1.08] });
      break;
    case 'boulder': {
      // A lump that nobody made on purpose: every side bulges a bit differently.
      const lumps = (p: Vector3) => {
        const bulge = 1 + 0.1 * Math.sin(p.x * 4.2 + 1) * Math.cos(p.z * 3.7) + 0.08 * Math.sin(p.y * 5 + p.x * 2);
        return p.multiplyScalar(bulge);
      };
      put(bend(ball(1, 18), lumps), color, { shine: 0.35 });
      for (const [a, b, size] of [[0.4, 0.7, 0.42], [2.2, 0.95, 0.36], [3.9, 0.6, 0.4], [5.2, 1.2, 0.3], [1.3, 1.9, 0.38], [4.6, 2.2, 0.42], [3, 1.6, 0.34]]) {
        const [x, y, z] = [Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)];
        put(ball(size, 9), size > 0.37 ? darker(color, 0.22) : lighter(color, 0.16), { at: [x * 0.78, y * 0.78, z * 0.78], shine: 0.3, line: 0.6 });
      }
      break;
    }
    case 'milk':
      // It flies top first. The roof is pinched together like on every carton.
      put(block(1.3, 1.3, 1.7, 0.08), '#fbfbf7', { at: [0, 0, -0.35] });
      put(block(1.33, 1.33, 0.5, 0.08), '#3f8fd6', { at: [0, 0, -0.75], line: 0 });
      put(bend(block(1.3, 1.3, 0.62, 0.02), (p) => p.set(p.x, p.y * (p.z > 0 ? 0.14 : 1), p.z)), '#3f8fd6', { at: [0, 0, 0.78] });
      put(block(1.3, 0.16, 0.34, 0.03), '#fbfbf7', { at: [0, 0, 1.2] });
      // A cow spot on each side, and a drop that got out.
      for (const y of [-0.66, 0.66]) {
        put(ball(0.26, 10), '#2b2b38', { at: [0.22, y, 0.05], size: [1.2, 0.12, 0.9], line: 0 });
        put(ball(0.16, 8), '#2b2b38', { at: [-0.3, y, -0.2], size: [1, 0.2, 1.3], line: 0 });
      }
      put(ball(0.2, 8), color, { at: [0.5, 0.2, 1.25], shine: 1 });
      break;
    case 'jelly': {
      // Meat jelly, fresh out of its bowl: a shiny golden block with waves down the sides.
      const waves = (p: Vector3) => {
        const wave = 1 + Math.cos(Math.atan2(p.x, p.z) * 7) * 0.07 * (p.y < 0.4 ? 1 : 0);
        return p.set(p.x * wave, p.y, p.z * wave);
      };
      put(bend(tube(0.78, 1.04, 0.95, 28), waves), color, { at: [0, -0.1, 0], shine: 1 });
      put(ball(0.78, 18), lighter(color, 0.22), { at: [0, 0.36, 0], size: [1, 0.24, 1], shine: 1, line: 0 });
      // What is in it: meat, a slice of carrot and something green. Only the top looks out.
      for (const [x, z, size, turn] of [[-0.36, 0.2, 0.21, 20], [0.34, -0.3, 0.23, 70], [-0.12, -0.46, 0.16, 130]]) {
        put(ball(size, 8), '#9a4a34', { at: [x, 0.5, z], turn: [0, turn, 0], size: [1.3, 0.3, 0.8], shine: 1, line: 0 });
      }
      put(tube(0.23, 0.23, 0.07, 14), '#ff7f22', { at: [0.18, 0.55, 0.24], shine: 1, line: 0 });
      put(ball(0.13, 6), '#3f9b3c', { at: [0.02, 0.56, -0.06], turn: [0, 40, 0], size: [1.6, 0.3, 0.6], line: 0 });
      // The light on it, and pieces of meat at the sides.
      put(ball(0.2, 8), '#ffffff', { at: [-0.42, 0.5, -0.2], size: [0.7, 0.25, 1.4], turn: [0, 30, 0], line: 0 });
      for (const turn of [0.5, 1.9, 3.6, 5.1]) put(ball(0.22, 8), '#a9563a', { at: [Math.sin(turn) * 0.86, -0.05, Math.cos(turn) * 0.86], turn: [0, (turn * 180) / Math.PI, 0], size: [1.2, 0.8, 0.35], shine: 1, line: 0 });
      break;
    }
    default:
      put(ball(1, 12), color, { size: [0.82, 0.82, 1.45] });
      put(ball(0.62, 8), lighter(color, 0.65), { at: [0, 0.3, 0.15], size: [0.8, 0.8, 1.45] });
  }
  return model.build();
}
