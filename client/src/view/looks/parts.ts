import type { Vector3 } from 'three';
import type { BodyShape, Look } from '../../../../shared/brawlers/types.ts';
import { ease, type Sculpture } from '../sculpt.ts';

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

/** The measures of the upper body. */
export interface Frame {
  /** Half the width of the chest. */
  half: number;
  chest: number;
  shape: BodyShape;
}

export interface Body extends Frame {
  look: Look;
  model: Sculpture;
  /** Length of the whole leg, and of the upper and the lower arm. */
  legs: number;
  arm: number;
  origins: Vector3[];
}

/** How much wider than normal somebody is at a height from 0 (waist) to 1 (neck). */
export function widthAt({ shoulders = 0, belly = 0 }: BodyShape, height: number): number {
  const round = (height - 0.26) / 0.34;
  return 1 + shoulders * (0.4 * ease(0.25, 0.78, height) - 0.14 * (1 - ease(0, 0.5, height))) + belly * 0.5 * Math.exp(-round * round);
}

/** The outline of the upper body seen from the front: height and half the width. */
export const torsoProfile = ({ half, chest, shape }: Frame): [number, number][] =>
  (
    [
      [-0.06 / chest, 0.62],
      [-0.036 / chest, 0.95],
      [0.2, 0.91],
      [0.34, 0.935],
      [0.48, 0.98],
      [0.6, 1.04],
      [0.72, 1.09],
      [0.86, 0.99],
      [0.96, 0.68],
      [1.04, 0.4],
      [1.08, 0.02 / half],
    ] as [number, number][]
  ).map(([y, r]) => [y * chest, r * half * (r < 0.3 ? 1 : widthAt(shape, y))]);

/** How deep the upper body is, compared to its width. */
export const TORSO_DEPTH = 0.74;
