// How computer players find their way around walls.

import { BODY_RADIUS } from '../config.ts';
import { distance, headingTo } from '../math.ts';
import { type Fighter, walkingSpeed } from './fighter.ts';
import { blocksWalking, type Grid } from './grid.ts';
import type { World } from './world.ts';

/** Leads one fighter to a spot, and remembers the way there. */
export class Guide {
  private readonly world: World;
  private readonly fighter: Fighter;
  private way: Float32Array | null = null;
  private wayTile = -1;
  private lastX = 0;
  private lastY = 0;
  private stuckFor = 0;

  constructor(world: World, fighter: Fighter) {
    this.world = world;
    this.fighter = fighter;
  }

  /** Walking against something? Then forget the shortcut and follow the path tile by tile. */
  checkStuck(): void {
    const { fighter: f } = this;
    const moved = distance(f.x, f.y, this.lastX, this.lastY);
    this.lastX = f.x;
    this.lastY = f.y;
    this.stuckFor = moved < walkingSpeed(f, this.world.tick) / 90 ? this.stuckFor + 1 : 0;
  }

  /** The direction to walk in, to get to a spot. */
  headingTo(goalX: number, goalY: number): number {
    const { fighter: f, world } = this;
    const { grid } = world;
    // The goal can be inside something, like a crate. Then go right next to it.
    const { x, y } = blocksWalking(grid.tileAt(goalX, goalY)) ? grid.nearestFit(goalX, goalY, BODY_RADIUS) : { x: goalX, y: goalY };
    if (this.stuckFor < 6 && grid.clearWalk(f.x, f.y, x, y, BODY_RADIUS)) {
      return Math.round(headingTo(f.x, f.y, x, y)) % 360;
    }
    const goalTile = Math.floor(y) * grid.width + Math.floor(x);
    if (!this.way || this.wayTile !== goalTile || world.tick % 45 === f.id) {
      this.way = distancesTo(grid, goalTile);
      this.wayTile = goalTile;
    }
    // Follow the falling numbers for a few tiles, then walk to the farthest one in a straight line.
    let column = Math.floor(f.x);
    let row = Math.floor(f.y);
    let aim = { x: column + 0.5, y: row + 0.5 };
    for (let i = 0; i < 6; i++) {
      const next = downhill(grid, this.way, column, row);
      if (!next) break;
      column = next.column;
      row = next.row;
      const spot = { x: column + 0.5, y: row + 0.5 };
      if (i > 0 && !grid.clearWalk(f.x, f.y, spot.x, spot.y, BODY_RADIUS)) break;
      aim = spot;
      if (this.stuckFor >= 6) break;
    }
    return Math.round(headingTo(f.x, f.y, aim.x, aim.y)) % 360;
  }
}

const AROUND = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/** For every tile: how many steps it is away from the goal. Tiles that cannot get there stay at Infinity. */
export function distancesTo(grid: Grid, goalTile: number): Float32Array {
  const { width, height } = grid;
  const steps = new Float32Array(width * height).fill(Infinity);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  steps[goalTile] = 0;
  queue[tail++] = goalTile;
  const reach = (tile: number, count: number) => {
    if (steps[tile] !== Infinity) return;
    steps[tile] = count;
    queue[tail++] = tile;
  };
  /** From where jump pads and teleporters bring you to a tile. */
  const sources = new Map<number, number[]>();
  for (const [from, to] of grid.launches) sources.set(to, [...(sources.get(to) ?? []), from]);
  while (head < tail) {
    const tile = queue[head++];
    const column = tile % width;
    const row = (tile - column) / width;
    if (!grid.launches.has(tile)) for (const from of sources.get(tile) ?? []) reach(from, steps[tile] + 1);
    // Straight steps only: the diagonal shortcuts are taken when following the path.
    for (let i = 0; i < 4; i++) {
      const c = column + AROUND[i][0];
      const r = row + AROUND[i][1];
      if (blocksWalking(grid.tile(c, r))) continue;
      const next = r * width + c;
      // Nobody walks over a jump pad or a teleporter. But whoever comes out there can go on.
      if (grid.launches.has(next)) for (const from of sources.get(next) ?? []) reach(from, steps[tile] + 2);
      else reach(next, steps[tile] + 1);
    }
  }
  return steps;
}

function downhill(grid: Grid, steps: Float32Array, column: number, row: number): { column: number; row: number } | null {
  let best = steps[row * grid.width + column];
  let found: { column: number; row: number } | null = null;
  for (const [dc, dr] of AROUND) {
    const c = column + dc;
    const r = row + dr;
    if (blocksWalking(grid.tile(c, r))) continue;
    // Do not squeeze diagonally between two walls.
    if (dc !== 0 && dr !== 0 && (blocksWalking(grid.tile(c, row)) || blocksWalking(grid.tile(column, r)))) continue;
    const value = steps[r * grid.width + c];
    if (value < best) {
      best = value;
      found = { column: c, row: r };
    }
  }
  return found;
}
