// Star powers and blue add-ons: each kind does what its text promises.

import { describe, expect, test } from 'vitest';
import { template } from '../shared/brawlers/_template.ts';
import { BRAWLERS, findBrawler } from '../shared/brawlers/index.ts';
import type { ShootAbility } from '../shared/brawlers/types.ts';
import { randomKit, readKit, USUAL_KIT, withStar } from '../shared/kit.ts';
import { createFighter, walkingSpeed } from '../shared/sim/fighter.ts';
import { World } from '../shared/sim/world.ts';
import { attack, drawMap, press, run, sandbox, starred, superAttack } from './helpers.ts';

const CLOSE = ['.......', '.1..2..', '.......'];
const FAR = ['................', '.1............2.', '................'];
const BUSHES = ['*******', '*1*****', '*******', '......2'];
/** Goes straight into whoever stands to the right. */
const shot = (more: Partial<ShootAbility> = {}): ShootAbility => ({ kind: 'shoot', name: 'Shot', description: '', damage: 1000, range: 8, speed: 20, look: { shape: 'ball', color: '#ffffff' }, ...more });

describe('perks', () => {
  test('a blue shield takes the damage first and grows back', () => {
    const { world, me, foe } = starred(CLOSE, {}, { shield: { hp: 700, wait: 2 } }, { attack: shot({ damage: 500 }) });
    expect(foe.shield).toBe(700);
    world.command(me, attack());
    run(world, 0.5);
    expect([foe.shield, foe.hp]).toEqual([200, foe.maxHp]);
    world.command(me, attack());
    run(world, 0.5, () => expect(foe.shield).toBeGreaterThanOrEqual(0));
    expect([foe.shield, foe.hp]).toEqual([0, foe.maxHp - 300]);
    run(world, 1);
    expect(foe.shield).toBe(0);
    run(world, 2);
    expect(foe.shield).toBe(700);
  });

  test('a shield counts for the super of the attacker', () => {
    const { world, me } = starred(CLOSE, {}, { shield: { hp: 700, wait: 2 } }, { attack: shot({ damage: 600 }) });
    world.command(me, attack());
    run(world, 0.5);
    expect(me.charge).toBeCloseTo((600 * 1.15) / template.super.charge, 3);
  });

  test('armor, and less damage at low health', () => {
    const { world, me, foe } = starred(CLOSE, { low: { below: 50, damage: 20 } }, { armor: 10, low: { below: 90, armor: 50 } }, { attack: shot() });
    run(world, 0.1);
    world.command(me, attack());
    run(world, 0.5);
    expect(foe.maxHp - foe.hp).toBe(900);
    foe.hp = foe.maxHp * 0.8;
    me.hp = 1000;
    run(world, 0.1);
    const before = foe.hp;
    world.command(me, attack());
    run(world, 0.3);
    expect(before - foe.hp).toBeCloseTo(1000 * 1.2 * 0.9 * 0.5, -1);
  });

  test('every few seconds one hit misses, together with everything it does', () => {
    const { world, me, foe } = starred(CLOSE, {}, { dodge: 3 }, { attack: shot({ effects: { slow: { percent: 40, seconds: 2 } } }) });
    world.command(me, attack());
    run(world, 0.5);
    expect([foe.hp, foe.slow]).toEqual([foe.maxHp, null]);
    world.command(me, attack());
    run(world, 0.5);
    expect(foe.hp).toBe(foe.maxHp - 1000);
  });

  test('nothing slows, stuns or pushes somebody who is really tough', () => {
    const effects = { slow: { percent: 40, seconds: 2 }, stun: 1, knockback: 2 };
    const { world, me, foe } = starred(CLOSE, {}, { tough: 100 }, { attack: shot({ effects }) });
    run(world, 0.1);
    world.command(me, attack());
    run(world, 0.5);
    expect(foe.hp).toBe(foe.maxHp - 1000);
    expect([foe.slow, foe.stunUntil, foe.motion]).toEqual([null, 0, null]);
  });

  test('a snack works once per life', () => {
    const { world, me, foe } = starred(CLOSE, {}, { snack: { below: 50, heal: 30, emoji: '🥪' } }, { attack: shot() });
    foe.hp = 3000;
    foe.lastHurt = world.tick;
    world.command(me, attack());
    run(world, 0.5);
    expect(foe.hp).toBe(2000 + foe.maxHp * 0.3);
    foe.hp = 3000;
    foe.lastHurt = world.tick;
    world.command(me, attack());
    run(world, 0.5);
    expect(foe.hp).toBe(2000);
    world.spawn(foe, false);
    expect(foe.snacked).toBe(false);
  });

  test('bad air hurts enemies close by, but not behind a wall', () => {
    const aura = { radius: 4, damage: 200, color: '#8bc34a' };
    const open = starred(CLOSE, { aura });
    run(open.world, 2);
    expect(open.foe.maxHp - open.foe.hp).toBe(400);
    const wall = starred(['...#...', '.1.#.2.', '...#...'], { aura: { ...aura, radius: 6 } });
    run(wall.world, 2);
    expect(wall.foe.hp).toBe(wall.foe.maxHp);
  });

  test('admirers fill the super', () => {
    const { world, me } = starred(CLOSE, { aura: { radius: 5, charge: 10, color: '#8b5cf6' } });
    run(world, 5);
    expect(me.charge).toBeCloseTo(0.5, 1);
  });

  test('bushes heal and make fast', () => {
    const { world, me } = starred(BUSHES, { bush: { heal: 10, speed: 50 } });
    me.x = 3.5;
    const usual = walkingSpeed(me, world.tick);
    me.hp = 2000;
    me.lastHurt = world.tick;
    run(world, 2);
    expect(me.hp).toBeGreaterThanOrEqual(2000 + me.maxHp * 0.15);
    // The add-on that comes along gives another 20%.
    expect(walkingSpeed(me, world.tick)).toBeCloseTo(usual * 1.7, 2);
  });

  test('calm people heal in the middle of a fight', () => {
    const { world, me } = starred(FAR, { calm: 2 });
    me.hp = 2000;
    run(world, 2, () => (me.lastHurt = world.tick));
    expect(me.hp).toBeCloseTo(2000 + me.maxHp * 0.04, -1);
  });

  test('a knockout, an attack and a super give what they promise', () => {
    const { world, me, foe } = starred(
      CLOSE,
      { afterKnockout: { heal: 20, charge: 50, speed: { percent: 30, seconds: 3 } }, afterAttack: { armor: { percent: 40, seconds: 1 } }, afterSuper: { ammo: 2, damage: { percent: 30, seconds: 5 } } },
      {},
      { attack: shot() },
    );
    me.hp = 2000;
    foe.hp = 500;
    me.lastHurt = foe.lastHurt = world.tick;
    world.command(me, attack());
    expect(me.guard?.share).toBeCloseTo(0.4);
    run(world, 0.5);
    expect(foe.alive).toBe(false);
    expect(me.hp).toBe(2000 + me.maxHp * 0.2);
    expect(me.charge).toBeGreaterThanOrEqual(0.5);
    expect(me.haste?.share).toBeCloseTo(0.3);
    me.charge = 1;
    me.ammo = 0;
    world.command(me, superAttack());
    expect(me.ammo).toBe(2);
    expect(me.pump?.damage).toBeCloseTo(0.3);
  });

  test('guards protect only while they stand', () => {
    const { world, me } = starred(FAR, { guards: { armor: 20 } }, {}, { super: { ...(findBrawler('nir') ?? template).super, digs: false } as never });
    run(world, 0.1);
    expect(me.edge.armor).toBe(0);
    me.charge = 1;
    world.command(me, superAttack(0, 2));
    run(world, 0.2);
    expect(me.edge.armor).toBeCloseTo(0.2);
    world.structures = [];
    run(world, 0.1);
    expect(me.edge.armor).toBe(0);
  });

  test('sharp eyes keep somebody visible in a bush', () => {
    const { world, me, foe } = starred(['.......***', '.1......2*', '.......***'], { sight: 3 }, {}, { attack: shot({ range: 9 }) });
    foe.x = 9.5;
    foe.lastHurt = world.tick;
    expect(world.isVisible(0, foe)).toBe(false);
    world.command(me, attack());
    run(world, 0.6);
    expect(foe.hp).toBeLessThan(foe.maxHp);
    run(world, 2.5);
    expect(world.isVisible(0, foe)).toBe(true);
    run(world, 2);
    expect(world.isVisible(0, foe)).toBe(false);
  });
});

