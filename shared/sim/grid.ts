// The tile grid of a match and everything about bumping into it.
// Both the server and the player's own screen use this same code, which is why
// your brawler moves instantly on your phone and still agrees with the server.

import { toRad } from '../math.ts';

export const Tile = {
  Floor: 0,
  /** Stone. Some supers can break it. */
  Wall: 1,
  /** Wood. Same as stone, just looks different. */
  Crate: 2,
  /** Nothing breaks this. */
  Solid: 3,
  /** Hides whoever stands in it. */
  Bush: 4,
  /** Blocks walking, not shooting. */
  Water: 5,
  /** The floor under a power box, blocked until the box breaks. */
  Box: 6,
} as const;

type BlockTest = (tile: number) => boolean;

export const blocksWalking: BlockTest = (t) => t !== Tile.Floor && t !== Tile.Bush;
/** For somebody with a gadget who walks on top of walls. */
export const blocksClimbing: BlockTest = (t) => t === Tile.Solid || t === Tile.Water || t === Tile.Box;
export const blocksShots: BlockTest = (t) => t === Tile.Wall || t === Tile.Crate || t === Tile.Solid;
export const isBreakable: BlockTest = (t) => t === Tile.Wall || t === Tile.Crate || t === Tile.Bush;

export class Grid {
  readonly width: number;
  readonly height: number;
  readonly tiles: Uint8Array;

  constructor(width: number, height: number, tiles: ArrayLike<number>) {
    this.width = width;
    this.height = height;
    this.tiles = Uint8Array.from(tiles);
  }

  /** The tile at a column and row. Everything outside the map is solid. */
  tile(column: number, row: number): number {
    if (column < 0 || row < 0 || column >= this.width || row >= this.height) return Tile.Solid;
    return this.tiles[row * this.width + column];
  }

  tileAt(x: number, y: number): number {
    return this.tile(Math.floor(x), Math.floor(y));
  }

  set(index: number, tile: number): void {
    this.tiles[index] = tile;
  }

  inBush(x: number, y: number): boolean {
    return this.tileAt(x, y) === Tile.Bush;
  }

  /** True when a circle fits here without touching anything that blocks walking. */
  fits(x: number, y: number, radius: number): boolean {
    for (let row = Math.floor(y - radius); row <= Math.floor(y + radius); row++) {
      for (let column = Math.floor(x - radius); column <= Math.floor(x + radius); column++) {
        if (!blocksWalking(this.tile(column, row))) continue;
        const nearX = Math.max(column, Math.min(x, column + 1));
        const nearY = Math.max(row, Math.min(y, row + 1));
        if (Math.hypot(x - nearX, y - nearY) < radius - 1e-6) return false;
      }
    }
    return true;
  }

  /** The closest place to (x, y) where a circle fits. Used for landings and drops. */
  nearestFit(x: number, y: number, radius: number): { x: number; y: number } {
    if (this.fits(x, y, radius)) return { x, y };
    let best: { x: number; y: number } | null = null;
    let bestDistance = Infinity;
    // Look at tile centers in growing squares until something fits.
    const column = Math.floor(x);
    const row = Math.floor(y);
    for (let ring = 0; ring < Math.max(this.width, this.height); ring++) {
      for (let r = row - ring; r <= row + ring; r++) {
        for (let c = column - ring; c <= column + ring; c++) {
          if (Math.max(Math.abs(r - row), Math.abs(c - column)) !== ring) continue;
          if (blocksWalking(this.tile(c, r))) continue;
          const d = Math.hypot(c + 0.5 - x, r + 0.5 - y);
          if (d < bestDistance) {
            bestDistance = d;
            best = { x: c + 0.5, y: r + 0.5 };
          }
        }
      }
      // One more ring could still hold something closer, but no more than that.
      if (best && ring >= bestDistance) return best;
    }
    return best ?? { x, y };
  }

  /** Walks the straight line from a to b. Returns where it is stopped, or null when it is clear. */
  cast(ax: number, ay: number, bx: number, by: number, blocks: BlockTest): { x: number; y: number } | null {
    let column = Math.floor(ax);
    let row = Math.floor(ay);
    const endColumn = Math.floor(bx);
    const endRow = Math.floor(by);
    const dx = bx - ax;
    const dy = by - ay;
    const stepX = dx > 0 ? 1 : -1;
    const stepY = dy > 0 ? 1 : -1;
    const perX = dx === 0 ? Infinity : Math.abs(1 / dx);
    const perY = dy === 0 ? Infinity : Math.abs(1 / dy);
    let nextX = dx === 0 ? Infinity : (dx > 0 ? column + 1 - ax : ax - column) * perX;
    let nextY = dy === 0 ? Infinity : (dy > 0 ? row + 1 - ay : ay - row) * perY;
    let t = 0;
    for (;;) {
      if (blocks(this.tile(column, row))) return { x: ax + dx * t, y: ay + dy * t };
      if (column === endColumn && row === endRow) return null;
      if (nextX < nextY) {
        t = nextX;
        nextX += perX;
        column += stepX;
      } else {
        t = nextY;
        nextY += perY;
        row += stepY;
      }
      if (t > 1) return null;
    }
  }

