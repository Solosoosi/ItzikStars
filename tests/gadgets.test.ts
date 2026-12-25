// The green button: what every kind of gadget does, how often it works, and that your own
// screen shows the same as the room.

import { describe, expect, test } from 'vitest';
import { Self } from '../client/src/game/self.ts';
import { BRAWLERS } from '../shared/brawlers/index.ts';
import type { GadgetAbility } from '../shared/brawlers/types.ts';
import { DT, MAX_AMMO, ticks } from '../shared/config.ts';
import { gadgetsOf, readKit, withKit } from '../shared/kit.ts';
import { distance } from '../shared/math.ts';
import type { WireSelf } from '../shared/protocol.ts';
import { createFighter, isClimbing, isHacked, isSuper, walkingSpeed } from '../shared/sim/fighter.ts';
import { Grid, Tile } from '../shared/sim/grid.ts';
import { World } from '../shared/sim/world.ts';
import { attack, drawMap, duel, press, run, sandbox, superAttack } from './helpers.ts';

const OPEN = ['..........', '..........', '.1.2......', '..........', '..........'];
const FAR = ['..............', '..............', '.1..........2.', '..............', '..............'];
const WALL = ['..............', '.1..###.....2.', '..............'];

/** Seconds until a gadget of these tests works again. */
const WAIT = 4;
const words = { name: 'Gadget', description: '', color: '#ffffff', logo: 'sandwich' as const, recharge: WAIT };
const fist: GadgetAbility = { ...words, kind: 'punch', damage: 500, range: 3, angle: 360 };
const climb: GadgetAbility = { ...words, kind: 'buff', climbs: { seconds: 1 } };
const blink: GadgetAbility = { ...words, kind: 'dash', damage: 0, range: 4, speed: 20, teleport: true };
const gadget = (angle = 0, away = 3) => press({ fire: { slot: 4, angle, distance: away } });

describe('the green button', () => {
  test('works again and again, but needs some time to recharge in between', () => {
    const { world, me, foe } = duel(OPEN, { gadget: { ...fist, damage: 100 } });
    const before = foe.hp;
    world.command(me, gadget());
    run(world, 1);
    expect(foe.hp).toBe(before - 100);
    // Too early: nothing happens, and it does not take longer because of that.
    world.command(me, gadget());
    run(world, 1);
    expect(foe.hp).toBe(before - 100);
    run(world, WAIT - 2);
    for (let i = 1; i <= 6; i++) {
      world.command(me, gadget());
      expect(me.gadgetsUsed).toBe(1 + i);
      run(world, WAIT);
    }
  });

  test('every gadget has its own time', () => {
    const { world, me } = duel(OPEN, { gadget: { ...climb, recharge: 7 } });
    world.command(me, gadget());
    expect(me.gadgetAt - world.tick).toBe(ticks(7));
  });

  test('goes on recharging after a knockout', () => {
    const { world, me, foe } = duel(OPEN, { gadget: fist }, {}, sandbox({ respawn: 1 }));
    world.command(me, gadget());
    world.hurt(me, 99999, foe, true);
    run(world, 1.5);
    expect(me.alive).toBe(true);
    expect(me.gadgetAt - world.tick).toBe(ticks(WAIT) - ticks(1.5));
  });

  test('works right after an attack, needs no ammo and fills no super', () => {
    const { world, me, foe } = duel(OPEN, { gadget: fist });
    const before = foe.hp;
    me.ammo = 0;
    me.busyUntil = world.tick + 20;
    world.command(me, gadget());
    expect(foe.hp).toBe(before - 500);
    expect(me.charge).toBe(0);
  });

  test('does not work while somebody hacks you, or while you cannot move', () => {
    const { world, me, foe } = duel(OPEN, { gadget: fist });
    world.hack(foe, 1);
    expect(isHacked(me, world.tick)).toBe(true);
    world.command(me, gadget());
    expect(me.gadgetsUsed).toBe(0);
    run(world, 1.2);
    me.stunUntil = world.tick + 10;
    world.command(me, gadget());
    expect(me.gadgetsUsed).toBe(0);
  });

  test('everybody can use both of theirs, in every direction, without breaking anything', () => {
    for (const def of BRAWLERS.flatMap((b) => ([0, 1] as const).map((n) => withKit(b, { star: 0, gadget: n })))) {
      for (const angle of [0, 135, 270]) {
        const { world, me } = duel(WALL, def);
        world.command(me, gadget(angle, 4));
        expect(me.gadgetsUsed, def.id).toBe(1);
        run(world, 8, () => world.command(me, press({ move: (world.tick * 3) % 360 })));
        expect(world.grid.fits(me.x, me.y, 0.3), def.id).toBe(true);
      }
    }
  });
});

