import { describe, expect, test } from 'vitest';
import { SPEEDS, TICK_RATE } from '../shared/config.ts';
import { findMap } from '../shared/maps/index.ts';
import { distance } from '../shared/math.ts';
import type { GameEvent } from '../shared/sim/events.ts';
import { createFighter } from '../shared/sim/fighter.ts';
import { Grid } from '../shared/sim/grid.ts';
import { connect, PAD_FLIGHT, PAD_REACH, TRAIN, trainComes, trainOn } from '../shared/sim/machines.ts';
import { distancesTo } from '../shared/sim/paths.ts';
import { danger, type Noticed } from '../shared/sim/tactics.ts';
import { World } from '../shared/sim/world.ts';
import { brawler, drawMap, duel, press, run, sandbox } from './helpers.ts';

/** Lets time pass, and tells everything that happened. */
function watch(world: World, seconds: number, each?: () => void): GameEvent[] {
  world.events = [];
  run(world, seconds, each);
  return world.events;
}

describe('ice', () => {
  const RINK = ['1___________________', '____________________', '...................2'];

  test('takes a moment to get going, and slides on afterwards', () => {
    const { world, me } = duel(RINK, { speed: 'normal' });
    me.x = 3;
    me.y = 0.5;
    run(world, 0.2, () => world.command(me, press({ move: 0 })));
    expect(me.x - 3).toBeLessThan(SPEEDS.normal * 0.2 * 0.5);
    run(world, 1.5, () => world.command(me, press({ move: 0 })));
    const { x } = me;
    run(world, 1, () => world.command(me, press({ move: -1 })));
    expect(me.x - x).toBeGreaterThan(0.6);
    // But not forever.
    const rest = me.x;
    run(world, 3, () => world.command(me, press({ move: -1 })));
    expect(me.x - rest).toBeLessThan(0.6);
    expect(me.vx).toBe(0);
  });

  test('never makes anybody faster than they walk', () => {
    const { world, me } = duel(RINK, { speed: 'normal' });
    me.x = 1;
    let last = me.x;
    let fastest = 0;
    run(world, 3, () => {
      world.command(me, press({ move: 0 }));
      fastest = Math.max(fastest, me.x - last);
      last = me.x;
    });
    expect(fastest).toBeLessThanOrEqual(SPEEDS.normal / TICK_RATE + 1e-6);
  });

  test('normal floor stops you at once', () => {
    const { world, me } = duel(RINK, { speed: 'normal' });
    me.x = 3;
    me.y = 2.5;
    run(world, 0.5, () => world.command(me, press({ move: 0 })));
    const { x } = me;
    run(world, 0.5, () => world.command(me, press({ move: -1 })));
    expect(me.x).toBe(x);
  });
});

describe('jump pads', () => {
  test('throw whoever steps on them, over walls', () => {
    const { world, me } = duel(['1.>..#.......2', '.....#........']);
    const seen = watch(world, 1, () => {
      if (!me.motion && me.x < 4) world.command(me, press({ move: 0 }));
    });
    const jump = seen.find((e) => e.t === 'jump');
    expect(jump).toMatchObject({ id: 0, pad: 1, tx: 2.5 + PAD_REACH });
    run(world, PAD_FLIGHT + 0.2);
    expect(me.motion).toBeNull();
    expect(me.x).toBeCloseTo(2.5 + PAD_REACH, 1);
  });

  test('hurt nobody at the landing', () => {
    const { world, me, foe } = duel(['1.>....2...']);
    foe.x = 8;
    watch(world, 1.6, () => {
      if (!me.motion && me.x < 3) world.command(me, press({ move: 0 }));
    });
    expect(me.x).toBeGreaterThan(5);
    expect(foe.hp).toBe(foe.maxHp);
  });
});

