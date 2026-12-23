import { describe, expect, test } from 'vitest';
import { BRAWLERS } from '../shared/brawlers/index.ts';
import { USUAL_KIT } from '../shared/kit.ts';
import { POWER_HP, ticks } from '../shared/config.ts';
import { mapsFor } from '../shared/maps/index.ts';
import { findMode, MODES } from '../shared/modes/index.ts';
import type { ModeId } from '../shared/modes/types.ts';
import { Flag, type ServerMessage } from '../shared/protocol.ts';
import { Match, type Seat } from '../shared/room/match.ts';
import { Room } from '../shared/room/room.ts';

function start(modeId: ModeId, players: number, teams = 2, bots = false): Match {
  const mode = findMode(modeId);
  if (!mode) throw new Error('no such mode');
  const seats: Seat[] = Array.from({ length: players }, (_, i) => ({
    name: `P${i}`,
    brawler: BRAWLERS[i % BRAWLERS.length].id,
    team: i % teams,
    bot: bots,
  }));
  const match = new Match({ mode, map: mapsFor(modeId)[0], seats, level: 'normal', seed: 3 });
  if (!bots) while (match.world.tick < match.world.frozenUntil) match.step();
  return match;
}

const pass = (match: Match, seconds: number) => {
  for (let i = 0; i < ticks(seconds) && !match.over; i++) match.step();
};

describe('Star Grab', () => {
  test('is won by holding 10 stars for 15 seconds', () => {
    const match = start('starGrab', 6);
    const [me] = match.world.fighters;
    me.carry = 10;
    pass(match, 1);
    expect(match.world.rules.state().countdown).toEqual({ team: 0, seconds: 15 });
    pass(match, 13);
    expect(match.over).toBe(false);
    pass(match, 2);
    expect(match.world.rules.result).toEqual({ winner: 0 });
  });

  test('a knocked out carrier drops everything and the countdown stops', () => {
    const match = start('starGrab', 6);
    const [me, foe] = match.world.fighters;
    me.carry = 10;
    pass(match, 1);
    match.world.hurt(me, 99999, foe, false);
    match.step();
    expect(me.carry).toBe(0);
    expect(match.world.rules.state().countdown).toBeUndefined();
    expect(match.world.pickups.filter((p) => p.kind === 'star').length).toBeGreaterThanOrEqual(10);
  });
});

describe('Football', () => {
  test('carrying the ball into the goal scores, and two goals win', () => {
    const match = start('football', 6);
    const { world } = match;
    const [me] = world.fighters;
    const ball = world.rules.ball;
    if (!ball) throw new Error('no ball');
    const score = () => {
      me.x = ball.x;
      me.y = ball.y;
      match.step();
      expect(me.hasBall).toBe(true);
      const goal = world.map.goals[1][2];
      me.x = goal.x;
      me.y = goal.y;
      match.step();
    };
    score();
    expect(world.rules.state().score).toEqual([1, 0]);
    expect(match.over).toBe(false);
    pass(match, 4);
    expect(ball.y).toBeCloseTo(world.map.height / 2, 0);
    score();
    expect(world.rules.result).toEqual({ winner: 0 });
  });

  test('attacking with the ball kicks it instead of shooting', () => {
    const match = start('football', 2);
    const { world } = match;
    const [me] = world.fighters;
    const ball = world.rules.ball;
    if (!ball) throw new Error('no ball');
    me.x = ball.x;
    me.y = ball.y;
    match.step();
    world.command(me, { seq: 1, move: -1, fire: { slot: 0, angle: 0, distance: 3 } });
    expect(me.hasBall).toBe(false);
    expect(me.ammo).toBe(3);
    const from = ball.x;
    pass(match, 0.4);
    expect(ball.x - from).toBeGreaterThan(2);
  });
});

test('Team Fight counts knock-outs for the other team', () => {
  const match = start('knockout', 2);
  const [me, foe] = match.world.fighters;
  for (let i = 0; i < 5; i++) {
    expect(match.over).toBe(false);
    foe.immuneUntil = 0;
    match.world.hurt(foe, 99999, me, false);
    pass(match, 3.2);
  }
  expect(match.world.rules.result).toEqual({ winner: 0 });
});

