import { describe, expect, test } from 'vitest';
import { BODY_RADIUS, MAX_AMMO, SPEEDS } from '../shared/config.ts';
import type { Ability, SuperAbility } from '../shared/brawlers/types.ts';
import { Grid, slide, Tile } from '../shared/sim/grid.ts';
import { attack, drawMap, duel, press, run, sandbox, superAttack } from './helpers.ts';

const OPEN = ['..........', '..........', '.1...2....', '..........', '..........'];

const shot = (changes: object = {}): Ability =>
  ({
    kind: 'shoot',
    name: 'Shot',
    description: '',
    damage: 1000,
    range: 8,
    speed: 12,
    look: { shape: 'bullet', color: '#ffffff' },
    ...changes,
  }) as Ability;

describe('walking', () => {
  test('goes at the brawler’s speed', () => {
    const { world, me } = duel(OPEN, { speed: 'normal' });
    const start = me.x;
    run(world, 1, () => world.command(me, press({ move: 0 })));
    expect(me.x - start).toBeCloseTo(SPEEDS.normal, 1);
  });

  test('never ends up inside a wall, from any direction', () => {
    const map = drawMap(['.......', '.#.#.#.', '.......', '.#.X.=.', '....~..', '.#.#.#.', '.......']);
    const grid = new Grid(map.width, map.height, map.tiles);
    let x = 3.5;
    let y = 2.5;
    let random = 7;
    for (let i = 0; i < 20000; i++) {
      random = (random * 16807) % 2147483647;
      const heading = (random % 360) * (Math.PI / 180);
      const reach = random % 5 === 0 ? 0.6 : 0.1;
      ({ x, y } = slide(grid, x, y, Math.cos(heading) * reach, Math.sin(heading) * reach, BODY_RADIUS));
      expect(grid.fits(x, y, BODY_RADIUS - 0.01)).toBe(true);
    }
  });

  test('slides along a wall instead of getting stuck on the seams', () => {
    const map = drawMap(['..........', '..........', '##########']);
    const grid = new Grid(map.width, map.height, map.tiles);
    let at = { x: 1, y: 1.6 };
    for (let i = 0; i < 60; i++) at = slide(grid, at.x, at.y, 0.07, 0.07, BODY_RADIUS);
    expect(at.x).toBeCloseTo(5.2, 1);
    expect(at.y).toBeCloseTo(1.6, 2);
  });
});

describe('shooting', () => {
  test('hurts an enemy and uses one ammo', () => {
    const { world, me, foe } = duel(OPEN, { attack: shot() });
    world.command(me, attack(0));
    expect(me.ammo).toBe(MAX_AMMO - 1);
    run(world, 0.6);
    expect(foe.hp).toBe(foe.maxHp - 1000);
  });

  test('is stopped by walls but not by water', () => {
    const wall = duel(['.1.#.2....'], { attack: shot() });
    wall.world.command(wall.me, attack(0));
    run(wall.world, 1);
    expect(wall.foe.hp).toBe(wall.foe.maxHp);

    const water = duel(['.1.~.2....'], { attack: shot() });
    water.world.command(water.me, attack(0));
    run(water.world, 1);
    expect(water.foe.hp).toBeLessThan(water.foe.maxHp);
  });

  test('does not go farther than its range', () => {
    const { world, me, foe } = duel(['.1......2.'], { attack: shot({ range: 5 }) });
    world.command(me, attack(0));
    run(world, 1.5);
    expect(foe.hp).toBe(foe.maxHp);
  });

  test('never hurts teammates', () => {
    const { world, me, foe } = duel(OPEN, { attack: shot() });
    foe.team = 0;
    world.command(me, attack(0));
    run(world, 1);
    expect(foe.hp).toBe(foe.maxHp);
  });

  test('needs ammo, which comes back over time', () => {
    const { world, me } = duel(OPEN, { attack: shot({ cooldown: 0.1 }), reload: 1 });
    run(world, 0.9, () => world.command(me, attack(180)));
    expect(world.events.filter((e) => e.t === 'fire')).toHaveLength(3);
    run(world, 4);
    expect(me.ammo).toBe(MAX_AMMO);
  });

  test('an attack pressed a moment too early still happens', () => {
    const { world, me } = duel(OPEN, { attack: shot({ cooldown: 0.5 }) });
    world.command(me, attack(180));
    run(world, 0.35);
    world.command(me, attack(180));
    expect(me.ammo).toBeGreaterThan(2);
    run(world, 0.3);
    expect(me.ammo).toBeLessThan(2);
  });

  test('bounces around a corner when the ability says so', () => {
    const rows = ['XXXXXXXXXX', 'X1.......X', 'X.......2X', 'XXXXXXXXXX'];
    const { world, me, foe } = duel(rows, { attack: shot({ bounces: 2, range: 20 }) });
    foe.x = 1.5;
    foe.y = 2.5;
    me.x = 1.5;
    me.y = 1.5;
    world.command(me, attack(8));
    run(world, 2.5);
    expect(foe.hp).toBeLessThan(foe.maxHp);
  });

  test('heals teammates when the ability says so', () => {
    const { world, me, foe } = duel(OPEN, { attack: shot({ heal: 500, pierce: true }) });
    foe.team = 0;
    foe.hp = 1000;
    foe.lastHurt = world.tick; // no healing by itself yet
    world.command(me, attack(0));
    run(world, 0.8);
    expect(foe.hp).toBe(1500);
    expect(me.stats.healing).toBe(500);
  });
});

