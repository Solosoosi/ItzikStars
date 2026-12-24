import type { BrawlerDef, Perk } from '../shared/brawlers/types.ts';
import { template } from '../shared/brawlers/_template.ts';
import type { Kit } from '../shared/kit.ts';
import { buildMap } from '../shared/maps/build.ts';
import type { GameMap } from '../shared/maps/types.ts';
import type { ModeDef, ModeRules } from '../shared/modes/types.ts';
import { type Command, createFighter, type Fighter } from '../shared/sim/fighter.ts';
import { World } from '../shared/sim/world.ts';

/** A map drawn right in the test. `1` and `2` are the two fighters' places. */
export const drawMap = (rows: string[]): GameMap =>
  buildMap({ id: 'test', name: 'Test', theme: 'desert', modes: ['knockout'], mirror: 'none', rows });

/** A mode without any rules, to test one thing at a time. */
export const sandbox = (options: Partial<ModeDef> = {}): ModeDef => ({
  id: 'knockout',
  name: 'Sandbox',
  goal: '',
  hebrew: { name: 'Sandbox', goal: '' },
  teams: true,
  respawn: null,
  create: (): ModeRules => ({
    step() {},
    state: () => ({ time: -1, score: [0, 0] }),
    result: null,
    objective: () => null,
  }),
  ...options,
});

export const brawler = (changes: Partial<BrawlerDef> = {}): BrawlerDef => ({ ...template, ...changes });

/** Two fighters on a map: `me` on the blue team at `1`, `foe` on the red team at `2`. */
export function duel(
  rows: string[],
  mine: Partial<BrawlerDef> = {},
  theirs: Partial<BrawlerDef> = {},
  mode: ModeDef = sandbox(),
): { world: World; me: Fighter; foe: Fighter } {
  const me = createFighter(0, 'Me', brawler(mine), 0, false);
  const foe = createFighter(1, 'Foe', brawler(theirs), 1, false);
  return { world: new World(drawMap(rows), mode, [me, foe], 1), me, foe };
}

/** The same two, but with star powers. The add-ons are ones that do nothing in these tests. */
export function starred(rows: string[], mine: Perk, theirs: Perk = {}, more: Partial<BrawlerDef> = {}): { world: World; me: Fighter; foe: Fighter } {
  const kit: Kit = { star: 0, gadget: 0, gears: ['grass', 'super'], skin: 0 };
  const wearing = (perk: Perk) => brawler({ ...more, stars: [{ ...template.stars[0], change: undefined, perk }, template.stars[1]] });
  const me = createFighter(0, 'Me', wearing(mine), 0, false, kit);
  const foe = createFighter(1, 'Foe', wearing(theirs), 1, false, kit);
  return { world: new World(drawMap(rows), sandbox(), [me, foe], 1), me, foe };
}

let seq = 0;
export const press = (command: Partial<Command>): Command => ({ seq: ++seq, move: -1, ...command });

export const attack = (angle = 0, distance = 5): Command => press({ fire: { slot: 0, angle, distance } });
export const superAttack = (angle = 0, distance = 5): Command => press({ fire: { slot: 1, angle, distance } });

/** Lets time pass. */
export function run(world: World, seconds: number, each?: () => void): void {
  for (let i = 0; i < Math.round(seconds * 30); i++) {
    each?.();
    world.step();
  }
}
