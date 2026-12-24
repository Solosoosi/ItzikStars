// One step of somebody who walks. The server and the player's own screen use the same code.

import { BODY_RADIUS, DT } from '../config.ts';
import { toRad } from '../math.ts';
import { blocksClimbing, blocksWalking, type Grid, slide, Tile } from './grid.ts';

/** How much of the way to the wanted speed somebody gets on ice in one step. On the floor it is all of it. */
const GRIP = 0.055;

export interface Walker {
  x: number;
  y: number;
  /** Tiles per second. Only ice remembers it. */
  vx: number;
  vy: number;
}

/** The speed after one more step in this direction (degrees, -1 stands still). */
export function pace(grid: Grid, { x, y, vx, vy }: Walker, move: number, speed: number): { vx: number; vy: number } {
  const heading = toRad(move);
  const [wantX, wantY] = move < 0 ? [0, 0] : [Math.cos(heading) * speed, Math.sin(heading) * speed];
  if (grid.tileAt(x, y) !== Tile.Ice) return { vx: wantX, vy: wantY };
  const [nx, ny] = [vx + (wantX - vx) * GRIP, vy + (wantY - vy) * GRIP];
  return Math.hypot(nx, ny) < 0.05 ? { vx: 0, vy: 0 } : { vx: nx, vy: ny };
}

/** Where they are after one step, and how fast. `climbs`: on top of the walls. */
export function walk(grid: Grid, from: Walker, move: number, speed: number, climbs = false): Walker {
  const { vx, vy } = pace(grid, from, move, speed);
  if (vx === 0 && vy === 0) return { x: from.x, y: from.y, vx, vy };
  const { x, y } = slide(grid, from.x, from.y, vx * DT, vy * DT, BODY_RADIUS, climbs ? blocksClimbing : blocksWalking);
  // A wall stops whoever slides into it.
  return grid.tileAt(x, y) === Tile.Ice ? { x, y, vx: (x - from.x) / DT, vy: (y - from.y) / DT } : { x, y, vx, vy };
}