describe('supers', () => {
  const superShot = (changes: object): SuperAbility => ({ ...shot(changes), charge: 2000 }) as SuperAbility;

  test('fill up from damage and empty when used', () => {
    const { world, me, foe } = duel(OPEN, { attack: shot(), super: superShot({}) });
    world.command(me, superAttack(0));
    run(world, 0.5);
    expect(foe.hp).toBe(foe.maxHp);
    world.command(me, attack(0));
    run(world, 0.7);
    expect(me.charge).toBeCloseTo(0.5);
    world.command(me, attack(0));
    run(world, 0.7);
    expect(me.charge).toBe(1);
    world.command(me, superAttack(0));
    expect(me.charge).toBe(0);
    run(world, 0.7);
    expect(me.charge).toBe(0);
  });

  test('can break walls', () => {
    const { world, me, foe } = duel(['.1.#=2....'], { super: superShot({ breaksWalls: true }) });
    me.charge = 1;
    world.command(me, superAttack(0));
    run(world, 1);
    expect(world.grid.tile(3, 0)).toBe(Tile.Floor);
    expect(world.grid.tile(4, 0)).toBe(Tile.Floor);
    expect(foe.hp).toBeLessThan(foe.maxHp);
    expect(world.broken).toEqual([3, 4]);
  });

  test('stun, slow, burn and push the enemy', () => {
    const effects = {
      stun: 1,
      slow: { percent: 50, seconds: 3 },
      burn: { damage: 600, seconds: 2 },
      knockback: 1.5,
    };
    const { world, me, foe } = duel(OPEN, { super: superShot({ effects, damage: 100 }) });
    me.charge = 1;
    world.command(me, superAttack(0));
    run(world, 0.7);
    expect(foe.x).toBeCloseTo(7, 1);
    const stunnedAt = foe.x;
    world.command(foe, press({ move: 0 }));
    expect(foe.x).toBe(stunnedAt);
    run(world, 0.8);
    world.command(foe, press({ move: 0 }));
    expect(foe.x - stunnedAt).toBeCloseTo((SPEEDS.normal * 0.5) / 30, 3);
    run(world, 1.5);
    expect(foe.hp).toBe(foe.maxHp - 700);
  });

  test('a jump goes over walls and nobody can hit you in the air', () => {
    const jump = { kind: 'dash', name: '', description: '', damage: 500, range: 6, speed: 9, jump: true, radius: 1.5, color: '#ffffff', charge: 1000 } as SuperAbility;
    const { world, me, foe } = duel(['.1.XX2....'], { super: jump });
    me.charge = 1;
    world.command(me, superAttack(0, 4));
    run(world, 0.2);
    expect(world.hurt(me, 500, foe, true)).toBe(0);
    run(world, 0.6);
    expect(me.x).toBeCloseTo(5.5, 1);
    expect(foe.hp).toBe(foe.maxHp - 500);
  });

  test('a jump that hunts lands on somebody who walks away', () => {
    const jump = { kind: 'dash', name: '', description: '', damage: 500, range: 6, speed: 7, jump: true, height: 8, hunts: true, radius: 1, color: '#ffffff', charge: 1000 } as SuperAbility;
    const { world, me, foe } = duel(['..........', '.1..2.....', '..........'], { super: jump });
    me.charge = 1;
    const landings: number[] = [];
    world.command(me, superAttack(0, 3));
    // Walks for the first half second, then stands still.
    for (let i = 0; i < 45; i++) {
      if (i < 15) world.command(foe, press({ move: 0 }));
      world.step();
      for (const event of world.events) if (event.t === 'land') landings.push(event.x);
      world.events = [];
    }
    expect(foe.x).toBeGreaterThan(5.4);
    expect(foe.hp).toBe(foe.maxHp - 500);
    expect(landings).toHaveLength(1);
    expect(landings[0]).toBeCloseTo(foe.x, 1);
  });

  test('a carton is shaken before it flies, and a stun stops that', () => {
    const milk = { kind: 'throw', name: '', description: '', damage: 500, range: 6, radius: 1.5, shake: 0.7, look: { shape: 'milk', color: '#ffffff' }, color: '#ffffff', charge: 1000 } as unknown as SuperAbility;
    for (const stunned of [false, true]) {
      const { world, me, foe } = duel(['.1..2....'], { super: milk });
      me.charge = 1;
      world.command(me, superAttack(0, 3));
      run(world, 0.5);
      expect(foe.hp).toBe(foe.maxHp);
      if (stunned) me.stunUntil = world.tick + 15;
      run(world, 1.2);
      expect(foe.hp).toBe(foe.maxHp - (stunned ? 0 : 500));
    }
  });

  test('a dash stops at walls and hits each enemy once', () => {
    const dash = { kind: 'dash', name: '', description: '', damage: 500, range: 7, speed: 14, color: '#ffffff', charge: 1000 } as SuperAbility;
    const { world, me, foe } = duel(['.1...2.X..'], { super: dash });
    me.charge = 1;
    world.command(me, superAttack(0));
    run(world, 1);
    expect(foe.hp).toBe(foe.maxHp - 500);
    expect(me.x).toBeCloseTo(7 - BODY_RADIUS, 1);
  });

  test('a turret shoots by itself and disappears', () => {
    const turret = {
      kind: 'summon', name: '', description: '', range: 3, hp: 1000, seconds: 3, color: '#ffffff', charge: 1000,
      weapon: { damage: 100, every: 0.5, range: 6, speed: 12, look: { shape: 'bullet', color: '#ffffff' } },
    } as SuperAbility;
    const { world, me, foe } = duel(OPEN, { super: turret });
    me.charge = 1;
    world.command(me, superAttack(0, 2));
    run(world, 2.5);
    expect(foe.hp).toBeLessThan(foe.maxHp - 200);
    expect(me.charge).toBe(0);
    run(world, 1);
    expect(world.structures).toHaveLength(0);
  });
});