  /** Nothing between the two points stops a shot. Walls that somebody stands on top of do not count. */
  clearShot(ax: number, ay: number, bx: number, by: number): boolean {
    const from = this.offWall(ax, ay, bx, by);
    const to = this.offWall(bx, by, ax, ay);
    return this.cast(from.x, from.y, to.x, to.y, blocksShots) === null;
  }

  /** On top of a wall: the first spot next to it on the way from a to b. Otherwise just a. */
  offWall(ax: number, ay: number, bx: number, by: number): { x: number; y: number } {
    if (!blocksShots(this.tileAt(ax, ay))) return { x: ax, y: ay };
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.1);
    for (let i = 1; i < steps; i++) {
      const [x, y] = [ax + ((bx - ax) * i) / steps, ay + ((by - ay) * i) / steps];
      if (!blocksShots(this.tileAt(x, y))) return { x, y };
    }
    return { x: bx, y: by };
  }

  /** A body of this radius can walk the straight line. */
  clearWalk(ax: number, ay: number, bx: number, by: number, radius: number): boolean {
    const length = Math.hypot(bx - ax, by - ay);
    if (length < 1e-6) return true;
    const sideX = (-(by - ay) / length) * radius;
    const sideY = ((bx - ax) / length) * radius;
    return (
      this.cast(ax, ay, bx, by, blocksWalking) === null &&
      this.cast(ax + sideX, ay + sideY, bx + sideX, by + sideY, blocksWalking) === null &&
      this.cast(ax - sideX, ay - sideY, bx - sideX, by - sideY, blocksWalking) === null
    );
  }
}

/** Where a teleport ends: `tiles` ahead, or closer when the map ends before that. */
export function teleportSpot(grid: Grid, x: number, y: number, degrees: number, tiles: number, radius: number): { x: number; y: number } {
  const dx = Math.cos(toRad(degrees));
  const dy = Math.sin(toRad(degrees));
  for (let away = tiles; away > 0.4; away -= 0.2) {
    const [toX, toY] = [x + dx * away, y + dy * away];
    if (toX > radius && toY > radius && toX < grid.width - radius && toY < grid.height - radius) return grid.nearestFit(toX, toY, radius);
  }
  return { x, y };
}

/** Longest move checked at once. Smaller than a body, so nothing jumps through a wall. */
const STEP = 0.2;

/** Moves a circle and slides it along whatever `blocks` it. */
export function slide(
  grid: Grid,
  x: number,
  y: number,
  dx: number,
  dy: number,
  radius: number,
  blocks: BlockTest = blocksWalking,
): { x: number; y: number } {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / STEP));
  for (let i = 0; i < steps; i++) {
    x += dx / steps;
    y += dy / steps;
    // Always fix the deepest overlap first. Along a flat row of tiles that is the
    // face itself, so the seams between tiles never catch the body.
    for (let pass = 0; pass < 4; pass++) {
      let deepest = radius - 1e-9;
      let pushX = 0;
      let pushY = 0;
      for (let row = Math.floor(y - radius); row <= Math.floor(y + radius); row++) {
        for (let column = Math.floor(x - radius); column <= Math.floor(x + radius); column++) {
          if (!blocks(grid.tile(column, row))) continue;
          const nearX = Math.max(column, Math.min(x, column + 1));
          const nearY = Math.max(row, Math.min(y, row + 1));
          const gapX = x - nearX;
          const gapY = y - nearY;
          const gap = Math.hypot(gapX, gapY);
          if (gap >= deepest) continue;
          deepest = gap;
          if (gap > 1e-9) {
            pushX = (gapX / gap) * (radius - gap);
            pushY = (gapY / gap) * (radius - gap);
          } else {
            // The center is inside the tile: leave through the closest side.
            const left = x - column;
            const right = column + 1 - x;
            const up = y - row;
            const down = row + 1 - y;
            const out = Math.min(left, right, up, down);
            pushX = out === left ? -(left + radius) : out === right ? right + radius : 0;
            pushY = pushX !== 0 ? 0 : out === up ? -(up + radius) : down + radius;
          }
        }
      }
      if (pushX === 0 && pushY === 0) break;
      x += pushX;
      y += pushY;
    }
  }
  return { x, y };
}
