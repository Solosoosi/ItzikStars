import { DT, ticks } from '../config.ts';
import { distance } from '../math.ts';
import type { Fighter } from '../sim/fighter.ts';
import { isAirborne } from '../sim/fighter.ts';
import type { ModeDef, ModeResult } from './types.ts';

const TIME = 150;
/** With a tie at the end the match goes on for this long. The next lead wins. */
const OVERTIME = 40;
/** Seconds that a team has to hold the circle. */
const HOLD = 50;
/** How far the circle reaches from the middle, in tiles. */
const RADIUS = 2.8;

export const hill: ModeDef = {
  id: 'hill',
  name: 'King of the Hill',
  goal: `Hold the circle in the middle for ${HOLD} seconds. The bigger team in it counts`,
  hebrew: { name: 'מלך הגבעה', goal: `מחזיקים בעיגול באמצע ${HOLD} שניות. נחשבת הקבוצה עם יותר אנשים בפנים` },
  teams: true,
  respawn: 3,

  create(world) {
    const { center } = world.map;
    /** Percent of the time that each team needs. */
    const held: [number, number] = [0, 0];
    /** Who has more people in the circle: a team, -1 for nobody, or 2 when both have the same. */
    let king = -1;
    let result: ModeResult | null = null;
    const played = () => Math.max(0, world.tick - world.frozenUntil);
    const isIn = (f: Fighter) => f.alive && !isAirborne(f) && distance(f.x, f.y, center.x, center.y) <= RADIUS + f.radius * 0.5;
    const inside = (team: number) => world.fighters.filter((f) => f.team === team && isIn(f)).length;

    return {
      get result() {
        return result;
      },

      step() {
        if (world.tick < world.frozenUntil) return;
        const [blue, red] = [inside(0), inside(1)];
        king = blue + red === 0 ? -1 : blue === red ? 2 : blue > red ? 0 : 1;
        if (king === 0 || king === 1) held[king] = Math.min(100, held[king] + (DT * 100) / HOLD);
        const leader = Math.floor(held[0]) === Math.floor(held[1]) ? -1 : held[0] > held[1] ? 0 : 1;
        if (Math.max(...held) >= 100) result = { winner: king };
        else if (played() >= ticks(TIME)) {
          if (leader >= 0) result = { winner: leader };
          else if (played() >= ticks(TIME + OVERTIME)) result = { winner: -1 };
        }
      },

      state: () => ({
        time: Math.max(0, Math.ceil((played() < ticks(TIME) ? TIME : TIME + OVERTIME) - played() / ticks(1))),
        score: [Math.floor(held[0]), Math.floor(held[1])],
        percent: true,
        zone: { radius: RADIUS, team: king },
      }),

      // Whoever leaves the circle loses it, so everybody stays a bit longer than usual.
      nerve: (f) => (isIn(f) ? 1.3 : 1.1),

      objective(f) {
        const mates = world.fighters.filter((o) => o.team === f.team && o.alive);
        // Everybody walks around in their own part of the circle, so one hit does not get all of them.
        const turn = (mates.indexOf(f) / mates.length) * Math.PI * 2 + Math.floor(world.tick / ticks(1.6)) * 1.9;
        const spot = { x: center.x + Math.cos(turn) * RADIUS * 0.55, y: center.y + Math.sin(turn) * RADIUS * 0.55 };
        const closer = mates.filter((o) => o !== f && distance(o.x, o.y, center.x, center.y) < distance(f.x, f.y, center.x, center.y)).length;
        // One more than they have is enough. The others keep them away.
        const needed = Math.max(1, Math.min(mates.length, inside(1 - f.team) + 1));
        return { ...spot, rank: closer < needed ? 'important' : 'idle', within: 0.6 };
      },
    };
  },
};