describe('staying alive', () => {
  test('health comes back after a quiet moment', () => {
    const { world, me, foe } = duel(OPEN);
    world.hurt(me, 2000, foe, false);
    run(world, 2.5);
    expect(me.hp).toBe(me.maxHp - 2000);
    run(world, 4);
    expect(me.hp).toBeGreaterThan(me.maxHp - 200);
  });

  test('a knocked out fighter comes back, safe for a moment', () => {
    const { world, me, foe } = duel(OPEN, {}, {}, sandbox({ respawn: 2 }));
    world.hurt(foe, 99999, me, false);
    expect(foe.alive).toBe(false);
    expect(me.stats.knockouts).toBe(1);
    run(world, 2.1);
    expect(foe.alive).toBe(true);
    expect(foe.hp).toBe(foe.maxHp);
    expect(world.hurt(foe, 1000, me, false)).toBe(0);
    run(world, 2.1);
    expect(world.hurt(foe, 1000, me, false)).toBe(1000);
  });
});

describe('bushes', () => {
  const rows = ['..........', '.1....**2.', '......**..'];

  test('hide a fighter until they attack, get hurt or somebody comes close', () => {
    const { world, me, foe } = duel(rows);
    expect(world.isVisible(0, foe)).toBe(true);
    foe.x = 7.5;
    foe.y = 1.5;
    expect(world.isVisible(0, foe)).toBe(false);
    expect(world.isVisible(1, foe)).toBe(true);

    world.command(foe, attack(90));
    expect(world.isVisible(0, foe)).toBe(true);
    run(world, 1.2);
    expect(world.isVisible(0, foe)).toBe(false);

    me.x = 5.7;
    expect(world.isVisible(0, foe)).toBe(true);
  });
});

