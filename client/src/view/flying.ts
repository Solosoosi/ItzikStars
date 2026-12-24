// The models of things that fly through the air. Most of them are made in looks/items.ts.
// A friend is made from the brawler, so whoever changes how they look changes here as well.

import type { BufferGeometry } from 'three';
import { findBrawler } from '../../../shared/brawlers/index.ts';
import type { ProjectileLook } from '../../../shared/brawlers/types.ts';
import { Character } from './character.ts';
import { projectileShape } from './looks/items.ts';
import { withDetail } from './sculpt.ts';

/** `detail` is for things. A friend is made of many small parts and gets less. */
export function flyingThing({ shape, color, friend }: ProjectileLook, detail: number): BufferGeometry {
  const who = shape === 'friend' && friend ? findBrawler(friend) : undefined;
  if (!who) return withDetail(detail, () => projectileShape(shape, color));
  const character = new Character(who, { detail: detail * 0.55, plain: true });
  const frozen = character.frozen();
  character.dispose();
  return detail < 1 ? coarse(frozen, 0.085) : frozen;
}

/**
 * How big a model really is, with the line of this thickness around it: half its width, and how far it
 * sticks out in front. Shots are drawn so that `wide` is exactly the size that hits.
 */
export function measure(geometry: BufferGeometry, line: number): { wide: number; nose: number } {
  const { position, normal, aFinish } = geometry.attributes;
  let [wide, nose] = [0.01, 0];
  for (let i = 0; i < position.count; i++) {
    const edge = line * (aFinish ? aFinish.getY(i) : 1);
    wide = Math.max(wide, Math.abs(position.getX(i) + normal.getX(i) * edge));
    nose = Math.max(nose, position.getZ(i) + normal.getZ(i) * edge);
  }
  return { wide, nose };
}

/**
 * Melts corners of the same color together when they are closer than `cell`. Several friends can be
 * in the air at once, and from far away nobody sees the difference.
 */
function coarse(geometry: BufferGeometry, cell: number): BufferGeometry {
  const { position, color } = geometry.attributes;
  const index = geometry.getIndex();
  if (!index) return geometry;
  const first = new Map<string, number>();
  const corner = (i: number): number => {
    const key = [position.getX(i) / cell, position.getY(i) / cell, position.getZ(i) / cell, color.getX(i) * 12, color.getY(i) * 12, color.getZ(i) * 12].map(Math.round).join();
    const known = first.get(key);
    if (known === undefined) first.set(key, i);
    return known ?? i;
  };
  const faces: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [corner(index.getX(i)), corner(index.getX(i + 1)), corner(index.getX(i + 2))];
    if (a !== b && b !== c && c !== a) faces.push(a, b, c);
  }
  geometry.setIndex(faces);
  return geometry;
}
