import { ticks } from '../config.ts';
import { distance } from '../math.ts';
import type { Fighter } from '../sim/fighter.ts';
import { Tile } from '../sim/grid.ts';
import type { ModeDef, ModeResult } from './types.ts';

const BOX_HP = 4000;
/** Seconds before the storm starts to close in, and until nothing is left of a map that is 40 tiles wide. */
const STORM_START = 20;
const STORM_END = 140;
/** So many more seconds for every tile that a map is wider. */
const PER_TILE = 1.5;

/** Seconds until you are back, while somebody of your small team is still in. */
const BACK = 15;
/** Computer players do not walk farther away from their partner than this. */
const LEASH = 6;
/** At the start there are boxes to break, and everybody takes other ones. */
const LONG_LEASH = 9;
const BOX_TIME = 35;
/** Next to a partner, but not on their toes. */
const BESIDE = 2.2;

/** The storm, the crates, and one player or one small team left at the end. */
const lastStanding = (words: Pick<ModeDef, 'id' | 'name' | 'goal' | 'hebrew' | 'group'>): ModeDef => ({
  ...words,
  teams: false,
  respawn: null,

  create(world) {
    const { width, height } = world.map;
    const { group } = words;
    const places: Record<number, number> = {};
    let result: ModeResult | null = null;
    for (const box of world.map.boxes) world.addBox(box.x, box.y, BOX_HP);
    const bushes = world.map.tiles.flatMap((tile, i) =>
      tile === Tile.Bush ? [{ x: (i % width) + 0.5, y: Math.floor(i / width) + 0.5 }] : [],
    );

    const end = STORM_END + (Math.min(width, height) - 40) * PER_TILE;
    const played = () => Math.max(0, (world.tick - world.frozenUntil) / ticks(1));
    /** How many tiles the storm has eaten from every side. */
    const stormDepth = () => {
      const t = (played() - STORM_START) / (end - STORM_START);
      return t <= 0 ? 0 : Math.min(1, t) * (Math.min(width, height) / 2);
    };
    const inStorm = (x: number, y: number, margin = 0) => {
      const depth = stormDepth() + margin;
      if (depth <= 0) return false;
      return x < depth || y < depth || x > width - depth || y > height - depth;
    };
    const alive = () => world.fighters.filter((f) => f.alive);
    /** Everybody of a team who is in right now. */
    const mates = (f: Fighter) => alive().filter((o) => o.team === f.team);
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
        // The whole team shares every cube, so in a bigger team each of them leaves less behind.
        const drops = 1 + Math.floor(victim.power / (2 * team.length));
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
        const team = mates(f);
        const leader = team.find((o) => !o.bot) ?? team[0];
        const partner = team.length > 1 && leader !== f && !inStorm(leader.x, leader.y) ? leader : null;
        const leash = played() < BOX_TIME ? LONG_LEASH : LEASH;
        if (partner && distance(f.x, f.y, partner.x, partner.y) > leash) return { x: partner.x, y: partner.y, rank: 'important', within: BESIDE };
        const cube = nearest(world.pickups, partner ? leash : 9);
        if (cube) return { x: cube.x, y: cube.y, rank: 'important' };
        const others = team.filter((o) => o !== f);
        const boxes = world.structures.filter((s) => s.kind === 'box');
        const reach = partner ? leash : played() < 60 ? 16 : 7;
        const closer = (s: { x: number; y: number }) => others.some((o) => distance(o.x, o.y, s.x, s.y) < distance(f.x, f.y, s.x, s.y));
        const box = nearest(boxes.filter((s) => !closer(s)), reach) ?? nearest(boxes, reach);
        if (box) return { x: box.x, y: box.y, rank: 'idle' };
        if (partner) return { x: partner.x, y: partner.y, rank: 'idle', within: BESIDE };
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

      // There is only one life to lose. With a partner who is still out, it is better to wait.
      nerve: (f) => (group && mates(f).length < group.size ? 0.6 : 0.85),

      isSafe: (x, y, margin) => played() < STORM_START - 4 || !inStorm(x, y, margin),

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
  goal: 'Two of you against everybody. You come back while your partner is still in',
  hebrew: { name: 'זוגות', goal: 'שניים נגד כולם. חוזרים למשחק כל עוד השותף בפנים' },
  group: { size: 2, teams: 4, back: BACK },
});

export const trios = lastStanding({
  id: 'trios',
  name: 'Trios',
  goal: 'Three of you against everybody. You come back while one of you is still in',
  hebrew: { name: 'שלישיות', goal: 'שלושה נגד כולם. חוזרים למשחק כל עוד מישהו מהקבוצה בפנים' },
  group: { size: 3, teams: 4, back: BACK },
});
