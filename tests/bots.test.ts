import { describe, expect, test } from 'vitest';
import type { Ability, BrawlerDef } from '../shared/brawlers/types.ts';
import { ticks } from '../shared/config.ts';
import { distance } from '../shared/math.ts';
import { football } from '../shared/modes/football.ts';
import { Bot, type BotLevel } from '../shared/sim/bots.ts';
import { createFighter, type Fighter } from '../shared/sim/fighter.ts';
import { World } from '../shared/sim/world.ts';
import { attack, brawler, drawMap, sandbox } from './helpers.ts';

const OPEN = Array.from({ length: 13 }, (_, row) => (row === 6 ? '...1.............2...' : '.'.repeat(21)));

/** A match where the fighters are `[x, y, team, changes]`, and those in `bots` play by themselves. */
function scene(cast: [number, number, number, Partial<BrawlerDef>?][], bots: number[], level: BotLevel = 'hard', rows = OPEN, seed = 1) {
  const fighters = cast.map(([, , team, def], id) => createFighter(id, `P${id}`, brawler({ attack: { ...SHOT }, ...def }), team, bots.includes(id)));
  const world = new World(drawMap(rows), sandbox(), fighters, seed);
  cast.forEach(([x, y], id) => Object.assign(fighters[id], { x, y }));
  const minds = bots.map((id) => new Bot(world, fighters[id], level));
  const play = (seconds: number, each?: () => void) => {
    for (let i = 0; i < ticks(seconds); i++) {
      each?.();
      for (const mind of minds) world.command(mind.fighter, mind.think());
      world.step();
    }
  };
  return { world, fighters, play };
}

const SHOT: Ability = { kind: 'shoot', name: '', description: '', damage: 1000, range: 7, speed: 9, size: 0.3, look: { shape: 'ball', color: '#fff' } };

const hitsIn = (level: BotLevel): number => {
  let hits = 0;
  for (let seed = 1; seed <= 12; seed++) {
    // Somebody who stands still and shoots at a bot that has nothing to shoot with.
    const { world, fighters, play } = scene([[3, 6.5, 0], [9.5, 6.5, 1, { hp: 90000 }]], [1], level, OPEN, seed);
    const [me, bot] = fighters;
    play(6, () => {
      bot.ammo = 0;
      me.hp = me.maxHp;
      if (world.tick % 30 === 0) {
        me.ammo = 3;
        world.command(me, attack((Math.atan2(bot.y - me.y, bot.x - me.x) * 180) / Math.PI, 7));
      }
      hits += world.events.filter((e) => e.t === 'hit' && e.id === bot.id).length;
      world.events = [];
    });
  }
  return hits;
};

describe('Computer players', () => {
  test('hard ones step out of the way of shots more often than easy ones', () => {
    expect(hitsIn('hard')).toBeLessThan(hitsIn('easy') * 0.75);
  });

  test('get away when they are almost out, and come back healthy', () => {
    const { fighters, play } = scene([[3, 6.5, 0], [8, 6.5, 1]], [1]);
    const [, bot] = fighters;
    bot.hp = bot.maxHp * 0.2;
    const near = distance(3, 6.5, bot.x, bot.y);
    play(2.5);
    expect(distance(3, 6.5, bot.x, bot.y)).toBeGreaterThan(near + 2);
    play(9);
    expect(bot.hp).toBeGreaterThan(bot.maxHp * 0.7);
  });

  test('help a teammate: they shoot at whoever the others shoot at', () => {
    // Two enemies who are equally far away. My teammate is busy with the lower one.
    const { world, fighters, play } = scene([[4, 6.5, 0], [4, 9, 0], [8.5, 4, 1], [8.5, 9, 1]], [0]);
    const [bot, mate, upper, lower] = fighters;
    const aims = (unit: Fighter) => {
      mate.foe = { unit, at: world.tick };
      play(1);
      return bot.foe?.unit;
    };
    expect(aims(lower)).toBe(lower);
    expect([upper, lower]).toContain(bot.foe?.unit);
  });

  test('do not walk into three enemies alone while the team is far away', () => {
    const cast: Parameters<typeof scene>[0] = [[9, 6.5, 0], [2, 11, 0], [16.5, 5, 1], [16.5, 6.5, 1], [16.5, 8, 1]];
    const { fighters, play } = scene(cast, [0]);
    play(3);
    expect(Math.min(...fighters.slice(2).map((f) => distance(f.x, f.y, fighters[0].x, fighters[0].y)))).toBeGreaterThan(7);
  });

  test('pass the ball to a teammate who stands free when an enemy is close', () => {
    const rows = ['XXXXGGGXXXX', ...Array.from({ length: 23 }, (_, row) => (row === 11 ? '.....B.....' : row === 1 ? '....2.2....' : row === 21 ? '....1.1....' : '...........')), 'XXXXGGGXXXX'];
    const map = drawMap(rows);
    // The goal at the bottom belongs to the blue team.
    map.goals = [map.goals[1].filter((g) => g.y > 12), map.goals[1].filter((g) => g.y < 12)];
    const fighters = [[5.5, 16, 0], [2, 10.5, 0], [5.5, 13, 1]].map(([, , team], id) => createFighter(id, `P${id}`, brawler(), team, id === 0));
    const world = new World(map, football, fighters, 3);
    Object.assign(fighters[0], { x: 5.5, y: 16 });
    Object.assign(fighters[1], { x: 2, y: 10.5 });
    Object.assign(fighters[2], { x: 5.8, y: 13.2 });
    const { ball } = world.rules;
    if (!ball) throw new Error('no ball');
    Object.assign(ball, { x: 5.5, y: 16 });
    const bot = new Bot(world, fighters[0], 'hard');
    let caught = false;
    for (let i = 0; i < ticks(4) && !caught; i++) {
      world.command(fighters[0], bot.think());
      world.step();
      caught = fighters[1].hasBall;
    }
    expect(caught).toBe(true);
  });
});