describe('Safe Breakers', () => {
  test('is won by breaking the safe of the others', () => {
    const match = start('safe', 6);
    const { world } = match;
    const [blue, red] = [0, 1].map((team) => world.structures.find((s) => s.kind === 'safe' && s.team === team));
    if (!blue || !red) throw new Error('no safes');
    const [me, foe] = world.fighters;
    expect(world.rules.state()).toMatchObject({ score: [100, 100], percent: true });
    world.hurt(red, red.maxHp / 2, me, true);
    // A safe cannot run away, so it is worth less for the super.
    expect(me.charge).toBeCloseTo((red.maxHp / 2 / me.def.super.charge) * 0.4, 1);
    pass(match, 0.2);
    expect(world.rules.state().score).toEqual([100, 50]);
    expect(match.over).toBe(false);
    world.hurt(blue, 100, foe, false);
    world.hurt(red, 99999, me, false);
    match.step();
    expect(world.rules.result).toEqual({ winner: 0 });
  });

  test('goes to whoever has more left when the time is over', () => {
    const match = start('safe', 6);
    const { world } = match;
    const blue = world.structures.find((s) => s.kind === 'safe' && s.team === 0);
    if (blue) world.hurt(blue, 500, world.fighters[1], false);
    pass(match, 149);
    expect(match.over).toBe(false);
    pass(match, 2);
    expect(world.rules.result).toEqual({ winner: 1 });
  });

  test('every map has a safe for both teams, and nobody can walk through it', () => {
    for (const map of mapsFor('safe')) {
      expect(map.safes.every(Boolean)).toBe(true);
      const [blue, red] = map.safes;
      expect(blue && red && blue.y > red.y).toBe(true);
    }
    const { world } = start('safe', 6);
    for (const s of world.structures) expect(world.grid.fits(s.x, s.y, 0.3)).toBe(false);
  });
});

describe('King of the Hill', () => {
  test('counts for the team with more people in the circle', () => {
    const match = start('hill', 6);
    const { world } = match;
    const { center } = world.map;
    const [a, b, c] = world.fighters;
    pass(match, 1);
    expect(world.rules.state()).toMatchObject({ score: [0, 0], zone: { team: -1 } });
    [a.x, a.y] = [center.x, center.y];
    pass(match, 10);
    expect(world.rules.state()).toMatchObject({ zone: { team: 0 } });
    const held = world.rules.state().score[0];
    expect(held).toBeGreaterThanOrEqual(19);
    // One of each: nobody gets anything.
    [b.x, b.y] = [center.x + 1, center.y];
    pass(match, 5);
    expect(world.rules.state()).toMatchObject({ score: [held, 0], zone: { team: 2 } });
    [c.x, c.y] = [center.x - 1, center.y];
    pass(match, 45);
    expect(world.rules.result).toEqual({ winner: 0 });
  });

  test('with a tie, the next lead wins', () => {
    const match = start('hill', 6);
    const { world } = match;
    pass(match, 155);
    expect(match.over).toBe(false);
    const [, red] = world.fighters;
    [red.x, red.y] = [world.map.center.x, world.map.center.y];
    pass(match, 2);
    expect(world.rules.result).toEqual({ winner: 1 });
  });
});

test('Last One Standing gives everyone a place', () => {
  const match = start('showdown', 4);
  const [a, b, c, d] = match.world.fighters;
  match.world.hurt(c, 99999, a, false);
  match.world.hurt(b, 99999, a, false);
  match.step();
  expect(match.over).toBe(false);
  match.world.hurt(a, 99999, d, false);
  match.step();
  expect(match.world.rules.result).toEqual({ winner: d.team, places: { 0: 2, 1: 3, 2: 4, 3: 1 } });
});

test('Duos: you come back while your partner is in, and the team shares one place', () => {
  const match = start('duos', 6, 3);
  const { world } = match;
  const [a, b, c, a2, b2, c2] = world.fighters;
  expect(Math.hypot(a.x - a2.x, a.y - a2.y), 'partners start next to each other').toBeLessThan(3);
  expect(Math.hypot(a.x - b.x, a.y - b.y), 'teams start far apart').toBeGreaterThan(20);
  a.power = 2;
  a.maxHp += 2 * POWER_HP;
  const { hp } = a.def;
  world.hurt(a, 99999, b, false);
  expect(match.isOut(a.id)).toBe(false);
  expect(world.rules.state().score).toEqual([3, 3]);
  pass(match, 15.2);
  expect(a.alive).toBe(true);
  expect(a.power).toBe(0);
  expect(a.maxHp).toBe(hp);
  a.immuneUntil = 0;
  world.hurt(a, 99999, b, false);
  world.hurt(a2, 99999, b, false);
  expect(match.isOut(a.id)).toBe(true);
  match.step();
  expect(world.rules.state().score).toEqual([2, 3]);
  world.hurt(b, 99999, c, false);
  world.hurt(b2, 99999, c, false);
  match.step();
  expect(world.rules.result).toEqual({ winner: c.team, places: { [a.id]: 3, [a2.id]: 3, [b.id]: 2, [b2.id]: 2, [c.id]: 1, [c2.id]: 1 } });
});