describe('kinds of gadgets', () => {
  test('climbing: over a wall, where shots hit but no wall protects, and down again in a free place', () => {
    const { world, me } = duel(WALL, { gadget: climb });
    run(world, 0.5, () => world.command(me, press({ move: 0 })));
    world.command(me, gadget());
    expect(isClimbing(me, world.tick)).toBe(true);
    // Stands still in the middle of the wall until the time is over.
    run(world, 0.7, () => world.command(me, press({ move: 0 })));
    expect(world.grid.tileAt(me.x, me.y)).toBe(Tile.Wall);
    run(world, 0.5);
    expect(world.grid.fits(me.x, me.y, 0.35)).toBe(true);
  });

  test('a shot hits somebody on top of a wall', () => {
    const { world, me, foe } = duel(['..............', '.1..#.......2.', '..............'], { gadget: { ...climb, climbs: { seconds: 6 } } });
    world.command(me, gadget());
    while (me.x < 4.5) {
      world.command(me, press({ move: 0 }));
      world.step();
    }
    [foe.x, foe.y] = [8.5, 1.5];
    const before = me.hp;
    world.command(foe, attack(180));
    run(world, 1);
    expect(me.hp).toBeLessThan(before);
    // And the other way: from up there you shoot over the edge.
    const theirs = foe.hp;
    world.command(me, attack(0));
    run(world, 1);
    expect(foe.hp).toBeLessThan(theirs);
  });

  test('a teleport goes through walls and ends in a free place', () => {
    const { world, me } = duel(WALL, { gadget: { ...blink, range: 6 } });
    world.command(me, gadget(0, 3.5));
    // Three and a half tiles away is inside of the wall.
    expect(world.grid.fits(me.x, me.y, 0.35)).toBe(true);
    world.command(me, press({ move: -1 }));
    run(world, WAIT);
    world.command(me, gadget(0, 6));
    expect(me.x).toBeGreaterThan(7);
  });

  test('undo brings back the place and the health, but takes nothing away', () => {
    const undo: GadgetAbility = { ...words, kind: 'buff', rewinds: { seconds: 2 } };
    const { world, me, foe } = duel(FAR, { gadget: undo });
    run(world, 2.5);
    const { x, y, hp } = me;
    world.hurt(me, 1200, foe, true);
    run(world, 1, () => world.command(me, press({ move: 90 })));
    expect(me.y).toBeGreaterThan(y + 1);
    world.command(me, gadget());
    expect(distance(me.x, me.y, x, y)).toBeLessThan(0.05);
    expect(me.hp).toBe(hp);
    // With more health than back then nothing gets lost.
    me.hp = 1000;
    run(world, 2.5);
    me.hp = 3000;
    run(world, WAIT - 2.4);
    me.hp = 4000;
    world.command(me, gadget());
    expect(me.hp).toBeGreaterThanOrEqual(4000);
  });

  test('pulling brings enemies closer', () => {
    const { world, me, foe } = duel(OPEN, { gadget: { ...fist, effects: { knockback: -1.5 } } });
    const before = distance(me.x, me.y, foe.x, foe.y);
    world.command(me, gadget());
    run(world, 0.6);
    expect(distance(me.x, me.y, foe.x, foe.y)).toBeLessThan(before - 0.7);
  });

  test('a little wall does not replace the big one, and nobody gets hurt behind it for a moment', () => {
    const wall = { ...words, kind: 'summon' as const, range: 5, hp: 1000, seconds: 8, wall: true, count: 3 };
    const { world, me, foe } = duel(FAR, { super: { ...wall, charge: 1000 }, gadget: { ...wall, range: 2, ducks: 1 } });
    me.charge = 1;
    world.command(me, superAttack(0, 5));
    run(world, 1);
    const big = world.structures.length;
    expect(big).toBeGreaterThan(1);
    world.command(me, gadget(180, 1));
    expect(world.structures.length).toBeGreaterThan(big);
    expect(world.structures.filter((s) => isSuper(s.src)).length).toBe(big);
    const before = me.hp;
    world.hurt(me, 500, foe, true);
    expect(me.hp).toBe(before);
    run(world, 1.2);
    world.hurt(me, 500, foe, true);
    expect(me.hp).toBe(before - 500);
  });

  test('a balloon twin goes off with a bang, when somebody pops it and when its time is over', () => {
    const twin: GadgetAbility = { ...words, kind: 'summon', range: 3, hp: 400, seconds: 3, decoy: true, bursts: { damage: 700, radius: 2 } };
    for (const popped of [true, false]) {
      const { world, me, foe } = duel(OPEN, { gadget: twin });
      const before = foe.hp;
      world.command(me, gadget(0, 1));
      expect(world.structures.length).toBe(1);
      if (popped) world.hurt(world.structures[0], 500, foe, true);
      else run(world, 3.2);
      expect(world.structures.length).toBe(0);
      expect(foe.hp).toBe(before - 700);
    }
  });

  test('training pays off: every time does more, up to the third, and a knockout ends it', () => {
    const { world, me, foe } = duel(FAR, { gadget: { ...words, kind: 'buff', pump: { damage: 20, rate: 0, seconds: 2, grows: true } } }, {}, sandbox({ respawn: 1 }));
    for (const damage of [0.2, 0.4, 0.6, 0.6]) {
      world.command(me, gadget());
      expect(me.pump?.damage).toBeCloseTo(damage);
      run(world, WAIT + 0.1);
    }
    world.hurt(me, 99999, foe, true);
    run(world, 1.5);
    world.command(me, gadget());
    expect(me.pump?.damage).toBeCloseTo(0.2);
  });

  test('an anchor pulls the first one all the way, but never past whoever threw it', () => {
    const anchor: GadgetAbility = { ...words, kind: 'shoot', damage: 100, range: 11, speed: 20, effects: { knockback: -20 }, look: { shape: 'anchor', color: '#5b6b80' } };
    const { world, me, foe } = duel(FAR, { gadget: anchor });
    world.command(me, gadget());
    run(world, 2);
    expect(foe.x).toBeGreaterThan(me.x + 0.7);
    expect(distance(me.x, me.y, foe.x, foe.y)).toBeLessThan(1.6);
  });

  test('a row lands across the way you throw, and burns from one side to the other', () => {
    const fire: GadgetAbility = { ...words, kind: 'throw', damage: 100, range: 6, radius: 0.6, count: 5, scatter: 1, row: true, pool: { radius: 0.6, seconds: 3, damage: 200, color: '#ff7a1a' }, look: { shape: 'flame', color: '#ff8a2b' } };
    const rows = Array.from({ length: 9 }, (_, y) => (y === 4 ? '.1..........2.' : '..............'));
    const { world, me } = duel(rows, { gadget: fire });
    world.command(me, gadget(0, 5));
    run(world, 2);
    const spots = world.pools.map(({ x, y }) => [Math.round((x - me.x) * 10) / 10, Math.round((y - me.y) * 10) / 10]).sort(([, a], [, b]) => a - b);
    expect(spots).toEqual([-2, -1, 0, 1, 2].map((y) => [5, y]));
  });

  test('an extra life: health runs out, but nobody goes down until it is over', () => {
    const { world, me, foe } = duel(FAR, { gadget: { ...words, kind: 'buff', stands: { seconds: 2 } } });
    world.command(me, gadget());
    for (let i = 0; i < 5; i++) world.hurt(me, 5000, foe, true);
    expect(me.alive).toBe(true);
    expect(me.hp).toBe(1);
    run(world, 2.1);
    world.hurt(me, 50, foe, true);
    expect(me.alive).toBe(false);
  });

  test('a surprise is one of them, and all of them come some day', () => {
    const got = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const { world, me } = duel(FAR, { gadget: { ...words, kind: 'buff', oneOf: [{ heal: 500 }, { reloads: true }, { shield: { percent: 50, seconds: 2 } }] } });
      for (let n = 0; n < i; n++) world.random();
      [me.hp, me.ammo] = [1000, 0];
      world.command(me, gadget());
      const now = [me.hp > 1000 && 'heal', me.ammo > 1 && 'reload', me.guard && 'shield'].filter(Boolean);
      expect(now.length).toBe(1);
      got.add(String(now[0]));
    }
    expect(got.size).toBe(3);
  });

  test('a cloud stays behind whoever runs off, and running into somebody does nothing', () => {
    const cloud = { count: 1, scatter: 0, damage: 300, radius: 1.5, look: { shape: 'cloud' as const, color: '#9fcf4a' } };
    const { world, me, foe } = duel(['..............', '.1.2..........', '..............'], { gadget: { ...words, kind: 'dash', damage: 0, range: 5, speed: 15, drops: cloud } });
    const before = foe.hp;
    world.command(me, gadget(0, 5));
    run(world, 0.3);
    expect(foe.hp).toBe(before);
    expect(me.x).toBeGreaterThan(5);
    [foe.x, foe.y] = [1.5, 1.5];
    run(world, 0.4);
    expect(foe.hp).toBe(before - 300);
  });

  test('all attacks are back at once', () => {
    const { world, me } = duel(FAR, { gadget: { ...words, kind: 'buff', reloads: true } });
    me.ammo = 0.2;
    world.command(me, gadget());
    expect(me.ammo).toBe(me.magazine);
  });
});

