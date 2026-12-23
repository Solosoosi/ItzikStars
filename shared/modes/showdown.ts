import { ticks } from '../config.ts';
import { distance } from '../math.ts';
import { Tile } from '../sim/grid.ts';
import type { ModeDef, ModeResult } from './types.ts';

const BOX_HP = 4000;
/** Seconds before the storm starts to close in, and until nothing is left. */
const STORM_START = 20;
const STORM_END = 140;

export const showdown: ModeDef = {
  id: 'showdown',
  name: 'Last One Standing',
  goal: 'Break crates to get stronger, stay out of the storm and be the last one left',
  hebrew: { name: 'האחרון שנשאר', goal: 'שוברים ארגזים כדי להתחזק, בורחים מהסערה ונשארים אחרונים' },
  teams: false,
  respawn: null,

  create(world) {
    const { width, height } = world.map;
    const places: Record<number, number> = {};
    let result: ModeResult | null = null;
    for (const box of world.map.boxes) world.addBox(box.x, box.y, BOX_HP);
    const bushes = world.map.tiles.flatMap((tile, i) =>
      tile === Tile.Bush ? [{ x: (i % width) + 0.5, y: Math.floor(i / width) + 0.5 }] : [],
    );

    const played = () => Math.max(0, (world.tick - world.frozenUntil) / ticks(1));
    /** How many tiles the storm has eaten from every side. */
    const stormDepth = () => {
      const t = (played() - STORM_START) / (STORM_END - STORM_START);
      return t <= 0 ? 0 : Math.min(1, t) * (Math.min(width, height) / 2);
    };
    const inStorm = (x: number, y: number, margin = 0) => {
      const depth = stormDepth() + margin;
      if (depth <= 0) return false;
      return x < depth || y < depth || x > width - depth || y > height - depth;
    };
    const alive = () => world.fighters.filter((f) => f.alive);

    return {
      get result() {
        return result;
      },

      step() {
        if (world.tick < world.frozenUntil) return;
        // The storm hurts once a second, and more as the match goes on.
        if ((world.tick - world.frozenUntil) % ticks(1) === 0) {
          const damage = 500 + played() * 12;
          for (const f of alive()) if (inStorm(f.x, f.y)) world.hurt(f, damage, null, false);
        }
        const left = alive();
        if (left.length <= 1) {
          const winner = left[0] ?? world.fighters.find((f) => places[f.id] === 1) ?? null;
          if (winner) places[winner.id] = 1;
          result = { winner: winner ? winner.team : -1, places };
        }
      },

      onKnockout(victim) {
        places[victim.id] = alive().length + 1;
        const drops = 1 + Math.floor(victim.power / 2);
        for (let i = 0; i < drops; i++) world.dropPickup('power', victim.x, victim.y, 1.2);
      },

      state() {
        const depth = Math.round(stormDepth() * 100) / 100;
        return {
          time: -1,
          score: [alive().length, world.fighters.length],
          ...(depth > 0 && { safe: [depth, depth, width - depth, height - depth] as [number, number, number, number] }),
        };
      },

      objective(f) {
        const middle = { x: width / 2, y: height / 2 };
        if (played() > STORM_START - 4 && inStorm(f.x, f.y, 2.5)) return { ...middle, rank: 'critical' };
        const nearest = <T extends { x: number; y: number }>(things: T[], within: number): T | null => {
          let best: T | null = null;
          let bestDistance = within;
          for (const thing of things) {
            const d = distance(f.x, f.y, thing.x, thing.y);
            if (d < bestDistance && !inStorm(thing.x, thing.y, 1)) {
              best = thing;
              bestDistance = d;
            }
          }
          return best;
        };
        const cube = nearest(world.pickups, 9);
        if (cube) return { x: cube.x, y: cube.y, rank: 'important' };
        const box = nearest(
          world.structures.filter((s) => s.kind === 'box'),
          played() < 60 ? 16 : 7,
        );
        if (box) return { x: box.x, y: box.y, rank: 'idle' };
        // Nothing left to collect: hide in a bush for a while, then go looking for trouble.
        const strong = f.hp > f.maxHp * 0.6 && played() > 50;
        const next = strong
          ? nearest(
              world.fighters.filter((o) => o.alive && o !== f),
              14,
            )
          : nearest(bushes, 20);
        return { ...(next ? { x: next.x, y: next.y } : middle), rank: 'idle' };
      },

      // Everyone minds their own crates first and gets braver as the storm closes in.
      fightRange: () => 3.5 + Math.min(7.5, played() / 10),
    };
  },
};