test('power-ups make you stronger', () => {
  const { world, me, foe } = duel(OPEN, { attack: shot() });
  world.dropPickup('power', me.x, me.y, 0);
  run(world, 0.7);
  expect(me.power).toBe(1);
  expect(me.maxHp).toBe(me.def.hp + 500);
  world.command(me, attack(0));
  run(world, 0.7);
  expect(foe.hp).toBe(foe.maxHp - 1100);
});

test('some bullets hurt more from far away', () => {
  const dealt = (away: number) => {
    const { world, me, foe } = duel(OPEN, { attack: shot({ damage: 500, farDamage: 1500, range: 10 }) });
    foe.x = me.x + away;
    foe.y = me.y;
    world.command(me, attack(0));
    run(world, 1.5);
    return foe.maxHp - foe.hp;
  };
  expect(dealt(1)).toBeLessThan(620);
  expect(dealt(5)).toBeGreaterThan(850);
  expect(dealt(7)).toBeGreaterThan(dealt(5) + 150);
});

describe('walking on walls', () => {
  const rows = ['..............', '.1..###.....2.', '..............'];
  const climb = { kind: 'climb', name: 'Climb', description: '', seconds: 3, uses: 1 } as const;
  const use = () => press({ gadget: 0 });

  test('goes over walls until the time is up', () => {
    const { world, me } = duel(rows, { gadget: climb });
    run(world, 1.5, () => world.command(me, press({ move: 0 })));
    expect(me.x, 'a wall stops everybody else').toBeCloseTo(3.6);
    world.command(me, use());
    run(world, 1.2, () => world.command(me, press({ move: 0 })));
    expect(world.grid.tileAt(me.x, me.y)).toBe(Tile.Wall);
    run(world, 2);
    expect(world.grid.fits(me.x, me.y, BODY_RADIUS), 'nobody stays inside a wall').toBe(true);

    const { x, y } = me;
    world.command(me, use());
    expect(me.gadgets).toBe(0);
    run(world, 0.1);
    expect([me.x, me.y, me.climbUntil], 'it works only once here').toEqual([x, y, 0]);
  });

  test('never leaves the map', () => {
    const { world, me } = duel(rows, { gadget: climb });
    world.command(me, use());
    run(world, 2.8, () => world.command(me, press({ move: 200 })));
    expect(me.x).toBeGreaterThanOrEqual(BODY_RADIUS - 0.001);
    expect(me.y).toBeGreaterThanOrEqual(BODY_RADIUS - 0.001);
  });

  test('up there you can shoot and be shot', () => {
    const { world, me, foe } = duel(rows, { gadget: climb, attack: shot() }, { attack: shot() });
    world.command(me, use());
    me.x = 5.5;
    me.y = 1.5;
    foe.x = 9.5;
    foe.y = 1.5;
    world.command(me, attack(0));
    world.command(foe, attack(180));
    run(world, 1);
    expect(foe.hp).toBeLessThan(foe.maxHp);
    expect(me.hp).toBeLessThan(me.maxHp);
  });
});