describe('teleporters', () => {
  test('bring you to the other one, once', () => {
    const { world, me } = duel(['1.T......#', '#########.', '.......T.2']);
    const seen = watch(world, 1, () => {
      if (me.y < 1) world.command(me, press({ move: 0 }));
    });
    expect(seen.filter((e) => e.t === 'port')).toHaveLength(1);
    expect([me.x, me.y]).toEqual([7.5, 2.5]);
    // Off it, and on it again: back.
    run(world, 0.6, () => world.command(me, press({ move: 180 })));
    run(world, 0.6, () => {
      if (me.y > 1) world.command(me, press({ move: 0 }));
    });
    expect(me.y).toBe(0.5);
  });

  test('need a partner', () => {
    expect(() => drawMap(['1.T...2'])).toThrow(/partner/);
    expect(() => drawMap(['1.T.T.U2'])).toThrow(/partner/);
  });

  test('bots know the way through', () => {
    const map = drawMap(['1.T......#', '##########', '.......T.2']);
    const grid = new Grid(map.width, map.height, map.tiles);
    connect(grid, map);
    const steps = distancesTo(grid, 2 * map.width + 9);
    expect(steps[0]).toBeLessThan(8);
    // Nobody walks over a teleporter. From behind it you have to go in, and come back.
    expect(steps[2 * map.width]).toBeGreaterThan(10);
  });
});

describe('trains', () => {
  const STATION = ['1....................', '.....................', '---------------------', '.....................', '....................2'];

  test('are where the clock says, from the other side every time in the middle', () => {
    const map = drawMap(STATION);
    const [rail] = map.rails;
    const at = (seconds: number) => trainOn(rail, map, Math.round(seconds * TICK_RATE));
    expect(at(0).wait).toBeCloseTo(TRAIN.first);
    expect(at(TRAIN.first + 0.5)).toMatchObject({ way: 1, wait: 0, head: TRAIN.speed * 0.5 });
    expect(at(TRAIN.first + TRAIN.every + 0.5)).toMatchObject({ way: -1, wait: 0 });
    expect(trainComes(rail, map, Math.round((TRAIN.first - 1) * TICK_RATE), TRAIN.speed)).toBeCloseTo(2);
    expect(trainComes(rail, map, 0, 5)).toBe(Infinity);
  });

  test('hit whoever stands on the rails once, and nobody next to them', () => {
    const { world, me, foe } = duel(STATION, { hp: 9000 }, { hp: 9000 });
    Object.assign(me, { x: 10.5, y: 2.6 });
    Object.assign(foe, { x: 10.5, y: 4.2 });
    run(world, TRAIN.first - 0.1);
    expect(me.hp).toBe(me.maxHp);
    const steps = watch(world, 2);
    expect(me.maxHp - me.hp).toBeLessThanOrEqual(TRAIN.damage);
    expect(steps.filter((e) => e.t === 'hit' && e.id === 0)).toHaveLength(1);
    expect(foe.hp).toBe(foe.maxHp);
    // Pushed off the rails.
    expect(Math.abs(me.y - 2.5)).toBeGreaterThan(1);
  });

  test('do not get anybody a point, and say that it was the train', () => {
    const { world, me, foe } = duel(STATION, { hp: 3000 });
    Object.assign(me, { x: 6.5, y: 2.5 });
    const seen = watch(world, TRAIN.first + 1.5);
    expect(seen.find((e) => e.t === 'ko')).toMatchObject({ id: 0, by: -1, train: 1 });
    expect(foe.stats.knockouts).toBe(0);
  });

  test('bots get out of the way', () => {
    const map = findMap('central-station');
    if (!map) throw new Error('map is gone');
    const me = createFighter(0, 'Me', brawler(), 0, true);
    const world = new World(map, sandbox(), [me], 1);
    const [rail] = map.rails;
    Object.assign(me, { x: 10.5, y: rail.at });
    world.tick = Math.round((TRAIN.first - 0.1) * TICK_RATE);
    const seen: Noticed = { bullets: [], lobs: [] };
    expect(danger(world, me, seen, 0, 0)).toBeGreaterThan(1);
    me.y = rail.at + 3;
    expect(danger(world, me, seen, 0, 0)).toBe(0);
  });
});

test('a pad on a real map lands on free ground', () => {
  const map = findMap('trampolines');
  if (!map) throw new Error('map is gone');
  const grid = new Grid(map.width, map.height, map.tiles);
  connect(grid, map);
  for (const pad of map.pads) {
    const to = grid.launches.get(Math.floor(pad.y) * map.width + Math.floor(pad.x));
    expect(to).toBeDefined();
    const spot = { x: ((to ?? 0) % map.width) + 0.5, y: Math.floor((to ?? 0) / map.width) + 0.5 };
    expect(distance(spot.x, spot.y, pad.x + pad.dx * PAD_REACH, pad.y + pad.dy * PAD_REACH)).toBeLessThan(1.6);
  }
});
