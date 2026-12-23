// A room of friends: it stays open while matches come and go.

import { describe, expect, test } from 'vitest';
import { ticks } from '../shared/config.ts';
import { USUAL_KIT } from '../shared/kit.ts';
import type { RoomView, ServerMessage, Setup } from '../shared/protocol.ts';
import { type Matchmaker, Room } from '../shared/room/room.ts';

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;

/** A little world with a room of friends and the public rooms they can go to. */
class Town {
  readonly arenas: Room[] = [];
  readonly inbox = new Map<string, ServerMessage[]>();
  readonly room: Room;

  constructor(setup: Partial<Setup>, server = true) {
    const find: Matchmaker = (mode, people) => {
      const open = this.arenas.find((r) => r.mode === mode && r.placesFor(people));
      if (open) return open;
      this.arenas.push(new Room({ code: `a${this.arenas.length}`, kind: 'public', setup: { mode }, random: () => 0.4 }));
      return this.arenas.at(-1)!;
    };
    this.room = new Room({ code: '1234', kind: 'friends', setup, random: () => 0.4, ...(server && { find }) });
  }

  enter(name: string, room = this.room): void {
    const list: ServerMessage[] = [];
    this.inbox.set(name, list);
    room.join({ id: name, name, brawler: 'rotem', kit: USUAL_KIT, send: (m) => this.hear(name, m) });
  }

  hear(name: string, message: ServerMessage): void {
    this.inbox.get(name)?.push(structuredClone(message));
    if (message.t === 'match') this.room.handle(name, { t: 'ready' });
  }

  play(...names: string[]): void {
    for (const name of names) this.room.handle(name, { t: 'play', on: true });
  }

  pass(seconds: number, until: () => boolean = () => false): void {
    for (let i = 0; i < ticks(seconds) && !until(); i++) {
      this.room.step();
      for (const arena of this.arenas) arena.step();
    }
  }

  last<T extends ServerMessage['t']>(name: string, t: T): Of<T> | undefined {
    return this.inbox.get(name)?.findLast((m): m is Of<T> => m.t === t);
  }

  view(name: string): RoomView {
    return this.last(name, 'room')!.room;
  }

  matches(name: string): number {
    return this.inbox.get(name)?.filter((m) => m.t === 'match').length ?? 0;
  }
}

describe('against other people', () => {
  test('friends go into the same team, and find others to play against', () => {
    const town = new Town({ mode: 'starGrab' });
    for (const name of ['dana', 'omer', 'noa']) town.enter(name);
    town.play('dana', 'omer');
    expect(town.view('noa').members.map((m) => m.ready)).toEqual([true, true, false]);
    expect(town.arenas).toHaveLength(0);
    town.play('noa');
    expect(town.view('omer').found).toEqual([3, 6]);
    expect(town.view('omer').startsIn).toBeGreaterThan(0);

    // Somebody who plays alone comes into the other team.
    town.inbox.set('stranger', []);
    town.arenas[0].join({ id: 'stranger', name: 'stranger', brawler: 'nir', kit: USUAL_KIT, send: (m) => town.inbox.get('stranger')?.push(m) });
    expect(town.view('omer').found).toEqual([4, 6]);
    town.pass(8);
    const { players } = town.last('dana', 'match')!.match;
    expect(players).toHaveLength(6);
    const teamOf = (name: string) => players.find((p) => p.name === name)?.team;
    expect(teamOf('dana')).toBe(teamOf('omer'));
    expect(teamOf('dana')).toBe(teamOf('noa'));
    expect(teamOf('stranger')).not.toBe(teamOf('dana'));
    expect(town.view('dana').members.map((m) => [m.playing, m.ready])).toEqual([[true, false], [true, false], [true, false]]);
    expect(town.view('dana').code).toBe('1234');
    // They never hear that the public room is another one.
    expect(town.inbox.get('dana')?.some((m) => m.t === 'room' && m.room.kind !== 'friends')).toBe(false);
  });

  test('after the match everybody is back in the same room, and can play again', () => {
    const town = new Town({ mode: 'knockout' });
    for (const name of ['dana', 'omer']) town.enter(name);
    town.play('dana', 'omer');
    town.pass(8);
    town.pass(400, () => town.last('omer', 'end') !== undefined && !town.view('omer').playing);
    expect(town.last('omer', 'end')?.results.rows).toHaveLength(6);
    expect(town.last('omer', 'left')).toBeUndefined();
    expect(town.view('omer').members.map((m) => [m.name, m.playing])).toEqual([['dana', false], ['omer', false]]);
    town.play('omer', 'dana');
    town.pass(8);
    expect(town.matches('omer')).toBe(2);
  });

  test('looking for others can be stopped, and stops when one more friend comes', () => {
    const town = new Town({ mode: 'starGrab' });
    town.enter('dana');
    town.play('dana');
    expect(town.view('dana').found).toEqual([1, 6]);
    town.room.handle('dana', { t: 'play', on: false });
    expect(town.view('dana').found).toBeUndefined();
    expect(town.arenas[0].empty).toBe(true);
    town.play('dana');
    town.enter('omer');
    expect(town.view('dana').found).toBeUndefined();
    expect(town.view('dana').members.map((m) => m.ready)).toEqual([true, false]);
    town.play('omer');
    expect(town.view('dana').found).toEqual([2, 6]);
  });

  test('a lost connection comes back into the same match', () => {
    const town = new Town({ mode: 'starGrab' });
    for (const name of ['dana', 'omer']) town.enter(name);
    town.play('dana', 'omer');
    town.pass(9);
    const { you } = town.last('omer', 'match')!.match;
    town.room.setOffline('omer');
    town.pass(3);
    expect(town.view('dana').members[1]).toMatchObject({ online: false, playing: true });
    town.room.setOnline('omer', (m) => town.hear('omer', m));
    expect(town.matches('omer')).toBe(2);
    expect(town.last('omer', 'match')?.match.you).toBe(you);
    const before = town.inbox.get('omer')!.length;
    town.pass(1);
    expect(town.inbox.get('omer')!.length).toBeGreaterThan(before + 20);
  });

  test('without a server they are one team against bots', () => {
    const town = new Town({ mode: 'starGrab' }, false);
    for (const name of ['dana', 'omer']) town.enter(name);
    town.play('dana', 'omer');
    const { players } = town.last('dana', 'match')!.match;
    expect(players.filter((p) => !p.bot).map((p) => p.team)).toEqual([0, 0]);
    expect(players).toHaveLength(6);
  });

  test('too many friends for one team play against each other', () => {
    const town = new Town({ mode: 'starGrab' });
    for (const name of ['a', 'b', 'c']) town.enter(name);
    expect(town.view('a').setup.against).toBe('others');
    town.enter('d');
    expect(town.view('a').setup.against).toBe('friends');
    expect(town.view('a').members.map((m) => m.team)).toEqual([0, 1, 0, 1]);
    town.room.handle('a', { t: 'setup', setup: { against: 'others' } });
    expect(town.view('a').setup.against).toBe('friends');
    // In pairs there is enough room.
    town.room.handle('a', { t: 'setup', setup: { mode: 'duos', against: 'others' } });
    town.play('a', 'b', 'c', 'd');
    town.pass(8);
    const teams = town.last('a', 'match')!.match.players.filter((p) => !p.bot).map((p) => p.team);
    expect(teams[0]).toBe(teams[1]);
    expect(teams[2]).toBe(teams[3]);
    expect(teams[0]).not.toBe(teams[2]);
  });
});

