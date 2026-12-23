import type { Vector3 } from 'three';
import type { BodyShape, Look } from '../../../../shared/brawlers/types.ts';
import { ease, type Sculpture } from '../sculpt.ts';
import { between, Form } from './form.ts';

/** The bones of a character. Right means the character's own right side. */
export const Bone = {
  Hips: 0,
  Chest: 1,
  Head: 2,
  ArmR: 3,
  ArmL: 4,
  LegR: 5,
  LegL: 6,
  ForeR: 7,
  ForeL: 8,
  HandR: 9,
  HandL: 10,
  ShinR: 11,
  ShinL: 12,
  /** Closes the eyes. */
  Lids: 13,
  /** Hair that swings: ponytails and long hair. */
  Tail: 14,
  /** Capes and scarves. */
  Cape: 15,
  /** A spring between the body and the head. It stretches from 0 to 1 upwards. */
  Spring: 16,
  /** Things that move around the head by themselves: steam and stars. */
  Halo: 17,
} as const;

/** Which bone hangs on which. */
export const PARENTS: number[] = [-1, 0, 1, 1, 1, 0, 0, 3, 4, 7, 8, 5, 6, 2, 2, 1, 1, 2];

/** Radius of a head. The head's own middle sits this far above the neck. */
export const HEAD = 0.3;

/** The measures of a body, in tiles. */
export interface Frame {
  /** Height of the hips above the ground. */
  hips: number;
  /** Half the width of the chest. */
  half: number;
  /** From the hips to the neck. */
  chest: number;
  /** Length of a leg from its joint, and of the upper arm. */
  legs: number;
  arm: number;
  /** Where a shoulder and a leg joint are: to the side, and how high. */
  shoulder: [x: number, y: number];
  hip: [x: number, y: number];
  shape: BodyShape;
}

export interface Body extends Frame {
  look: Look;
  model: Sculpture;
  origins: Vector3[];
}

/** How much wider than normal somebody is at a height from 0 (waist) to 1 (neck). */
export function widthAt({ shoulders = 0, belly = 0 }: BodyShape, height: number): number {
  const round = (height - 0.26) / 0.34;
  return 1 + shoulders * (0.42 * ease(0.2, 0.74, height) * (1 - 0.35 * ease(0.86, 1, height)) - 0.1 * (1 - ease(0, 0.5, height))) + belly * 0.5 * Math.exp(-round * round);
}

/** The upper body from the hips to the neck. */
export function torsoForm({ hips, half, chest, shape }: Frame): Form {
  const { shoulders = 0, belly = 0 } = shape;
  const strong = Math.max(0, shoulders - 0.3);
  /** Height (0 is the waist, 1 the neck), then half the width, the depth in front and behind. */
  const slices: [number, number, number, number][] = [
    [-0.36, 0.55, 0.4, 0.42],
    [-0.3, 0.82, 0.6, 0.64],
    [-0.12, 0.93, 0.66, 0.7],
    [0.06, 0.86, 0.61, 0.62],
    [0.26, 0.83, 0.6, 0.57],
    [0.48, 0.92, 0.67, 0.6],
    [0.68, 1.02, 0.73, 0.66],
    [0.82, 0.98, 0.68, 0.68],
    [0.92, 0.74, 0.56, 0.62],
    [1.0, 0.48, 0.42, 0.5],
    [1.08, 0.38, 0.36, 0.4],
    [1.3, 0.36, 0.35, 0.36],
  ];
  return new Form(
    slices.map(([y, wide, front, back]) => {
      const more = widthAt(shape, y);
      const round = belly * Math.exp(-(((y - 0.2) / 0.34) ** 2)) * 0.35;
      const breast = strong * 0.34 * Math.exp(-(((y - 0.68) / 0.2) ** 2));
      return { y: hips + y * chest, z: -0.004, wide: wide * half * more, front: (front * (0.45 + more * 0.55) + round + breast) * half, back: back * (0.4 + more * 0.6) * half };
    }),
    between(Bone.Hips, Bone.Chest, hips + chest * 0.12, chest * 0.2),
    2.35,
  );
}

/** How thick arms are, compared to normal ones. */
export const armSize = (shape: BodyShape): number => shape.arms ?? 1;

/** An arm that hangs straight down. `side` is 1 for the left one. */
export function armForm({ shoulder: [x, y], arm, shape }: Frame, side: 1 | -1): Form {
  const size = armSize(shape);
  const r = 0.05 * size;
  const strong = Math.max(0, size - 1);
  const elbow = y - arm;
  const inward = -side * Math.min(0.06, r * 0.75);
  /** Height, thickness, and how far it leans to the body. Strong arms get big muscles. */
  const slices = [
    { y: elbow - arm * 1.02, wide: r * 0.62 },
    { y: elbow - arm * 0.9, wide: r * 0.72 },
    { y: elbow - arm * 0.6, wide: r * (0.88 + strong * 0.2) },
    { y: elbow - arm * 0.28, wide: r * (1.0 + strong * 0.36) },
    { y: elbow, wide: r * (0.84 + strong * 0.06) },
    { y: elbow + arm * 0.34, wide: r * (0.96 + strong * 0.34), z: strong * r * 0.16 },
    { y: elbow + arm * 0.68, wide: r * (1.02 + strong * 0.18), z: strong * r * 0.1 },
    { y, wide: r * (1.14 + strong * 0.42), x: x * side + inward * 0.1 },
    { y: y + r * 0.6, wide: r * (0.96 + strong * 0.34), x: x * side + inward * 0.5 },
    { y: y + r * 0.98, wide: r * 0.62, x: x * side + inward * 1.05 },
    { y: y + r * 1.12, wide: r * 0.08, x: x * side + inward * 1.35 },
  ].map((slice) => ({ x: x * side, ...slice }));
  const [chest, upper, fore] = side > 0 ? [Bone.Chest, Bone.ArmL, Bone.ForeL] : [Bone.Chest, Bone.ArmR, Bone.ForeR];
  const soft = 0.028 + r * 0.4;
  return new Form(slices, (p) => (p.y < elbow + soft * 1.5 ? [fore, upper, ease(elbow - soft, elbow + soft, p.y)] : [upper, chest, 0.5 * ease(y - r * 0.1, y + r * 1.25, p.y)]));
}

/** A leg from the ankle to the hip. */
export function legForm({ hip: [x, y], legs, shape }: Frame, side: 1 | -1): Form {
  const r = 0.066 * (shape.thighs ?? 1);
  const part = legs / 2;
  const knee = y - part;
  const slices = [
    { y: knee - part * 1.0, wide: r * 0.62 },
    { y: knee - part * 0.72, wide: r * 0.6 },
    { y: knee - part * 0.36, wide: r * 0.82, z: -0.006 },
    { y: knee, wide: r * 0.84, z: 0.004 },
    { y: knee + part * 0.5, wide: r * 1.02, z: 0.004 },
    { y: y - part * 0.06, wide: r * 1.2 },
    { y: y + 0.05, wide: r * 1.1, x: x * side * 0.86 },
    { y: y + 0.075, wide: r * 0.6, x: x * side * 0.8 },
  ].map((slice) => ({ x: x * side, ...slice }));
  const [thigh, shin] = side > 0 ? [Bone.LegL, Bone.ShinL] : [Bone.LegR, Bone.ShinR];
  const soft = part * 0.28;
  return new Form(slices, (p) => (p.y < knee + soft * 1.4 ? [shin, thigh, ease(knee - soft, knee + soft, p.y)] : [thigh, Bone.Hips, 0.65 * ease(y - part * 0.3, y + 0.05, p.y)]));
}