test('every gadget has a picture of its own', () => {
  const logos = BRAWLERS.flatMap(gadgetsOf).map((ability) => ability.logo);
  expect(new Set(logos).size).toBe(BRAWLERS.length * 2);
});

test('the green button does what the player chose', () => {
  for (const def of BRAWLERS) {
    const [first, second] = gadgetsOf(def);
    for (const star of [0, 1] as const) {
      expect(withKit(def, { star, gadget: 0 }).gadget, def.id).toEqual(first);
      expect(withKit(def, { star, gadget: 1 }).gadget, def.id).toEqual(second);
    }
    expect(withKit(def, readKit({ gadget: 1 })), 'made once').toBe(withKit(def, readKit({ gadget: 1 })));
    expect(createFighter(0, 'Me', def, 0, false, readKit({ gadget: 1 })).def.gadget).toEqual(second);
  }
  // Nonsense from outside means the first one.
  for (const gadget of [2, '1', null, undefined]) expect(readKit({ gadget }).gadget).toBe(0);
});

test('whoever is random gets every super and both attacks, now and then', () => {
  const hillel = BRAWLERS.find((b) => b.id === 'hillel');
  if (!hillel) throw new Error('he is gone');
  const { world, me } = duel(FAR, hillel);
  const [supers, attacks] = [new Set<number>(), new Set<number>()];
  for (let i = 0; i < 40; i++) {
    me.charge = 1;
    me.ammo = 3;
    me.busyUntil = 0;
    supers.add(me.upcoming);
    world.command(me, superAttack(90, 3));
    me.busyUntil = 0;
    attacks.add(me.next);
    world.command(me, attack(90));
    run(world, 0.2);
  }
  expect([...supers].sort()).toEqual([1, 6, 7]);
  expect([...attacks].sort()).toEqual([0, 3]);
});

