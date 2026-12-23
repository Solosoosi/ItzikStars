import type { Vector3 } from 'three';
import type { Look } from '../../../../shared/brawlers/types.ts';
import type { Sculpture } from '../sculpt.ts';

/** The bones of a character. Right means the character's own right hand. */
export const Bone = { Hips: 0, Chest: 1, Head: 2, ArmR: 3, ArmL: 4, LegR: 5, LegL: 6 } as const;

/** Radius of a head. The head's own middle sits this far above the neck. */
export const HEAD = 0.31;

export interface Body {
  look: Look;
  model: Sculpture;
  /** Half the width of the chest. */
  half: number;
  chest: number;
  legs: number;
  arms: number;
  origins: Vector3[];
}