describe('a teleport', () => {
  const blink = { kind: 'teleport', name: 'Blink', description: '', tiles: 4, uses: 2 } as const;

  test('goes to the other side of a wall', () => {
    const { world, me } = duel(['..........', '.1.##...2.', '..........'], { gadget: blink });
    world.command(me, press({ gadget: 0 }));
    expect(me.x).toBeCloseTo(5.5);
    expect(me.y).toBeCloseTo(1.5);
  });

  test('stays on the map and never ends inside a wall', () => {
    const { world, me } = duel(['.....#....', '.1...#..2.', '.....#....'], { gadget: blink });
    world.command(me, press({ gadget: 180 }));
    expect(world.grid.fits(me.x, me.y, BODY_RADIUS)).toBe(true);
    expect(me.x).toBeLessThan(1.5);
    me.x = 1.5;
    world.command(me, press({ gadget: 0 }));
    expect(world.grid.fits(me.x, me.y, BODY_RADIUS)).toBe(true);
    expect(me.gadgets).toBe(0);
  });
});

test('a super can hop many times, from enemy to enemy', () => {
  const special = { kind: 'dash', name: 'Hop', description: '', charge: 1000, damage: 300, range: 5, speed: 9, jump: true, hunts: true, hops: 3, radius: 1.2, color: '#ffffff' } as SuperAbility;
  const { world, me, foe } = duel(OPEN, { super: special });
  me.charge = 1;
  world.command(me, superAttack(0, 4));
  let jumps = 0;
  run(world, 3, () => {
    jumps += world.events.filter((e) => e.t === 'jump').length;
    world.events = [];
  });
  expect(jumps).toBe(3);
  expect(foe.maxHp - foe.hp).toBe(900);
  expect(me.motion).toBeNull();
});

test('a scooter runs over enemies, but not again right away', () => {
  const special = { kind: 'buff', name: 'Ride', description: '', charge: 1000, speed: { percent: 50, seconds: 2 }, ride: { damage: 400 }, color: '#ffffff' } as SuperAbility;
  const { world, me, foe } = duel(OPEN, { super: special });
  me.charge = 1;
  foe.x = me.x + 0.9;
  foe.y = me.y;
  world.command(me, superAttack(0));
  run(world, 0.5);
  expect(foe.maxHp - foe.hp).toBe(400);
  run(world, 1);
  expect(foe.maxHp - foe.hp).toBe(800);
  run(world, 1);
  expect(me.ride).toBeNull();
});

test('a pumped brawler hits harder, attacks faster, and stops being pumped', () => {
  const special = { kind: 'buff', name: 'Pump', description: '', charge: 1000, pump: { damage: 50, rate: 100, seconds: 3 }, color: '#ffffff' } as SuperAbility;
  const { world, me, foe } = duel(OPEN, { super: special });
  const wait = (): number => {
    me.ammo = 0;
    let steps = 0;
    for (; me.ammo < 1; steps++) run(world, 1 / 30);
    return steps;
  };
  const slow = wait();
  me.charge = 1;
  world.command(me, superAttack(0));
  run(world, 1 / 30);
  expect(wait()).toBeCloseTo(slow / 2, -0.5);
  const full = foe.hp;
  world.strike(me, 0, foe, 100, undefined, 1, 0);
  expect(full - foe.hp).toBe(150);
  run(world, 3);
  const later = foe.hp;
  world.strike(me, 0, foe, 100, undefined, 1, 0);
  expect(later - foe.hp).toBe(100);
});

test('a hug holds one enemy, squeezes and then throws them back', () => {
  const special = { kind: 'dash', name: 'Hug', description: '', charge: 1000, damage: 900, range: 6, speed: 10, hugs: { seconds: 1.5, squeezes: 3 }, effects: { knockback: 1.5 }, color: '#ffffff' } as SuperAbility;
  const { world, me, foe } = duel(OPEN, { super: special });
  me.charge = 1;
  foe.x = me.x + 2.5;
  foe.y = me.y;
  world.command(me, superAttack(0));
  run(world, 0.6);
  expect(me.motion?.kind).toBe('hug');
  expect(foe.stunUntil).toBeGreaterThan(world.tick);
  expect(foe.x - me.x).toBeCloseTo(0.8, 1);
  run(world, 2);
  expect(me.motion).toBeNull();
  expect(foe.maxHp - foe.hp).toBe(900);
  expect(foe.x - me.x).toBeGreaterThan(1.5);
});