test.each([
  ['climbing', climb],
  ['a teleport', blink],
])('%s looks the same on your own screen and in the room', (kind, spec) => {
  const map = drawMap(WALL);
  const { world, me } = duel(WALL, { gadget: spec });
  expect(world).toBeInstanceOf(World);
  const self = new Self(new Grid(map.width, map.height, map.tiles), MAX_AMMO);
  const facts = (): WireSelf => [
    300, 0, Math.round(walkingSpeed(me, world.tick) * 1000), 1, -1, 0, Math.round(me.vx * 1000), Math.round(me.vy * 1000),
    Math.max(0, me.gadgetAt - world.tick), Math.max(0, me.climbUntil - world.tick), 1,
  ];
  world.step();
  self.update(world.tick, me.x, me.y, 0, 0, facts());
  self.place(DT, 0, 0, world.tick);
  // The room answers six steps late.
  const answers: Parameters<Self['update']>[] = [];
  let [worst, onWall] = [0, 0];
  for (let i = 0; i < 90; i++) {
    const pressed = i === 20;
    const seq = self.walk(0, pressed ? { gadget: spec, angle: 0, away: 4 } : undefined);
    world.command(me, { seq, move: 0, fire: pressed ? { slot: 4, angle: 0, distance: 4 } : undefined });
    world.step();
    answers.push([world.tick, me.x, me.y, 0, seq, facts()]);
    if (answers.length > 6) self.update(...(answers.shift() as Parameters<Self['update']>));
    self.place(DT, 0, 0, world.tick);
    worst = Math.max(worst, distance(self.x, self.y, me.x, me.y));
    if (world.grid.tileAt(me.x, me.y) === Tile.Wall) onWall++;
    // Your own screen knows at once that it recharges.
    expect(self.resting > 0).toBe(i >= 20);
  }
  if (kind === 'climbing') expect(onWall).toBeGreaterThan(5);
  expect(me.x, 'behind the wall').toBeGreaterThan(7);
  expect(worst).toBeLessThan(0.35);
});