describe('choices', () => {
  test('a star power changes only its own numbers', () => {
    const halias = findBrawler('halias') ?? template;
    const { attack: more } = withStar(halias, 0);
    expect(more).toMatchObject({ kind: 'shoot', bullets: 3, range: (halias.attack as ShootAbility).range });
    expect(halias.attack).toMatchObject({ bullets: 2 });
    expect(withStar(halias, 1)).toBe(halias);
  });

  test('nonsense turns into a real choice', () => {
    for (const raw of [undefined, null, 7, 'x', {}, { star: 9, gears: 'shield' }, { gears: ['nope', 'nope'] }]) expect(readKit(raw)).toEqual(USUAL_KIT);
    expect(readKit({ star: 1, gears: ['eyes', 'boots', 'reload'] })).toEqual({ star: 1, gadget: 0, gears: ['eyes', 'boots'], skin: 0 });
    expect(readKit({ skin: 2 }).skin).toBe(2);
    for (const skin of [-1, 1.5, 99, '1', null]) expect(readKit({ skin }).skin).toBe(0);
    expect(new Set(readKit({ gears: ['healing', 'healing'] }).gears).size).toBe(2);
    let n = 0;
    for (let i = 0; i < 200; i++) expect(new Set(randomKit(() => ((n += 0.618) % 1)).gears).size).toBe(2);
  });

  test.each(BRAWLERS.map((b) => [b.name, b] as const))('%s can fight with both star powers', (_, def) => {
    for (const star of [0, 1] as const) {
      const me = createFighter(0, 'Me', def, 0, false, { star, gadget: 0, gears: ['shield', 'boots'], skin: 0 });
      const foe = createFighter(1, 'Foe', def, 1, false, { star, gadget: 1, gears: ['healing', 'damage'], skin: 0 });
      const world = new World(drawMap(CLOSE), sandbox({ respawn: 1 }), [me, foe], 1);
      for (let i = 0; i < 300; i++) {
        for (const f of [me, foe]) {
          if (i % 90 === 0) f.charge = 1;
          world.command(f, press({ move: (i * 7 + f.id * 180) % 360, fire: i % 20 === 0 ? { slot: i % 90 === 0 ? 1 : 0, angle: f.id * 180, distance: 2 } : undefined }));
        }
        world.step();
        for (const f of [me, foe]) {
          expect(Number.isFinite(f.hp + f.shield + f.charge + f.ammo + f.x + f.y), 'a number went missing').toBe(true);
          expect(f.hp).toBeLessThanOrEqual(f.maxHp);
          expect(f.shield).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
});