test('a power cube makes the whole team stronger, also whoever is waiting to come back', () => {
  const match = start('trios', 12, 4);
  const { world } = match;
  const [a, b] = world.fighters;
  const [, a2, a3] = world.fighters.filter((f) => f.team === a.team);
  world.hurt(a3, 99999, b, false);
  const [hp, drops] = [a2.maxHp, world.pickups.length];
  world.pickups = [];
  world.dropPickup('power', a.x, a.y, 0);
  pass(match, 0.6);
  expect(drops, 'one is left behind by whoever is out').toBe(1);
  expect(world.pickups).toHaveLength(0);
  expect([a, a2, a3, b].map((f) => f.power)).toEqual([1, 1, 1, 0]);
  expect(a2.maxHp).toBe(hp + POWER_HP);
  expect(a2.hp).toBe(a2.maxHp);
  pass(match, 15);
  expect(a3.alive).toBe(true);
  expect(a3.power).toBe(1);
  expect(a3.hp).toBe(a3.def.hp + POWER_HP);
});

test('alone, a power cube is only for the one who takes it', () => {
  const match = start('showdown', 4);
  const { world } = match;
  const [a] = world.fighters;
  world.dropPickup('power', a.x, a.y, 0);
  pass(match, 0.6);
  expect(world.fighters.map((f) => f.power)).toEqual([1, 0, 0, 0]);
});

test('small teams fill up one after the other, and nobody is left without a place', () => {
  const inbox: ServerMessage[] = [];
  const room = new Room({ code: '1', kind: 'friends', setup: { against: 'friends', mode: 'trios' }, random: () => 0.4 });
  for (let i = 0; i < 5; i++) room.join({ id: `p${i}`, name: `P${i}`, brawler: 'rotem', kit: USUAL_KIT, send: (m) => i === 0 && inbox.push(m) });
  const teams = () => {
    const last = inbox.findLast((m) => m.t === 'room');
    return last?.t === 'room' ? last.room.members.map((m) => m.team) : [];
  };
  expect(teams()).toEqual([0, 0, 0, 1, 1]);
  room.handle('p4', { t: 'me', team: 3 });
  expect(teams()).toEqual([0, 0, 0, 1, 3]);
  room.handle('p0', { t: 'setup', setup: { mode: 'duos' } });
  expect(teams()).toEqual([0, 0, 1, 1, 3]);
  room.handle('p0', { t: 'setup', setup: { mode: 'starGrab' } });
  expect(teams().filter((team) => team > 1)).toEqual([]);
  room.handle('p0', { t: 'setup', setup: { mode: 'trios' } });
  for (let i = 0; i < 5; i++) room.handle(`p${i}`, { t: 'play', on: true });
  const match = inbox.findLast((m) => m.t === 'match');
  const players = match?.t === 'match' ? match.match.players : [];
  expect(players).toHaveLength(12);
  for (const team of [0, 1, 2, 3]) expect(players.filter((p) => p.team === team)).toHaveLength(3);
});

describe('snapshots', () => {
  test('leave out enemies who hide in a bush', () => {
    const match = start('starGrab', 2);
    const { world } = match;
    const [, foe] = world.fighters;
    const bush = world.map.tiles.findIndex((tile) => tile === 4);
    foe.x = (bush % world.map.width) + 0.5;
    foe.y = Math.floor(bush / world.map.width) + 0.5;
    foe.revealedUntil = 0;
    expect(match.snapshotFor(0).f.map((f) => f[0])).toEqual([0]);
    const own = match.snapshotFor(1).f.find((f) => f[0] === 1);
    expect((own?.[6] ?? 0) & Flag.Hidden).toBeTruthy();
  });

  test('repeat lists only when they change', () => {
    const match = start('starGrab', 2);
    match.world.dropPickup('star', 5, 5, 0);
    expect(match.snapshotFor(0).p).toHaveLength(1);
    match.step();
    expect(match.snapshotFor(0).p).toBeUndefined();
    // Someone who reconnects gets everything again.
    match.setAway(0, true);
    match.setAway(0, false);
    expect(match.snapshotFor(0).p).toHaveLength(1);
  });

  test('sending many commands does not make anyone faster', () => {
    const match = start('starGrab', 2);
    const [me] = match.world.fighters;
    pass(match, 1);
    const from = me.y;
    let seq = 0;
    for (let i = 0; i < 60; i++) {
      match.receive(0, [[++seq, 270], [++seq, 270], [++seq, 270]]);
      match.step();
    }
    // Two seconds of walking, plus the few steps that may be saved up.
    expect(from - me.y).toBeLessThan(2.65 * 2 + 1);
  });
});