test('helpers come out of their house one by one, and none when the house is gone', () => {
  const special = {
    kind: 'summon', name: '', description: '', range: 3, hp: 1000, seconds: 10, color: '#ffffff', charge: 1000, walks: 2,
    weapon: { damage: 10, every: 1, range: 4, speed: 10, look: { shape: 'heart', color: '#ffffff' } },
    house: { hp: 1500, count: 3, every: 1, sign: 'Hi' },
  } as SuperAbility;
  const { world, me, foe } = duel(OPEN, { super: special });
  const kids = () => world.structures.filter((s) => s.kind === 'helper');
  me.charge = 1;
  world.command(me, superAttack(0, 2));
  run(world, 0.8);
  expect(kids()).toHaveLength(1);
  run(world, 1);
  expect(kids()).toHaveLength(2);
  const house = world.structures.find((s) => s.kind === 'house');
  if (!house) throw new Error('no house');
  world.hurt(house, 99999, foe, false);
  run(world, 2);
  expect(kids()).toHaveLength(2);
  const [a, b] = kids();
  expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.4);
  run(world, 7);
  expect(world.structures).toHaveLength(0);
});

test('somebody who misses a lot hits only some of the time', () => {
  let hits = 0;
  const special = { kind: 'shoot', name: '', description: '', damage: 10, range: 6, speed: 20, misses: 40, cooldown: 0.05, look: { shape: 'ball', color: '#ffffff' } } as Ability;
  const { world, me, foe } = duel(OPEN, { attack: special });
  foe.x = me.x + 4;
  foe.y = me.y;
  for (let i = 0; i < 200; i++) {
    const before = foe.hp;
    me.ammo = 3;
    world.command(me, attack(0));
    run(world, 0.4);
    if (foe.hp < before) hits++;
    foe.hp = foe.maxHp;
  }
  expect(hits).toBeGreaterThan(95);
  expect(hits).toBeLessThan(145);
});

test('a hack takes a second, and then enemies have no super and no gadget for a while', () => {
  const special = { kind: 'buff', name: '', description: '', charge: 1000, color: '#ffffff', hack: { typing: 1, seconds: 3, look: { shape: 'laptop', color: '#ffffff' } } } as SuperAbility;
  const { world, me, foe } = duel(OPEN, { super: special }, { gadget: { kind: 'teleport', name: '', description: '', uses: 3, tiles: 2 } });
  me.charge = 1;
  foe.charge = 1;
  world.command(me, superAttack(0));
  run(world, 0.9);
  expect(foe.hackedUntil).toBeLessThanOrEqual(world.tick);
  run(world, 0.3);
  expect(foe.hackedUntil).toBeGreaterThan(world.tick);
  expect(me.hackedUntil).toBe(0);
  world.command(foe, { ...superAttack(180), gadget: 0 });
  run(world, 0.5);
  expect(foe.charge).toBe(1);
  expect(foe.gadgets).toBe(3);
  run(world, 3);
  world.command(foe, superAttack(180));
  expect(foe.charge).toBeLessThan(1);
});

test('two attacks take turns, and both fill the super', () => {
  const shot = { kind: 'shoot', name: '', description: '', damage: 100, range: 8, speed: 12, look: { shape: 'ball', color: '#ffffff' } } as const;
  const { world, me, foe } = duel(OPEN, { attack: shot, secondAttack: { ...shot, damage: 200 } });
  const lost: number[] = [];
  for (let i = 0; i < 3; i++) {
    const [hp, charge] = [foe.hp, me.charge];
    world.command(me, attack(0));
    run(world, 1);
    lost.push(hp - foe.hp);
    expect(me.charge).toBeGreaterThan(charge);
  }
  expect(lost).toEqual([100, 200, 100]);
});

test('wild punches do not all land', () => {
  const wild = { kind: 'punch', name: '', description: '', damage: 10, range: 3, angle: 20, hits: 40, hitDelay: 0.04, wild: 90, color: '#ffffff' } as const;
  const { world, me, foe } = duel(['........', '.1.2....', '........'], { attack: wild });
  const hp = foe.hp;
  world.command(me, attack(0));
  run(world, 3);
  expect(hp - foe.hp).toBeGreaterThan(50);
  expect(hp - foe.hp).toBeLessThan(350);
});
