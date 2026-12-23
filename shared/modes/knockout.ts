import { ticks } from '../config.ts';
import { distance } from '../math.ts';
import type { ModeDef, ModeResult } from './types.ts';

const TIME = 150;
const OVERTIME = 45;

const fight = (words: Pick<ModeDef, 'id' | 'name' | 'size'>, hebrewName: string): ModeDef => ({
  ...words,
  goal: 'Knock out the other team more times than they get you',
  hebrew: { name: hebrewName, goal: 'מפילים את הקבוצה השנייה יותר פעמים ממה שהיא מפילה אתכם' },
  teams: true,
  respawn: 3,

  create(world) {
    const score: [number, number] = [0, 0];
    // Bigger teams score faster, so they need more: 5 for 1v1, 13 for 3v3, 21 for 5v5.
    const largest = Math.max(...[0, 1].map((team) => world.fighters.filter((f) => f.team === team).length));
    const goal = 1 + largest * 4;
    let result: ModeResult | null = null;
    const played = () => Math.max(0, world.tick - world.frozenUntil);

    return {
      get result() {
        return result;
      },

      step() {
        const leader = score[0] === score[1] ? -1 : score[0] > score[1] ? 0 : 1;
        if (Math.max(...score) >= goal && leader >= 0) result = { winner: leader };
        else if (played() >= ticks(TIME)) {
          if (leader >= 0) result = { winner: leader };
          else if (played() >= ticks(TIME + OVERTIME)) result = { winner: -1 };
        }
      },

      onKnockout(victim) {
        score[1 - victim.team]++;
      },

      state: () => ({
        time: Math.max(0, Math.ceil(TIME - played() / ticks(1))),
        score: [score[0], score[1]],
        target: goal,
      }),

      objective(f) {
        // Nobody goes in alone: stay close to the person in the team, or to the others.
        const mates = world.fighters.filter((o) => o !== f && o.alive && o.team === f.team);
        const friend = mates.find((o) => !o.bot) ?? mates[0];
        if (friend && (!friend.bot || friend.id < f.id) && distance(f.x, f.y, friend.x, friend.y) > 6) return { x: friend.x, y: friend.y, rank: 'idle', within: 2.5 };
        let best = null;
        let bestDistance = Infinity;
        for (const enemy of world.fighters) {
          if (!enemy.alive || enemy.team === f.team) continue;
          const d = distance(f.x, f.y, enemy.x, enemy.y);
          if (d < bestDistance) {
            best = enemy;
            bestDistance = d;
          }
        }
        // Meet in the middle instead of camping at the other team's door.
        const { center } = world.map;
        if (!best) return { x: center.x, y: center.y, rank: 'idle' };
        return { x: (best.x + center.x) / 2, y: (best.y + center.y) / 2, rank: 'idle' };
      },
    };
  },
});

export const knockout = fight({ id: 'knockout', name: 'Team Fight' }, 'קרב קבוצות');
export const knockout5 = fight({ id: 'knockout5', name: 'Team Fight 5v5', size: 5 }, 'קרב קבוצות 5 על 5');