test.each(MODES.flatMap((mode) => mapsFor(mode.id).map((map) => [mode.name, map.name, mode, map] as const)))(
  'computer players can finish %s on %s',
  (_mode, _map, mode, map) => {
    const count = mode.teams ? 6 : mode.group ? mode.group.size * mode.group.teams : 8;
    const seats: Seat[] = Array.from({ length: count }, (_, i) => ({
      name: `Bot ${i}`,
      brawler: BRAWLERS[(i * 3) % BRAWLERS.length].id,
      team: i % (mode.group?.teams ?? 2),
      bot: true,
    }));
    const match = new Match({ mode, map, seats, level: 'normal', seed: 42 });
    pass(match, 400);
    expect(match.over).toBe(true);
    for (const f of match.world.fighters) {
      expect(Number.isFinite(f.x + f.y + f.hp + f.ammo + f.charge)).toBe(true);
    }
  },
);

test('the countdown waits until everybody sees the arena', () => {
  const inbox: ServerMessage[] = [];
  const room = new Room({ code: '1', kind: 'friends', setup: { against: 'friends', mode: 'showdown' }, random: () => 0.4 });
  for (const id of ['fast', 'slow']) room.join({ id, name: id, brawler: 'rotem', kit: USUAL_KIT, send: (m) => id === 'fast' && inbox.push(m) });
  for (const id of ['fast', 'slow']) room.handle(id, { t: 'play', on: true });
  const steps = () => inbox.filter((m) => m.t === 's').length;
  room.handle('fast', { t: 'ready' });
  for (let i = 0; i < ticks(5); i++) room.step();
  expect(steps()).toBe(0);
  room.handle('slow', { t: 'ready' });
  for (let i = 0; i < ticks(1); i++) room.step();
  expect(steps()).toBe(ticks(1));
});

test('somebody without signal at the start still has a place in the match', () => {
  const inbox: ServerMessage[] = [];
  const room = new Room({ code: '1', kind: 'friends', setup: { against: 'friends', mode: 'knockout', bots: 'off' }, random: () => 0.4 });
  room.join({ id: 'host', name: 'Host', brawler: 'rotem', kit: USUAL_KIT, send: () => {} });
  room.join({ id: 'tunnel', name: 'Tunnel', brawler: 'nir', kit: USUAL_KIT, send: () => {} });
  room.setOffline('tunnel');
  room.handle('host', { t: 'play', on: true });
  room.setOnline('tunnel', (m) => inbox.push(m));
  const match = inbox.find((m) => m.t === 'match');
  expect(match?.t === 'match' && match.match.players[match.match.you].name).toBe('Tunnel');
});

test('nobody waits forever for a phone that does not answer', () => {
  const inbox: ServerMessage[] = [];
  const room = new Room({ code: '1', kind: 'friends', setup: { against: 'friends', mode: 'showdown' }, random: () => 0.4 });
  room.join({ id: 'me', name: 'Me', brawler: 'rotem', kit: USUAL_KIT, send: (m) => inbox.push(m) });
  room.handle('me', { t: 'play', on: true });
  for (let i = 0; i < ticks(13); i++) room.step();
  expect(inbox.some((m) => m.t === 's')).toBe(true);
});

test('a match with only bots left is decided quickly', () => {
  const inbox: ServerMessage[] = [];
  const room = new Room({ code: '1', kind: 'solo', setup: { mode: 'showdown' }, random: () => 0.4 });
  room.join({ id: 'me', name: 'Me', brawler: 'rotem', kit: USUAL_KIT, send: (m) => inbox.push(m) });
  room.handle('me', { t: 'play', on: true });
  room.handle('me', { t: 'ready' });
  // Standing still in the open ends badly sooner or later.
  let steps = 0;
  const out = () => inbox.some((m) => m.t === 's' && m.e?.some((e) => e.t === 'ko' && e.id === 0));
  while (!out() && steps++ < ticks(300)) room.step();
  expect(out()).toBe(true);
  let more = 0;
  while (!inbox.some((m) => m.t === 'end') && more++ < ticks(60)) room.step();
  expect(more).toBeLessThan(ticks(12));
  const end = inbox.findLast((m) => m.t === 'end');
  expect(end?.t === 'end' && end.results.rows[0].place).toBeGreaterThan(1);
});
