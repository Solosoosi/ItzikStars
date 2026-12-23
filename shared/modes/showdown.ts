import { ticks } from '../config.ts';
import { distance } from '../math.ts';
import { Tile } from '../sim/grid.ts';
import type { ModeDef, ModeResult } from './types.ts';

const BOX_HP = 4000;
/** Seconds before the storm starts to close in, and until nothing is left. */
const STORM_START = 20;
const STORM_END = 140;

/** Seconds until you are back, while somebody of your small team is still in. */
const BACK = 15;
/** Computer players do not walk farther away from their partner than this. */
const LEASH = 6;

/** The storm, the crates, and one player or one small team left at the end. */
const lastStanding = (words: Pick<ModeDef, 'id' | 'name' | 'goal' | 'hebrew' | 'group'>): ModeDef => ({
  ...words,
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
    /** Teams that are still in. Without small teams everybody is their own team. */
    const teamsIn = () => new Set(alive().map((f) => f.team)).size;
    const teams = new Set(world.fighters.map((f) => f.team)).size;

    return {
      places,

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
        if (teamsIn() <= 1) {
          const winner = alive()[0] ?? world.fighters.find((f) => places[f.id] === 1) ?? null;
          for (const f of world.fighters) if (f.team === winner?.team) places[f.id] = 1;
          result = { winner: winner ? winner.team : -1, places };
        }
      },

      onKnockout(victim) {
        // The place of a team is clear when the last one of them is out.
        const team = world.fighters.filter((f) => f.team === victim.team);
        if (!team.some((f) => f.alive)) for (const f of team) places[f.id] = teamsIn() + 1;
        const drops = 1 + Math.floor(victim.power / 2);
        for (let i = 0; i < drops; i++) world.dropPickup('power', victim.x, victim.y, 1.2);
      },

      state() {
        const depth = Math.round(stormDepth() * 100) / 100;
        return {
          time: -1,
          score: [teamsIn(), teams],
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
        // Small teams stay together: everybody follows the first one, or the person who plays with them.
        const team = alive().filter((o) => o.team === f.team);
        const leader = team.find((o) => !o.bot) ?? team[0];
        const partner = team.length > 1 && leader !== f && !inStorm(leader.x, leader.y) ? leader : null;
        if (partner && distance(f.x, f.y, partner.x, partner.y) > LEASH) return { x: partner.x, y: partner.y, rank: 'important' };
        const cube = nearest(world.pickups, partner ? LEASH : 9);
        if (cube) return { x: cube.x, y: cube.y, rank: 'important' };
        const box = nearest(
          world.structures.filter((s) => s.kind === 'box'),
          partner ? LEASH : played() < 60 ? 16 : 7,
        );
        if (box) return { x: box.x, y: box.y, rank: 'idle' };
        if (partner) return { x: partner.x, y: partner.y, rank: 'idle' };
        // Nothing left to collect: hide in a bush for a while, then go looking for trouble.
        const strong = f.hp > f.maxHp * 0.6 && played() > 50;
        const next = strong
          ? nearest(
              world.fighters.filter((o) => o.alive && o.team !== f.team),
              14,
            )
          : nearest(bushes, 20);
        return { ...(next ? { x: next.x, y: next.y } : middle), rank: 'idle' };
      },

      // Everyone minds their own crates first and gets braver as the storm closes in.
      fightRange: () => 3.5 + Math.min(7.5, played() / 10),
    };
  },
});

export const showdown = lastStanding({
  id: 'showdown',
  name: 'Last One Standing',
  goal: 'Break crates to get stronger, stay out of the storm and be the last one left',
  hebrew: { name: 'האחרון שנשאר', goal: 'שוברים ארגזים כדי להתחזק, בורחים מהסערה ונשארים אחרונים' },
});

export const duos = lastStanding({
  id: 'duos',
  name: 'Duos',
  goal: 'Last One Standing in twos. You come back as long as your partner is still in',
  hebrew: { name: 'זוגות', goal: 'האחרון שנשאר, בזוגות. חוזרים למשחק כל עוד השותף עדיין בפנים' },
  group: { size: 2, teams: 4, back: BACK },
});

export const trios = lastStanding({
  id: 'trios',
  name: 'Trios',
  goal: 'Last One Standing in threes. You come back as long as somebody of your team is still in',
  hebrew: { name: 'שלישיות', goal: 'האחרון שנשאר, בשלישיות. חוזרים למשחק כל עוד מישהו מהקבוצה עדיין בפנים' },
  group: { size: 3, teams: 4, back: BACK },
});
