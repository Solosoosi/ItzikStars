import type { Vector3 } from 'three';
import type { Look } from '../../../../shared/brawlers/types.ts';
import type { Sculpture } from '../sculpt.ts';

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
} as const;

/** Which bone hangs on which. */
export const PARENTS: number[] = [-1, 0, 1, 1, 1, 0, 0, 3, 4, 7, 8, 5, 6, 2, 2, 1];

/** Radius of a head. The head's own middle sits this far above the neck. */
export const HEAD = 0.3;

export interface Body {
  look: Look;
  model: Sculpture;
  /** Half the width of the chest. */
  half: number;
  chest: number;
  /** Length of the whole leg, and of the upper and the lower arm. */
  legs: number;
  arm: number;
  origins: Vector3[];
}

/** The outline of the upper body seen from the front: height and half the width. */
export const torsoProfile = (half: number, chest: number): [number, number][] => [
  [-0.055, half * 0.6],
  [-0.03, half * 0.93],
  [chest * 0.22, half * 0.93],
  [chest * 0.5, half * 0.99],
  [chest * 0.72, half * 1.06],
  [chest * 0.9, half * 0.86],
  [chest * 1.02, half * 0.42],
  [chest * 1.05, 0.02],
];

/** How deep the upper body is, compared to its width. */
export const TORSO_DEPTH = 0.74;
