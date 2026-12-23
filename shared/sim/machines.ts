// Things on a map that do something by themselves: jump pads, teleporters and trains.
// Where a train is depends only on the clock, so every screen knows it without asking.

import { BODY_RADIUS, ticks } from '../config.ts';
import type { GameMap, Pad, Rail } from '../maps/types.ts';
import type { Grid } from './grid.ts';

/** How far a jump pad throws somebody, in tiles, and how long that takes in seconds. */
export const PAD_REACH = 5.5;
export const PAD_FLIGHT = 0.75;
/** This close to the middle of a pad or a teleporter, it works. */
export const STEP_ON = 0.5;

export const TRAIN = {
  /** Seconds until the first one comes in, and from one to the next. */
  first: 11,
  every: 17,
  /** Seconds of warning before that. */
  warning: 2.4,
  /** Tiles per second. */
  speed: 15,
  /** In tiles. */
  length: 9.6,
  /** From the middle of the rails to the side, in tiles. */
  half: 0.62,
  damage: 3600,
} as const;

/** How long the way through the map is. */
const lengthOf = (rail: Rail, map: GameMap): number => (rail.across ? map.width : map.height);

/**
 * The train on these rails, `step` steps after the start of the match. `head` is how far its front is
 * from the start of the way, and `way` is 1 when it drives right or down. `wait` is the number of
 * seconds until it comes in, 0 while it is there.
 */
export function trainOn(rail: Rail, map: GameMap, step: number): { head: number; way: 1 | -1; wait: number } {
  const seconds = step / ticks(1) - TRAIN.first;
  const through = (lengthOf(rail, map) + TRAIN.length) / TRAIN.speed;
  const run = Math.max(0, Math.floor(seconds / TRAIN.every));
  const since = seconds - run * TRAIN.every;
  // On the rails in the middle it comes from the other side every time.
  const wayOf = (n: number): 1 | -1 => (rail.way !== 0 ? rail.way : n % 2 === 0 ? 1 : -1);
  if (since < 0) return { head: -1, way: wayOf(run), wait: -since };
  if (since < through) return { head: since * TRAIN.speed, way: wayOf(run), wait: 0 };
  return { head: -1, way: wayOf(run + 1), wait: TRAIN.every - since };
}

/** Seconds until the front of the train gets to a place on the rails. Less than 0 while it passes, Infinity when it is not close. */
export function trainComes(rail: Rail, map: GameMap, step: number, along: number): number {
  const { head, way, wait } = trainOn(rail, map, step);
  const way1 = way === 1 ? along : lengthOf(rail, map) - along;
  if (wait > TRAIN.warning) return Infinity;
  if (wait > 0) return wait + way1 / TRAIN.speed;
  const left = (way1 - head) / TRAIN.speed;
  return left < -TRAIN.length / TRAIN.speed ? Infinity : left;
}

/** Where a jump pad throws you. */
export const landingOf = (grid: Grid, pad: Pad): { x: number; y: number } => grid.nearestFit(pad.x + pad.dx * PAD_REACH, pad.y + pad.dy * PAD_REACH, BODY_RADIUS);

/** Tells the grid where somebody ends up who steps on a jump pad or a teleporter. For finding the way. */
export function connect(grid: Grid, map: GameMap): void {
  const tile = (x: number, y: number) => Math.floor(y) * grid.width + Math.floor(x);
  for (const pad of map.pads) {
    const { x, y } = landingOf(grid, pad);
    grid.launches.set(tile(pad.x, pad.y), tile(x, y));
  }
  for (const portal of map.portals) {
    const other = map.portals[portal.to];
    grid.launches.set(tile(portal.x, portal.y), tile(other.x, other.y));
  }
}
