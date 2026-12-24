import { describe, expect, test } from 'vitest';
import { BRAWLERS } from '../shared/brawlers/index.ts';
import { BODY_RADIUS, MAX_AMMO, SPEEDS } from '../shared/config.ts';
import type { Ability, BrawlerDef, DashAbility, SuperAbility } from '../shared/brawlers/types.ts';
import type { Point } from '../shared/maps/types.ts';
import { Grid, slide, Tile } from '../shared/sim/grid.ts';
import { createFighter } from '../shared/sim/fighter.ts';
import { wayOut } from '../shared/sim/tactics.ts';
import { sizeOf, World } from '../shared/sim/world.ts';
import { attack, brawler, drawMap, duel, press, run, sandbox, superAttack } from './helpers.ts';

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

  test('some carry more attacks than others', () => {
    const { world, me } = duel(OPEN, { attack: shot({ cooldown: 0.1 }), reload: 1, ammo: 6 });
    run(world, 1.4, () => world.command(me, attack(180)));
    expect(world.events.filter((e) => e.t === 'fire')).toHaveLength(7);
    run(world, 7);
    expect(me.ammo).toBe(6);
  });

  test('a snowball bursts into a circle of small ones that hit the others', () => {
    const splits = { count: 6, damage: 100, range: 3, speed: 10, look: { shape: 'snowball', color: '#ffffff' } } as const;
    const rows = ['..........', '.1...2....', '..........'];
    const { world, me, foe } = duel(rows, { attack: shot({ splits }) });
    world.command(me, attack(0));
    run(world, 1.5);
    // The one who was hit by the big one does not get the small ones as well.
    expect(foe.hp).toBe(foe.maxHp - 1000);
    expect(world.events.filter((e) => e.t === 'shot' && e.bit)).toHaveLength(6);
    expect(world.bullets).toHaveLength(0);

    // At the end of its range, too. Somebody next to that spot gets hit by small ones only.
    const near = duel(['............', '.1........2.', '............'], { attack: shot({ range: 7, splits: { ...splits, count: 4 } }) });
    near.foe.x = 9.6;
    near.foe.y = 2.9;
    near.world.command(near.me, attack(0));
    run(near.world, 2);
    expect(near.foe.hp).toBe(near.foe.maxHp - 100);
  });

  test('a barrel breaks into two that roll left and right', () => {
    const splits = { count: 2, damage: 100, range: 3, speed: 10, look: { shape: 'barrel', color: '#a8672f' } } as const;
    const { world, me } = duel(['..........', '.1...#..2.', '..........'], { attack: shot({ splits }) });
    world.command(me, attack(0));
    run(world, 1);
    const turns = world.events.flatMap((e) => (e.t === 'shot' && e.bit ? [e.a] : []));
    expect(turns.sort((a, b) => a - b)).toEqual([90, 270]);
  });

  test('a shot only hits what it touches', () => {
    const hits = (side: number, shape: Partial<ReturnType<typeof shot>> = {}) => {
      const { world, me, foe } = duel(['.........', '.1...2...', '.........'], { attack: shot({ range: 6, size: 0.2, ...shape }) });
      foe.y += side;
      world.command(me, attack(0));
      run(world, 1);
      return foe.hp < foe.maxHp;
    };
    // The circle around the feet is 0.4 wide and the shot 0.2, to both sides.
    expect(hits(0.58)).toBe(true);
    expect(hits(0.63)).toBe(false);
    expect(hits(-0.63)).toBe(false);
    // What hurts more from far away also gets bigger on the way.
    expect(sizeOf({ damage: 1, farDamage: 2, range: 10, speed: 1, size: 0.2, look: { shape: 'ball', color: '#ffffff' } }, 0)).toBeCloseTo(0.26);
  });

  test('only a real hit counts as one, and not the fire after it', () => {
    const { world, me } = duel(['.....', '.1.2.', '.....'], { attack: shot({ effects: { burn: { damage: 400, seconds: 2 } } }) });
    const hits: (1 | undefined)[] = [];
    world.command(me, attack(0));
    run(world, 2.5, () => {
      for (const e of world.events) if (e.t === 'hit') hits.push(e.struck);
      world.events.length = 0;
    });
    expect(hits[0]).toBe(1);
    expect(hits.length).toBeGreaterThan(2);
    expect(hits.slice(1).every((struck) => struck === undefined)).toBe(true);
  });

  test('something bouncy splashes three times, and every splash is bigger', () => {
    const skips = { times: 3, splash: 0.5, grows: 0.5 };
    // The foe stands a bit to the side: only a big splash gets there.
    const rows = ['............', '.1..........', '............', '............'];
    const hits = (x: number) => {
      const { world, me, foe } = duel(rows.map((row, y) => (y === 2 ? `${row.slice(0, x)}2${row.slice(x + 1)}` : row)), { attack: shot({ range: 6, skips }) });
      foe.y += 0.1;
      world.command(me, attack(0));
      run(world, 1.2);
      return foe.hp < foe.maxHp;
    };
    // It touches the floor about 2.5, 4.5 and 6.5 tiles further on.
    expect(hits(3)).toBe(false);
    expect(hits(5)).toBe(true);
    expect(hits(7)).toBe(true);
    const { world, me, foe } = duel(OPEN, { attack: shot({ range: 6, skips }) });
    world.command(me, attack(0));
    run(world, 1.2);
    // Right in the way: once is enough.
    expect(foe.hp).toBe(foe.maxHp - 1000);
  });

  test('something bouncy that pierces goes through somebody, hurts them once, and flies on to the end', () => {
    const skips = { times: 3, splash: 0.5, grows: 0.5 };
    const flight = (pierce: boolean) => {
      const { world, me, foe } = duel(['............', '.1.2........', '............'], { attack: shot({ range: 6, skips, pierce }) });
      const seen: string[] = [];
      let farthest = 0;
      world.command(me, attack(0));
      run(world, 1.2, () => {
        for (const b of world.bullets) farthest = Math.max(farthest, b.x - me.x);
        for (const event of world.events) if (event.t === 'splat' || event.t === 'gone') seen.push(event.t);
        world.events = [];
      });
      expect(foe.hp).toBe(foe.maxHp - 1000);
      return { seen, farthest };
    };
    const through = flight(true);
    expect(through.seen).toEqual(['splat']);
    expect(through.farthest).toBeGreaterThan(5.5);
    const stopped = flight(false);
    expect(stopped.seen).toEqual(['gone']);
    expect(stopped.farthest).toBeLessThan(2.5);
  });

  test('clothes fly far apart and all arrive at the chosen spot', () => {
    const { world, me, foe } = duel(['............', '............', '............', '.1....2.....', '............', '............', '............'], { attack: shot({ bullets: 3, spread: 110, meets: true, damage: 300 }) });
    world.command(me, press({ fire: { slot: 0, angle: 0, distance: 5 } }));
    let wide = 0;
    run(world, 1, () => {
      const across = world.bullets.map((b) => b.y);
      wide = Math.max(wide, Math.max(...across) - Math.min(...across));
    });
    expect(wide).toBeGreaterThan(2);
    expect(foe.hp).toBe(foe.maxHp - 900);
  });

  test('a carrot that misses stays in the ground and burns the first one who steps on it', () => {
    const sticks = { radius: 0.3, seconds: 4, most: 2, burns: { damage: 300, seconds: 2 }, color: '#ff8a2b' };
    const { world, me, foe } = duel(['..........', '.1........', '..........', '........2.'], { attack: shot({ range: 4, bursts: 3, sticks }) });
    world.command(me, attack(0));
    run(world, 1);
    expect(world.pools).toHaveLength(2);
    [me.x, me.y] = [world.pools[0].x, world.pools[0].y];
    run(world, 0.2);
    expect(world.pools).toHaveLength(2);
    [foe.x, foe.y] = [world.pools[1].x, world.pools[1].y];
    me.x = 1;
    run(world, 0.2);
    expect(world.pools.length).toBeLessThan(2);
    foe.x = 9;
    run(world, 2.5);
    expect(foe.hp).toBe(foe.maxHp - 300);
    run(world, 2);
    expect(world.pools).toHaveLength(0);
    // Whoever is hit has had enough: that one does not stay.
    const close = duel(OPEN, { attack: shot({ sticks }) });
    close.world.command(close.me, attack(0));
    run(close.world, 1);
    expect(close.world.pools).toHaveLength(0);
  });

  test('a dumbbell comes back, hits whoever it missed, and only then reloads', () => {
    const rows = ['..........', '.1......2.', '..........'];
    const { world, me, foe } = duel(rows, { attack: shot({ range: 5, returns: true }), reload: 0.5, ammo: 1 });
    world.command(me, attack(0));
    run(world, 0.6);
    // It flew past, and now somebody steps into its way back.
    expect(world.events.filter((e) => e.t === 'back')).toHaveLength(1);
    expect(me.ammo).toBe(0);
    expect(foe.hp).toBe(foe.maxHp);
    foe.x = 3.5;
    run(world, 0.7);
    expect(foe.hp).toBe(foe.maxHp - 1000);
    expect(world.bullets).toHaveLength(0);
    run(world, 0.6);
    expect(me.ammo).toBe(1);
  });

  test('a dumbbell turns around at the first enemy, and does not hurt them twice', () => {
    const { world, me, foe } = duel(OPEN, { attack: shot({ returns: true }), ammo: 1 });
    world.command(me, attack(0));
    run(world, 2);
    expect(foe.hp).toBe(foe.maxHp - 1000);
    expect(world.bullets).toHaveLength(0);
  });

  test('a little Avner leaps from one enemy to the next', () => {
    const def = brawler({ attack: shot({ leaps: { times: 1, within: 4 } }) });
    const [me, a, b, c] = [0, 1, 1, 1].map((team, id) => createFighter(id, String(id), id ? brawler() : def, team, false));
    const map = drawMap(['............', '.1........2.', '............', '............', '............', '............']);
    const world = new World(map, sandbox(), [me, a, b, c], 1);
    Object.assign(me, { x: 1.5, y: 1.5 });
    Object.assign(a, { x: 5.5, y: 1.5 });
    Object.assign(b, { x: 7, y: 4 });
    Object.assign(c, { x: 9.5, y: 5.5 });
    world.command(me, attack(0));
    run(world, 2);
    expect([a, b, c].map((f) => f.maxHp - f.hp)).toEqual([1000, 1000, 0]);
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

  test('cuts the corner of a wall, but does not go through the middle', () => {
    const rows = ['........', '........', '...#....', '........', '........'];
    const grid = new Grid(8, 5, rows.join('').split('').map((c) => (c === '#' ? Tile.Wall : Tile.Floor)));
    const slope = Math.SQRT1_2;
    // Just past the corner at (3, 2), going down to the right... and through the middle of the wall.
    expect(grid.stopsShot(3.15, 2.85, slope, slope)).toBe(false);
    expect(grid.stopsShot(3.5, 2.5, slope, slope)).toBe(true);
    expect(grid.stopsShot(3.1, 2.5, 1, 0)).toBe(true);
    expect(grid.stopsShot(2.5, 2.5, 1, 0)).toBe(false);
    // The same from every spot inside, so the server and the screen always agree.
    for (const step of [0.02, 0.1, 0.2, 0.3]) expect(grid.stopsShot(3 + step, 2.65 + step, slope, slope)).toBe(false);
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

  test('a grudge hurts that one brawler more, with attack and super, and nobody else', () => {
    const omrezi = BRAWLERS.find((b) => b.id === 'omrezi')!;
    const lost = (id: string, command: ReturnType<typeof attack>) => {
      const { world, me, foe } = duel(['........', '.1.2....', '........'], omrezi, { id, hp: 50000 });
      me.charge = 1;
      world.command(me, command);
      run(world, 2);
      return foe.maxHp - foe.hp;
    };
    const usual = 'damage' in omrezi.attack ? 4 * omrezi.attack.damage : NaN;
    expect(lost('somebody', attack(0))).toBe(usual);
    expect(lost('heiblum', attack(0))).toBe(3 * usual);
    expect(lost('heiblum', superAttack(0, 2))).toBe(3 * lost('somebody', superAttack(0, 2)));
  });

  test('a jump that drops something hurts whoever stood there, and nobody where it lands', () => {
    const drops = { count: 4, scatter: 0.9, damage: 300, radius: 1.2, breaksWalls: true, look: { shape: 'boulder', color: '#ffffff' } } as const;
    const jump = { kind: 'dash', name: '', description: '', damage: 0, range: 8, speed: 8, jump: true, height: 4, drops, color: '#ffffff', charge: 1000 } as SuperAbility;
    const map = ['............', '............', '....12......', '............', '............'];
    const close = duel(map, { super: jump });
    close.me.charge = 1;
    close.world.command(close.me, superAttack(0, 6));
    run(close.world, 0.7);
    // Not all of them reach somebody who stands to the side.
    const lost = close.foe.maxHp - close.foe.hp;
    expect(lost).toBeGreaterThanOrEqual(600);
    expect(lost).toBeLessThanOrEqual(1200);
    const landing = duel(['............', '............', '.1.....2....', '............', '............'], { super: jump });
    landing.me.charge = 1;
    landing.world.command(landing.me, superAttack(0, 6));
    run(landing.world, 1.5);
    expect(landing.me.x).toBeCloseTo(7.5, 0);
    expect(landing.foe.hp).toBe(landing.foe.maxHp);
  });

  test('the way out goes away from everybody, but not into the edge of the map', () => {
    const jump = { kind: 'dash', name: '', description: '', damage: 0, range: 8, speed: 8, jump: true, color: '#ffffff' } as DashAbility;
    const { world } = duel(OPEN);
    const { width, height } = world.grid;
    const middle = { x: width / 2, y: height / 2 };
    const land = (from: Point, foe: Point) => {
      const way = (wayOut(from, [foe], jump, world.grid) * Math.PI) / 180;
      return Math.hypot(Math.min(width, Math.max(0, from.x + Math.cos(way) * 8)) - foe.x, Math.min(height, Math.max(0, from.y + Math.sin(way) * 8)) - foe.y);
    };
    expect(land(middle, { x: middle.x - 1, y: middle.y })).toBeGreaterThan(Math.min(8, width / 2) - 0.5);
    // With the back to the wall it has to go over their heads.
    expect(land({ x: 0.6, y: middle.y }, { x: 1.6, y: middle.y })).toBeGreaterThan(5);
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

describe('a wall', () => {
  const wall = { kind: 'summon', name: '', description: '', range: 5, hp: 1000, seconds: 5, color: '#ffffff', charge: 1000, wall: true, count: 3 } as SuperAbility;

  test('stops the shots of the others, but not ours, and is gone after a while', () => {
    const { world, me, foe } = duel(OPEN, { super: wall, attack: shot() }, { attack: shot() });
    me.charge = 1;
    world.command(me, superAttack(0, 2));
    expect(world.structures.map((s) => [s.x, s.y])).toEqual([[3.5, 1.5], [3.5, 2.5], [3.5, 3.5]]);
    run(world, 0.7);
    world.command(me, attack(0));
    run(world, 0.7);
    expect(foe.hp).toBe(foe.maxHp - 1000);
    world.command(foe, attack(180));
    run(world, 0.7);
    expect(me.hp).toBe(me.maxHp);
    // That was all one block can take.
    expect(world.structures).toHaveLength(2);
    expect(world.grid.tileAt(3.5, 2.5)).toBe(Tile.Floor);
    expect(world.grid.tileAt(3.5, 1.5)).toBe(Tile.Box);
    run(world, 4);
    expect(world.structures).toHaveLength(0);
    expect(world.grid.tileAt(3.5, 1.5)).toBe(Tile.Floor);
  });

  test('stops people, and shots that fly through people', () => {
    const { world, me, foe } = duel(OPEN, { super: wall }, { attack: shot({ pierce: true, damage: 400 }) });
    me.charge = 1;
    world.command(me, superAttack(0, 2));
    run(world, 1.5, () => world.command(foe, press({ move: 180 })));
    expect(foe.x).toBeCloseTo(4 + BODY_RADIUS, 1);
    world.command(foe, attack(180));
    run(world, 0.7);
    expect(me.hp).toBe(me.maxHp);
    expect(world.structures).toHaveLength(3);
  });

  test('breaks when something comes that breaks walls', () => {
    const { world, me, foe } = duel(OPEN, { super: wall }, { attack: shot({ breaksWalls: true, damage: 100 }) });
    me.charge = 1;
    world.command(me, superAttack(0, 2));
    world.command(foe, attack(180));
    run(world, 0.7);
    expect(world.structures).toHaveLength(2);
    expect(me.hp).toBe(me.maxHp - 100);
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

test('somebody invisible is only seen up close, or for a moment after an attack', () => {
  const hides = { kind: 'buff', name: '', description: '', hides: { seconds: 4 }, color: '#ffffff', charge: 1000 } as SuperAbility;
  const { world, me, foe } = duel(OPEN, { super: hides, attack: shot() });
  world.command(me, attack(90));
  me.charge = 1;
  run(world, 0.6);
  expect(world.isVisible(1, me)).toBe(true);
  world.command(me, superAttack(0));
  expect(world.isVisible(1, me)).toBe(false);
  expect(world.isVisible(0, me)).toBe(true);
  world.command(me, attack(90));
  run(world, 0.5);
  world.command(me, attack(90));
  expect(world.isVisible(1, me)).toBe(true);
  run(world, 1.2);
  expect(world.isVisible(1, me)).toBe(false);
  [foe.x, foe.y] = [me.x + 1.5, me.y];
  expect(world.isVisible(1, me)).toBe(true);
  foe.x = me.x + 5;
  expect(world.isVisible(1, me)).toBe(false);
  run(world, 2.5);
  expect(world.isVisible(1, me)).toBe(true);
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

describe('a cloud', () => {
  const smoke: BrawlerDef['attack'] = {
    kind: 'shoot', name: '', description: '', damage: 300, bullets: 3, spread: 20, range: 5, speed: 8, size: 0.4, pierce: true,
    cloud: { size: 1.1, stays: 0.8, every: 0.4 }, look: { shape: 'cloud', color: '#ffffff' },
  };

  test('hurts again and again, but three of them at once are not worse than one', () => {
    const { world, me, foe } = duel(OPEN, { attack: smoke }, { hp: 9000 });
    foe.x = me.x + 4.6;
    foe.y = me.y;
    world.command(me, attack(0));
    const lost: number[] = [];
    run(world, 2.9, () => {
      if (foe.maxHp - foe.hp !== (lost.at(-1) ?? 0)) lost.push(foe.maxHp - foe.hp);
    });
    expect(lost.length).toBeGreaterThanOrEqual(3);
    expect(lost.length).toBeLessThanOrEqual(5);
    expect(lost).toEqual(lost.map((_, i) => 300 * (i + 1)));
  });

  test('is gone after a while', () => {
    const { world, me, foe } = duel(OPEN, { attack: smoke }, { hp: 9000 });
    foe.y = me.y - 3;
    world.command(me, attack(0));
    run(world, 2.9);
    foe.x = me.x + 5;
    foe.y = me.y;
    run(world, 1);
    expect(foe.hp).toBe(foe.maxHp);
  });

  test('stops at a wall, and only its edge reaches through', () => {
    const { world, me, foe } = duel(['..........', '..1.X2....', '..........'], { attack: { ...smoke, bullets: 1, size: 1.3, cloud: { size: 1.4, stays: 0.8, every: 0.4 } } }, { hp: 9000 });
    foe.x += 1.5;
    world.command(me, attack(0));
    run(world, 3);
    expect(foe.hp).toBe(foe.maxHp);
    foe.x -= 1.6;
    world.command(me, attack(0));
    run(world, 3);
    expect(foe.hp).toBeLessThan(foe.maxHp);
  });

  test('can leave poison behind', () => {
    const poison = { damage: 300, seconds: 1.5, poison: true };
    const { world, me, foe } = duel(OPEN, { attack: { ...smoke, effects: { burn: poison } } }, { hp: 9000 });
    foe.x = me.x + 1.5;
    foe.y = me.y;
    world.command(me, attack(0));
    run(world, 0.5);
    expect(foe.burn?.poison).toBe(true);
    expect(foe.burn?.smoke).toBeUndefined();
    const inside = foe.maxHp - foe.hp;
    foe.y = me.y + 3;
    run(world, 2);
    expect(foe.burn).toBeNull();
    expect(foe.maxHp - foe.hp).toBe(inside + 300);
  });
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

test('a dance hits everybody close by on every beat, and nobody far away', () => {
  const special = {
    kind: 'buff', name: 'Dance', description: '', charge: 1000, color: '#ffffff',
    speed: { percent: 20, seconds: 2 }, dance: { seconds: 2, every: 0.5, damage: 100, radius: 2.5 },
  } as SuperAbility;
  const { world, me, foe } = duel(OPEN, { super: special });
  me.charge = 1;
  me.x = 5;
  foe.x = 3;
  world.command(me, superAttack(0));
  run(world, 1);
  // Behind the back is close by, too.
  expect(foe.maxHp - foe.hp).toBe(200);
  foe.x = me.x + 4;
  run(world, 0.6);
  expect(foe.maxHp - foe.hp).toBe(200);
  foe.x = me.x + 1;
  me.stunUntil = world.tick + 15;
  run(world, 0.45);
  expect(foe.maxHp - foe.hp).toBe(200);
  run(world, 1);
  expect(me.dance).toBeNull();
});

test('a snowboard makes faster and throws twice as much, but runs over nobody', () => {
  const super_ = {
    kind: 'buff', name: '', description: '', color: '#ffffff', charge: 1000,
    speed: { percent: 50, seconds: 2 }, ride: { as: 'snowboard' }, double: { seconds: 2 },
  } as const;
  const { world, me, foe } = duel(['..........', '..1.2.....', '..........'], { super: super_ });
  const shots = () => {
    let count = 0;
    world.command(me, attack(180));
    run(world, 0.3, () => { count += world.events.filter((e) => e.t === 'shot').length; world.events.length = 0; });
    return count;
  };
  me.charge = 1;
  world.command(me, superAttack());
  world.step();
  expect(me.ride).not.toBeNull();
  world.command(me, press({ move: 0 }));
  run(world, 0.8, () => world.command(me, press({ move: 0 })));
  expect(foe.hp).toBe(foe.maxHp);
  expect(shots()).toBe(2);
  world.command(me, press({ move: -1 }));
  run(world, 2.5);
  expect(me.ride).toBeNull();
  expect(shots()).toBe(1);
});

test('a giant helper is easier to hit', () => {
  const special = (size?: number) => ({
    kind: 'summon', name: '', description: '', range: 3, hp: 1000, seconds: 4, color: '#ffffff', charge: 1000, size,
    weapon: { damage: 100, every: 0.5, range: 2, speed: 12, size: 0.2, look: { shape: 'ball', color: '#ffffff' } },
  }) as SuperAbility;
  const wide = [undefined, 1.5].map((size) => {
    const { world, me } = duel(OPEN, { super: special(size) });
    me.charge = 1;
    world.command(me, superAttack(0, 2));
    world.step();
    return world.structures[0].radius;
  });
  expect(wide[1]).toBeCloseTo(wide[0] * 1.5);
});

test('helpers dig themselves out of the ground side by side, and only then start to fight', () => {
  const super_ = {
    kind: 'summon', name: '', description: '', range: 3, hp: 1000, seconds: 4, color: '#ffffff', charge: 1000, walks: 2, count: 2, digs: true,
    weapon: { damage: 100, every: 0.5, range: 2, speed: 12, size: 0.2, look: { shape: 'ball', color: '#ffffff' } },
  } as const;
  const { world, me, foe } = duel(['..........', '..........', '.1.....2..', '..........', '..........'], { super: super_ });
  const helpers = () => world.structures.filter((s) => s.kind === 'helper');
  me.charge = 1;
  world.command(me, superAttack(0, 3));
  world.step();
  expect(helpers()).toHaveLength(2);
  const places = helpers().map((s) => ({ x: s.x, y: s.y }));
  expect(Math.abs(places[0].y - places[1].y)).toBeCloseTo(1.5);
  run(world, 0.7);
  expect(helpers().map((s) => ({ x: s.x, y: s.y }))).toEqual(places);
  expect(foe.hp).toBe(foe.maxHp);
  run(world, 1.3);
  expect(helpers().every((s, i) => s.x > places[i].x)).toBe(true);
  expect(foe.hp).toBeLessThan(foe.maxHp);
  run(world, 3);
  expect(helpers()).toHaveLength(0);
});

test('a scream reaches everybody around, also behind, and throws them back', () => {
  const super_ = { kind: 'punch', name: '', description: '', damage: 500, range: 4, angle: 360, yell: true, effects: { knockback: 4 }, color: '#ffffff', charge: 1000 } as const;
  const { world, me, foe } = duel(['............', '....2..1....', '............'], { super: super_ });
  me.charge = 1;
  const before = foe.x;
  world.command(me, superAttack(0));
  run(world, 1);
  expect(foe.maxHp - foe.hp).toBe(500);
  expect(before - foe.x).toBeGreaterThan(2);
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

test('kids never stop coming out of a house without a number, but only so many at once', () => {
  const special = {
    kind: 'summon', name: '', description: '', range: 3, hp: 500, color: '#ffffff', charge: 1000, walks: 2,
    weapon: { damage: 1, every: 1, range: 4, speed: 10, look: { shape: 'heart', color: '#ffffff' } },
    house: { hp: 1500, most: 4, every: 0.5, sign: 'Hi' },
  } as SuperAbility;
  const { world, me, foe } = duel(OPEN, { super: special });
  const kids = () => world.structures.filter((s) => s.kind === 'helper');
  const houses = () => world.structures.filter((s) => s.kind === 'house');
  me.charge = 1;
  world.command(me, superAttack(0, 2));
  run(world, 5);
  expect(kids()).toHaveLength(4);
  // One is knocked out, and the next one comes.
  for (let n = 0; n < 5; n++) {
    world.hurt(kids()[0], 99999, foe, false);
    run(world, 1);
    expect(kids()).toHaveLength(4);
  }
  // The next house takes the place of this one, and the kids stay.
  me.charge = 1;
  world.command(me, superAttack(180, 2));
  run(world, 0.2);
  expect(houses()).toHaveLength(1);
  expect(kids()).toHaveLength(4);
  world.hurt(houses()[0], 99999, foe, false);
  world.hurt(kids()[0], 99999, foe, false);
  run(world, 3);
  expect(kids()).toHaveLength(3);
  // A goal starts everything again.
  world.clearField();
  expect(world.structures).toHaveLength(0);
});

test('a place to heal helps your team until somebody breaks it, and there is only one', () => {
  const special = { kind: 'summon', name: '', description: '', range: 3, hp: 1000, color: '#ffffff', charge: 1000, heals: { radius: 2, amount: 200 } } as SuperAbility;
  const { world, me, foe } = duel(OPEN, { super: special });
  me.charge = 1;
  me.hp = foe.hp = 1000;
  // They stand in it as well, but it is not for them.
  [foe.x, foe.y] = [me.x + 1.5, me.y];
  for (const f of [me, foe]) f.lastHurt = 99999;
  world.command(me, superAttack(0, 1));
  run(world, 3.6);
  expect(me.hp).toBeGreaterThanOrEqual(1000 + 500);
  expect(me.hp).toBeLessThanOrEqual(1000 + 800);
  expect(foe.hp).toBe(1000);
  run(world, 60);
  expect(world.structures).toHaveLength(1);
  me.charge = 1;
  world.command(me, superAttack(0, 2));
  run(world, 1);
  expect(world.structures).toHaveLength(1);
  world.hurt(world.structures[0], 99999, foe, false);
  me.hp = 1000;
  run(world, 3);
  expect(world.structures).toHaveLength(0);
  expect(me.hp).toBe(1000);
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

test('a hack stuns whoever is close, and nobody else', () => {
  const special = { kind: 'buff', name: '', description: '', charge: 1000, color: '#ffffff', hack: { typing: 1, seconds: 3, stun: { radius: 3, seconds: 1 }, look: { shape: 'laptop', color: '#ffffff' } } } as SuperAbility;
  for (const [row, stunned] of [['.1..2.......', true], ['.1.....2....', false]] as const) {
    const { world, me, foe } = duel([row], { super: special });
    me.charge = 1;
    world.command(me, superAttack(0));
    run(world, 1.1);
    expect(foe.hackedUntil).toBeGreaterThan(world.tick);
    expect(foe.stunUntil > world.tick).toBe(stunned);
    run(world, 1.1);
    expect(foe.stunUntil).toBeLessThanOrEqual(world.tick);
  }
});

test('a hack takes a second, and then enemies have no super for a while', () => {
  const special = { kind: 'buff', name: '', description: '', charge: 1000, color: '#ffffff', hack: { typing: 1, seconds: 3, look: { shape: 'laptop', color: '#ffffff' } } } as SuperAbility;
  const { world, me, foe } = duel(OPEN, { super: special });
  me.charge = 1;
  foe.charge = 1;
  world.command(me, superAttack(0));
  run(world, 0.9);
  expect(foe.hackedUntil).toBeLessThanOrEqual(world.tick);
  run(world, 0.3);
  expect(foe.hackedUntil).toBeGreaterThan(world.tick);
  expect(me.hackedUntil).toBe(0);
  world.command(foe, superAttack(180));
  run(world, 0.5);
  expect(foe.charge).toBe(1);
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

test('flames in all directions hit everybody around, whatever the aim, and count as one fire', () => {
  const special = {
    kind: 'shoot', name: '', description: '', charge: 1000, damage: 200, bullets: 8, spread: 315, bursts: 6, burstDelay: 0.2, turns: 17, range: 4, speed: 10, size: 0.3, pierce: true,
    cloud: { size: 0.8, stays: 0.3, every: 0.4 }, look: { shape: 'flame', color: '#ff6a1f' },
  } as SuperAbility;
  for (const aim of [0, 90, 180, 200]) {
    const { world, me, foe } = duel(OPEN, { super: special }, { hp: 9000 });
    [foe.x, foe.y] = [me.x + 2, me.y];
    me.charge = 1;
    world.command(me, superAttack(aim, 4));
    run(world, 3);
    const hits = (foe.maxHp - foe.hp) / 200;
    expect(hits).toBeGreaterThanOrEqual(2);
    // Never more often than once every 0.4 seconds, although dozens of flames fly by.
    expect(hits).toBeLessThanOrEqual(7);
  }
});