describe('leaving a match early', () => {
  test('leads back to the room while the others play on', () => {
    const town = new Town({ mode: 'starGrab', against: 'friends' });
    for (const name of ['dana', 'omer']) town.enter(name);
    town.play('dana', 'omer');
    town.pass(4);
    town.room.handle('omer', { t: 'exit' });
    expect(town.view('omer').playing).toBe(true);
    expect(town.view('omer').members.map((m) => m.playing)).toEqual([true, false]);
    // Not out of the match for good, so there is no place to talk about.
    expect(town.last('omer', 'end')).toBeUndefined();
    const before = town.inbox.get('omer')!.length;
    town.play('omer');
    town.pass(2);
    expect(town.inbox.get('omer')!.length).toBeLessThan(before + 4);
    expect(town.view('dana').members[1].ready).toBe(true);
    // When the last one leaves, the bots stop too.
    town.room.handle('dana', { t: 'exit' });
    expect(town.view('dana').playing).toBe(false);
    town.play('dana');
    expect(town.matches('omer')).toBe(2);
  });

  test.each(['others', 'friends'] as const)('whoever is out learns their place and is ready for the next match (against %s)', (against) => {
    const town = new Town({ mode: 'showdown', against });
    for (const name of ['dana', 'omer']) town.enter(name);
    town.play('dana', 'omer');
    // Omer stands still. Dana, too, so one of them is out first.
    const isOut = (name: string) => {
      const you = town.last(name, 'match')?.match.you;
      return town.inbox.get(name)!.some((m) => m.t === 's' && m.e?.some((e) => e.t === 'ko' && e.id === you));
    };
    town.pass(300, () => isOut('dana') || isOut('omer'));
    const [out, still] = isOut('omer') ? ['omer', 'dana'] : ['dana', 'omer'];
    town.room.handle(out, { t: 'exit' });
    const { results } = town.last(out, 'end')!;
    expect(results.rows[results.you].place).toBeGreaterThan(1);
    expect(results.rows.some((r) => r.place === 0)).toBe(true);
    expect(town.view(out).members.find((m) => m.name === still)?.playing).toBe(true);
    expect(town.last(still, 'end')).toBeUndefined();
    town.play(out);
    expect(town.view(still).members.find((m) => m.name === out)?.ready).toBe(true);
  });
});

test('the leader can send somebody away, and nobody else can', () => {
  const town = new Town({ mode: 'starGrab' });
  for (const name of ['dana', 'omer', 'noa']) town.enter(name);
  town.room.handle('omer', { t: 'kick', id: 'noa' });
  town.room.handle('dana', { t: 'kick', id: 'dana' });
  expect(town.view('dana').members).toHaveLength(3);
  town.play('dana', 'omer');
  town.room.handle('dana', { t: 'kick', id: 'noa' });
  expect(town.last('noa', 'left')?.kicked).toBe(true);
  // Now everybody who is left is ready.
  expect(town.view('dana').found).toEqual([2, 6]);
});
