// The training ground: wooden dummies that come back again and again, and no clock.

import { ticks } from '../config.ts';
import { distance } from '../math.ts';
import { gadgetUses } from '../sim/fighter.ts';
import type { ModeDef, Practice } from './types.ts';

/** Seconds after the last hit until a dummy is as good as new. */
const REPAIR = 2.5;
/** Somebody pushed a dummy away and it cannot find back: then it is put there, after this many seconds. */
const LOST = 6;

export const training: ModeDef = {
  id: 'training',
  name: 'Training ground',
  goal: 'Try every brawler. The dummies do not mind',
  hebrew: { name: 'מגרש אימונים', goal: 'אפשר לנסות כל לוחם. לבובות לא אכפת' },
  teams: true,
  respawn: 1.5,
  // In the order in which the map has them, row by row.
  dummies: ['walk', 'stand', 'stand', 'stand', 'stand', 'stand', 'stand'],

  create(world) {
    const wishes: Practice = { super: true, fight: false };
    const away = new Map<number, number>();
    return {
      result: null,
      wishes,

      step() {
        for (const f of world.fighters) {
          if (!f.alive) continue;
          if (f.team === 0) {
            // Here the gadget never runs out.
            f.gadgets = gadgetUses(f.def);
            if (wishes.super) {
              f.charge = 1;
              f.gadgetAt = 0;
            }
            continue;
          }
          if (f.hp < f.maxHp && world.tick - f.lastHurt > ticks(REPAIR)) f.hp = f.maxHp;
          const home = world.map.teamSpawns[1][f.id - 1];
          if (!home || training.dummies?.[f.id - 1] === 'walk' || distance(f.x, f.y, home.x, home.y) < 0.5) away.set(f.id, world.tick);
          else if (world.tick - (away.get(f.id) ?? world.tick) > ticks(LOST)) Object.assign(f, { x: home.x, y: home.y, motion: null });
        }
      },

      state: () => ({ time: -1, score: [0, 0] }),
      objective: () => null,
    };
  },
};
