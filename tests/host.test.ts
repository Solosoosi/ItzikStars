// A room that runs on the device of a player, with friends on direct lines.

import { beforeEach, describe, expect, test } from 'vitest';
import { PROTOCOL_VERSION } from '../shared/config.ts';
import { USUAL_KIT } from '../shared/kit.ts';
import type { ClientMessage, ServerMessage } from '../shared/protocol.ts';
import { Host, type Wire } from '../shared/room/host.ts';

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;

/** Everything one player heard. */
class Inbox {
  readonly all: ServerMessage[] = [];

  last<T extends ServerMessage['t']>(t: T): Of<T> | undefined {
    return this.all.findLast((m): m is Of<T> => m.t === t);
  }

  get room(): Of<'room'>['room'] | undefined {
    return this.last('room')?.room;
  }
}

/** The host's end of a line to a friend. */
class TestWire extends Inbox implements Wire {
  onopen: Wire['onopen'] = null;
  onmessage: Wire['onmessage'] = null;
  onclose: Wire['onclose'] = null;
  readyState = 1;
  bufferedAmount = 0;

  send(text: string): void {
    this.all.push(JSON.parse(text));
  }

  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code: 1000 });
  }

  /** The friend says something. */
  say(message: ClientMessage | string): void {
    this.onmessage?.({ data: typeof message === 'string' ? message : JSON.stringify(message) });
  }
}

let host: Host;
let boss: Inbox;

function make(kind: 'friends' | 'public' = 'friends'): void {
  boss = new Inbox();
  host = new Host({ code: '1234', kind, build: 'new', setup: { mode: 'knockout', size: 2, bots: 'easy' }, me: { name: 'Dana', brawler: 'avner', kit: USUAL_KIT }, hear: (m) => boss.all.push(m) });
}

function friend(name: string, version = PROTOCOL_VERSION): TestWire {
  const wire = new TestWire();
  host.connect(wire);
  wire.say({ t: 'hello', v: version, token: `${name}-secret-token-123456`, name, brawler: 'nir', kit: USUAL_KIT });
  return wire;
}

function pass(seconds: number, awake: TestWire[] = []): void {
  for (let t = 0; t < seconds * 60; t++) {
    if (t % 60 === 0) for (const wire of awake) wire.say({ t: 'ping', at: t });
    host.tick(1 / 60);
  }
}

beforeEach(() => make());

describe('a room on the device of a player', () => {
  test('friends come in, and when everybody is ready they are in the same match', () => {
    const omer = friend('Omer');
    expect(omer.last('welcome')?.build).toBe('new');
    expect(omer.room?.members.map((m) => m.name)).toEqual(['Dana', 'Omer']);
    expect(omer.room?.code).toBe('1234');
    expect(host.friends).toBe(1);
    // The secret token of a friend must never be visible.
    expect(JSON.stringify(boss.all)).not.toContain('secret');

    omer.say({ t: 'play', on: true });
    expect(boss.last('match')).toBeUndefined();
    host.handle({ t: 'play', on: true });
    host.handle({ t: 'ready' });
    omer.say({ t: 'ready' });
    expect(boss.last('match')?.match.players).toEqual(omer.last('match')?.match.players);
    expect(boss.last('match')?.match.you).not.toBe(omer.last('match')?.match.you);
    pass(1, [omer]);
    expect(boss.last('s')).toBeDefined();
    expect(omer.last('s')).toBeDefined();
    expect(omer.last('pong')).toBeDefined();
  });

  test('a friend who lost the connection gets the same place back', () => {
    const omer = friend('Omer');
    omer.say({ t: 'play', on: true });
    host.handle({ t: 'play', on: true });
    const { you } = omer.last('match')!.match;
    omer.close();
    expect(boss.room?.members[1].online).toBe(false);
    pass(5);
    const again = friend('Omer');
    expect(again.last('match')?.match.you).toBe(you);
    expect(boss.room?.members.map((m) => m.online)).toEqual([true, true]);
  });

  test('a new line of the same friend takes the place of the old one', () => {
    const old = friend('Omer');
    const fresh = friend('Omer');
    expect(old.readyState).toBe(3);
    expect(fresh.readyState).toBe(1);
    expect(boss.room?.members).toHaveLength(2);
    expect(boss.room?.members[1].online).toBe(true);
  });

  test('whoever is silent is gone, and after a while their place is free', () => {
    const omer = friend('Omer');
    const noa = friend('Noa');
    pass(10, [noa]);
    expect(omer.readyState).toBe(3);
    expect(boss.room?.members.map((m) => m.online)).toEqual([true, false, true]);
    pass(95, [noa]);
    expect(boss.room?.members.map((m) => m.name)).toEqual(['Dana', 'Noa']);
  });

  test('nobody is thrown out because this phone was asleep', () => {
    const omer = friend('Omer');
    host.tick(40);
    expect(omer.readyState).toBe(1);
    expect(boss.room?.members[1].online).toBe(true);
  });

  test('leaving and coming back works', () => {
    const omer = friend('Omer');
    omer.say({ t: 'leave' });
    expect(omer.last('left')).toBeDefined();
    expect(boss.room?.members).toHaveLength(1);
    friend('Omer');
    expect(boss.room?.members).toHaveLength(2);
  });

  test('says why somebody cannot come in', () => {
    expect(friend('Old', PROTOCOL_VERSION - 1).last('error')?.code).toBe('old-version');
    for (let i = 0; i < 9; i++) friend(`Friend${i}`);
    expect(friend('Late').last('error')?.code).toBe('room-full');
    expect(boss.room?.members).toHaveLength(10);
  });

  test('nonsense and strangers without a hello change nothing', () => {
    const wire = new TestWire();
    host.connect(wire);
    for (const text of ['', '{', '[]', '{"t":"play","on":true}', 'x'.repeat(9000)]) wire.say(text);
    wire.say({ t: 'setup', setup: { size: 5 } });
    expect(boss.room?.members).toHaveLength(1);
    expect(boss.room?.setup.size).toBe(2);
    expect(boss.last('match')).toBeUndefined();
  });

  test('closing the room tells everybody', () => {
    const omer = friend('Omer');
    host.close();
    expect(omer.last('left')).toBeDefined();
  });

  test('an open room starts by itself, and is over after one match', () => {
    make('public');
    const omer = friend('Omer');
    expect(omer.room?.startsIn).toBeGreaterThan(0);
    pass(9, [omer]);
    expect(omer.last('match')).toBeDefined();
    for (let i = 0; i < 400 && !omer.last('left'); i++) pass(1, [omer]);
    expect(omer.last('end')).toBeDefined();
    expect(omer.last('left')).toBeDefined();
    expect(friend('Late').last('error')?.code).toBe('no-room');
  });
});
