import { ticks } from '../config.ts';
import { distance } from '../math.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { ModeDef, ModeResult } from './types.ts';

/** Hold the stars for this many seconds to win. */
const HOLD = 15;
const TIME = 210;
/** With a tie at the end the match goes on for this long. The next lead wins. */
const OVERTIME = 60;
const FIRST_STAR = 2;
/** The fountain rests while this many stars lie around. */
const MAX_ON_GROUND = 8;

/** `goal` stars win, and a new one comes out `every` so many seconds. */
const grab = ({ goal, every, ...words }: Pick<ModeDef, 'id' | 'name' | 'size'> & { hebrewName: string; goal: number; every: number }): ModeDef => ({
  id: words.id,
  name: words.name,
  size: words.size,
  goal: `Collect ${goal} stars with your team and hold them for ${HOLD} seconds`,
  hebrew: { name: words.hebrewName, goal: `אוספים עם הקבוצה ${goal} כוכבים ומחזיקים אותם ${HOLD} שניות` },
  teams: true,
  respawn: 3,

  create(world) {
    const { center } = world.map;
    const start = () => world.frozenUntil;
    let nextStar = -1;
    let hold: { team: number; until: number } | null = null;
    let result: ModeResult | null = null;

    const count = (team: number) => world.fighters.reduce((sum, f) => sum + (f.team === team ? f.carry : 0), 0);
    const timeLeft = () => Math.max(0, Math.ceil(TIME - Math.max(0, world.tick - start()) / ticks(1)));

    return {
      get result() {
        return result;
      },

      step() {
        if (world.tick < start()) return;
        if (nextStar < 0) nextStar = start() + ticks(FIRST_STAR);
        if (world.tick >= nextStar) {
          nextStar = world.tick + ticks(every);
          const lying = world.pickups.filter((p) => p.kind === 'star').length;
          if (lying < MAX_ON_GROUND) world.dropPickup('star', center.x, center.y, 1.8);
        }

        const blue = count(0);
        const red = count(1);
        const leader = blue === red ? -1 : blue > red ? 0 : 1;
        const best = Math.max(blue, red);

        if (leader >= 0 && best >= goal) {
          if (hold?.team !== leader) hold = { team: leader, until: world.tick + ticks(HOLD) };
          if (world.tick >= hold.until) result = { winner: leader };
        } else {
          hold = null;
        }

        const played = world.tick - start();
        if (!result && !hold && played >= ticks(TIME)) {
          if (leader >= 0) result = { winner: leader };
          else if (played >= ticks(TIME + OVERTIME)) result = { winner: -1 };
        }
      },

      onKnockout(victim) {
        for (let i = 0; i < victim.carry; i++) world.dropPickup('star', victim.x, victim.y, 1.7);
        victim.carry = 0;
      },

      state: () => ({
        time: timeLeft(),
        score: [count(0), count(1)],
        target: goal,
        ...(hold && { countdown: { team: hold.team, seconds: Math.ceil((hold.until - world.tick) / ticks(1)) } }),
      }),

      // With the stars to win, nobody has to prove anything.
      nerve: (f) => (hold?.team === f.team ? 0.75 : 1),

      objective(f: Fighter) {
        const home = world.map.teamSpawns[f.team][0] ?? center;
        const team = world.fighters.filter((o) => o.team === f.team);
        /** Everybody has their own lane, from the left to the right. */
        const side = team.indexOf(f) - (team.length - 1) / 2;
        if (hold?.team === f.team) {
          // We are winning: whoever carries many stars stays back, and the others stand in front of them.
          if (f.carry >= 3) return { x: (center.x + home.x) / 2, y: center.y + (home.y - center.y) * 0.75, rank: 'critical' };
          return { x: center.x + side * 3.5, y: center.y + (home.y - center.y) * 0.45, rank: 'idle' };
        }
        // They are winning: go after the one with the most stars.
        if (hold && hold.team !== f.team) {
          const carriers = world.fighters.filter((o) => o.team === hold?.team && o.alive && o.carry > 0);
          const richest = carriers.sort((a, b) => b.carry - a.carry)[0];
          if (richest) return { x: richest.x, y: richest.y, rank: 'important' };
        }
        const mates = world.fighters.filter((o) => o !== f && o.alive && o.team === f.team);
        let best: { x: number; y: number } | null = null;
        let bestDistance = 12;
        for (const p of world.pickups) {
          const d = distance(f.x, f.y, p.x, p.y);
          if (p.kind !== 'star' || d >= bestDistance) continue;
          // One of us is enough for one star.
          if (mates.some((o) => distance(o.x, o.y, p.x, p.y) < d - 0.5)) continue;
          best = p;
          bestDistance = d;
        }
        if (best) return { x: best.x, y: best.y, rank: bestDistance < 5 ? 'important' : 'idle' };
        // Wait around the fountain, each a little to the side.
        return { x: center.x + side * 3.5, y: center.y + (f.team === 0 ? 2.5 : -2.5), rank: 'idle' };
      },
    };
  },
});

export const starGrab = grab({ id: 'starGrab', name: 'Star Grab', hebrewName: 'ציד כוכבים', goal: 10, every: 6 });
export const starGrab5 = grab({ id: 'starGrab5', name: 'Star Grab 5v5', hebrewName: 'ציד כוכבים 5 על 5', size: 5, goal: 15, every: 4 });
