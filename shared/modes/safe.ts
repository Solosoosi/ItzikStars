import { ticks } from '../config.ts';
import { distance } from '../math.ts';
import type { Fighter } from '../sim/fighter.ts';
import { usefulRange } from '../sim/tactics.ts';
import type { Structure } from '../sim/world.ts';
import type { ModeDef, ModeResult } from './types.ts';

const TIME = 150;
/** Three people who shoot at it without a break need about 10 seconds. */
const SAFE_HP = 24_000;
/** Enemies who are this close to our safe have to go. */
const ALARM = 8;

export const safe: ModeDef = {
  id: 'safe',
  name: 'Safe Breakers',
  goal: 'Break the safe of the other team, and watch your own',
  hebrew: { name: 'פורצי הכספת', goal: 'פורצים את הכספת של הקבוצה השנייה, ושומרים על שלכם' },
  teams: true,
  respawn: 3,

  create(world) {
    const { map } = world;
    // A map without a mark gets its safes behind the starting places.
    const spots = map.safes.map((spot, team) => spot ?? map.teamSpawns[team][0] ?? map.center);
    // Smaller teams get smaller safes.
    const largest = Math.max(...[0, 1].map((team) => world.fighters.filter((f) => f.team === team).length));
    const hp = Math.round((SAFE_HP * largest) / 3);
    const safes: Structure[] = spots.map(({ x, y }, team) => world.addSafe(team, x, y, hp));
    let result: ModeResult | null = null;
    const played = () => Math.max(0, world.tick - world.frozenUntil);
    /** What is left of a safe, in percent. Only 0 when it is really gone. */
    const left = (team: number) => Math.ceil((safes[team].hp / safes[team].maxHp) * 100);

    return {
      get result() {
        return result;
      },

      fightRange: () => 9,

      step() {
        const gone = safes.findIndex((s) => !s.alive);
        if (gone >= 0) result = { winner: safes.every((s) => !s.alive) ? -1 : 1 - gone };
        else if (played() >= ticks(TIME)) result = { winner: safes[0].hp === safes[1].hp ? -1 : safes[0].hp > safes[1].hp ? 0 : 1 };
      },

      state: () => ({
        time: Math.max(0, Math.ceil(TIME - played() / ticks(1))),
        score: [left(0), left(1)],
        percent: true,
      }),

      objective(f: Fighter) {
        const own = safes[f.team];
        const theirs = safes[1 - f.team];
        const mates = world.fighters.filter((o) => o.team === f.team && o.alive);
        const burglar = world.fighters
          .filter((o) => o.team !== f.team && o.alive && distance(o.x, o.y, own.x, own.y) < ALARM && world.isVisible(f.team, o))
          .sort((a, b) => distance(a.x, a.y, own.x, own.y) - distance(b.x, b.y, own.x, own.y))[0];
        if (burglar) {
          // The closest one goes home. When it gets serious, two of them.
          const closer = mates.filter((o) => o !== f && distance(o.x, o.y, burglar.x, burglar.y) < distance(f.x, f.y, burglar.x, burglar.y)).length;
          if (closer < (own.hp < theirs.hp ? 2 : 1)) return { x: burglar.x, y: burglar.y, rank: 'idle', within: 2 };
        }
        const away = distance(f.x, f.y, theirs.x, theirs.y);
        const reach = usefulRange(f.def.attack);
        const clear = f.def.attack.kind === 'throw' || world.grid.clearShot(f.x, f.y, theirs.x, theirs.y);
        // Close enough to shoot at it: stay, unless a wall is in the way.
        // Whoever got the farthest goes for it, while the others keep everybody busy.
        const first = mates.every((o) => o === f || distance(o.x, o.y, theirs.x, theirs.y) > away);
        return { x: theirs.x, y: theirs.y, rank: away < reach + (first ? 9 : 4) ? 'important' : 'idle', within: clear ? Math.max(1.4, reach * 0.8) : 1.4 };
      },
    };
  },
};
