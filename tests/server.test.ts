// Starts the real server and connects real players to it.

import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { WebSocket } from 'ws';
import { PROTOCOL_VERSION } from '../shared/config.ts';
import { USUAL_KIT } from '../shared/kit.ts';
import type { ClientMessage, ServerMessage } from '../shared/protocol.ts';
import { createGameServer, type GameServer } from '../server/app.ts';
import { serveFiles } from '../server/files.ts';
import { cleanName, readMessage } from '../shared/room/messages.ts';

let server: GameServer;
let port: number;
let friends: Friend[] = [];

beforeEach(async () => {
  server = createGameServer((_req, res) => res.end('page'));
  await new Promise<void>((resolve) => server.http.listen(0, resolve));
  port = (server.http.address() as AddressInfo).port;
});

afterEach(async () => {
  for (const f of friends) f.socket.terminate();
  friends = [];
  await server.close();
});

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;

/** A player with a very simple client. */
class Friend {
  readonly socket: WebSocket;
  readonly inbox: ServerMessage[] = [];
  closed = 0;
  private waiting: (() => void)[] = [];

  constructor(socket: WebSocket) {
    this.socket = socket;
    socket.on('message', (data) => {
      const message = JSON.parse(data.toString()) as ServerMessage;
      this.inbox.push(message);
      // A real page says this once the arena is drawn.
      if (message.t === 'match') this.send({ t: 'ready' });
      for (const wake of this.waiting.splice(0)) wake();
    });
    socket.on('close', (code) => {
      this.closed = code;
      for (const wake of this.waiting.splice(0)) wake();
    });
  }

  send(message: ClientMessage | string): void {
    this.socket.send(typeof message === 'string' ? message : JSON.stringify(message));
  }

  last<T extends ServerMessage['t']>(t: T): Of<T> | undefined {
    return this.inbox.findLast((m): m is Of<T> => m.t === t);
  }

  /** Waits until a message of this kind passes the check. */
  async wait<T extends ServerMessage['t']>(t: T, check: (m: Of<T>) => boolean = () => true, patience = 5000): Promise<Of<T>> {
    const end = Date.now() + patience;
    for (;;) {
      const found = this.inbox.findLast((m): m is Of<T> => m.t === t && check(m as Of<T>));
      if (found) return found;
      if (Date.now() > end) throw new Error(`Never got a fitting "${t}" message`);
      await new Promise<void>((resolve) => {
        this.waiting.push(resolve);
        setTimeout(resolve, 100);
      });
    }
  }
}

async function connect(name: string, token = `${name}-secret-token-123456`): Promise<Friend> {
  const socket = new WebSocket(`ws://localhost:${port}/ws`);
  const friend = new Friend(socket);
  friends.push(friend);
  await new Promise((resolve, reject) => socket.once('open', resolve).once('error', reject));
  friend.send({ t: 'hello', v: PROTOCOL_VERSION, token, name, brawler: 'avner', kit: USUAL_KIT });
  await friend.wait('welcome');
  return friend;
}

/** Two friends in one room. */
async function together(): Promise<{ dana: Friend; omer: Friend; code: string }> {
  const dana = await connect('Dana');
  const omer = await connect('Omer');
  dana.send({ t: 'create' });
  const { code } = (await dana.wait('room')).room;
  omer.send({ t: 'join', code: code.toLowerCase() });
  await omer.wait('room');
  await dana.wait('room', (m) => m.room.members.length === 2);
  return { dana, omer, code };
}

describe('playing with friends', () => {
  test('a friend joins with the code and both end up in the same match', async () => {
    const { dana, omer } = await together();
    const { room } = await omer.wait('room');
    expect(room.members.map((m) => m.name)).toEqual(['Dana', 'Omer']);
    expect(room.members.map((m) => m.team)).toEqual([0, 1]);
    // The secret token of a friend must never be visible.
    expect(JSON.stringify(omer.inbox)).not.toContain('Dana-secret');

    omer.send({ t: 'play', on: true }); // not everybody is ready
    dana.send({ t: 'setup', setup: { against: 'friends', mode: 'knockout', size: 2, bots: 'easy' } });
    await omer.wait('room', (m) => m.room.setup.size === 2);
    // A yes to another match does not count.
    expect(omer.last('room')?.room.members.some((m) => m.ready)).toBe(false);
    dana.send({ t: 'play', on: true });
    await omer.wait('room', (m) => m.room.members[0].ready);
    expect(omer.last('match')).toBeUndefined();
    omer.send({ t: 'play', on: true });
    const a = await dana.wait('match');
    const b = await omer.wait('match');
    expect(a.match.players).toEqual(b.match.players);
    expect(a.match.players).toHaveLength(4);
    expect(a.match.you).not.toBe(b.match.you);
    await dana.wait('s');
    await omer.wait('s');
  });

  test('walking on one screen shows up on the other', async () => {
    const { dana, omer } = await together();
    dana.send({ t: 'setup', setup: { against: 'friends', mode: 'knockout', size: 1, bots: 'off' } });
    await omer.wait('room', (m) => m.room.setup.size === 1);
    omer.send({ t: 'play', on: true });
    dana.send({ t: 'play', on: true });
    const { match } = await dana.wait('match');
    const placeOf = (m: Of<'s'>) => m.f.find((f) => f[0] === match.you);
    const before = placeOf(await omer.wait('s', (m) => m.k >= match.begins && placeOf(m) !== undefined));

    let seq = 0;
    const walking = setInterval(() => dana.send({ t: 'in', c: [[++seq, 270]] }), 33);
    const moved = await omer.wait('s', (m) => {
      const now = placeOf(m);
      return now !== undefined && before !== undefined && before[2] - now[2] > 100;
    });
    clearInterval(walking);
    expect(placeOf(moved)?.[1]).toBe(before?.[1]);
    expect((await dana.wait('s', (m) => m.a > 10)).a).toBeGreaterThan(10);
  }, 15000);

  test('coming back after losing the connection continues the same match', async () => {
    const { dana, omer } = await together();
    dana.send({ t: 'setup', setup: { against: 'friends' } });
    await omer.wait('room', (m) => m.room.setup.against === 'friends');
    omer.send({ t: 'play', on: true });
    dana.send({ t: 'play', on: true });
    const { match } = await omer.wait('match');
    await omer.wait('s');
    omer.socket.terminate();
    await dana.wait('room', (m) => m.room.members.some((x) => !x.online));

    const back = await connect('Omer');
    const again = await back.wait('match');
    expect(again.match.you).toBe(match.you);
    expect(again.match.tick).toBeGreaterThan(match.tick);
    await back.wait('s');
    await dana.wait('room', (m) => m.room.playing && m.room.members.every((x) => x.online));
  });

  test('when the host leaves, someone else can start', async () => {
    const { dana, omer } = await together();
    dana.send({ t: 'leave' });
    await dana.wait('left');
    const { room } = await omer.wait('room', (m) => m.room.members.length === 1);
    expect(room.host).toBe(room.you);
  });

  test('teams grow when many friends join, and full teams cannot be joined', async () => {
    const { dana, code } = await together();
    dana.send({ t: 'setup', setup: { against: 'friends', size: 1 } });
    await dana.wait('room', (m) => m.room.setup.size === 1);
    dana.send({ t: 'me', team: 1 });
    const { room } = await dana.wait('room', (m) => m.room.setup.size === 1);
    expect(room.members.map((m) => m.team)).toEqual([0, 1]);
    const noa = await connect('Noa');
    noa.send({ t: 'join', code });
    const bigger = await noa.wait('room');
    expect(bigger.room.setup.size).toBe(2);
  });

  test('codes are four digits, easy to say and to type', async () => {
    const { code } = await together();
    expect(code).toMatch(/^\d{4}$/);
  });

  test('a wrong code gives a clear answer', async () => {
    const dana = await connect('Dana');
    dana.send({ t: 'join', code: '0000' });
    expect((await dana.wait('error')).code).toBe('no-room');
  });

  test('coming back when the room is long gone leads to the start page', async () => {
    const dana = await connect('Dana');
    // Right after the welcome, so the page does not keep waiting for a room.
    expect(dana.inbox.map((m) => m.t).slice(0, 2)).toEqual(['welcome', 'left']);
    dana.send({ t: 'create' });
    await dana.wait('room');
    dana.socket.terminate();
    const back = await connect('Dana');
    await back.wait('room');
    expect(back.last('left')).toBeUndefined();
  });
});

test('people who press Play at the same time get matched together', async () => {
  const [a, b] = [await connect('Dana'), await connect('Omer')];
  a.send({ t: 'quick', mode: 'starGrab' });
  await a.wait('room');
  b.send({ t: 'quick', mode: 'starGrab' });
  const { room } = await b.wait('room');
  expect(room.members).toHaveLength(2);
  expect(room.startsIn).toBeGreaterThan(0);
  const other = await connect('Noa');
  other.send({ t: 'quick', mode: 'football' });
  expect((await other.wait('room')).room.members).toHaveLength(1);
});

test('two rooms of friends meet each other in one match, and go home to their own room', async () => {
  const people = [await connect('Dana'), await connect('Omer'), await connect('Noa')];
  const [dana, omer, noa] = people;
  for (const leader of [dana, noa]) leader.send({ t: 'create', setup: { mode: 'starGrab' } });
  const { code } = (await dana.wait('room')).room;
  omer.send({ t: 'join', code });
  await omer.wait('room');
  const other = (await noa.wait('room')).room.code;
  expect(other).not.toBe(code);
  for (const f of people) f.send({ t: 'play', on: true });
  await dana.wait('room', (m) => m.room.found?.[0] === 3);
  const [a, , c] = await Promise.all(people.map((f) => f.wait('match', () => true, 12000)));
  expect(a.match.players).toEqual(c.match.players);
  const teams = Object.fromEntries(a.match.players.map((p) => [p.name, p.team]));
  expect(teams.Dana).toBe(teams.Omer);
  expect(teams.Noa).not.toBe(teams.Dana);
  omer.send({ t: 'exit' });
  const { room } = await omer.wait('room', (m) => m.room.members.some((x) => x.playing) && m.room.members.some((x) => !x.playing));
  expect(room.code).toBe(code);
  dana.send({ t: 'exit' });
  await dana.wait('room', (m) => !m.room.playing && m.room.members.length === 2 && m.room.found === undefined);
  // Noa is still in the match.
  expect((await noa.wait('room')).room.playing).toBe(true);
}, 20000);

describe('bad visitors', () => {
  test('nonsense gets an error and nothing breaks', async () => {
    const dana = await connect('Dana');
    for (const junk of ['', '{', 'null', '[]', '{"t":"nope"}', '{"t":"in","c":[[1]]}', '{"t":"in","c":[["a",0]]}', '{"t":"in","c":[[1,0,0,1e99,5]]}']) {
      dana.send(junk);
    }
    await dana.wait('error', (m) => m.code === 'bad-message');
    dana.send({ t: 'create' });
    await dana.wait('room');
  });

  test('flooding the server ends the connection', async () => {
    const dana = await connect('Dana');
    for (let i = 0; i < 1000; i++) dana.send({ t: 'leave' });
    const end = Date.now() + 3000;
    while (!dana.closed && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
    expect(dana.closed).toBe(4008);
  });

  test('nobody can try out all the codes', async () => {
    const dana = await connect('Dana');
    for (let i = 0; i < 40 && !dana.closed; i++) {
      dana.send({ t: 'join', code: String(1000 + i) });
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(dana.closed).toBe(4008);
  });

  test('an outdated app is told so', async () => {
    const socket = new WebSocket(`ws://localhost:${port}/ws`);
    const friend = new Friend(socket);
    friends.push(friend);
    await new Promise((resolve) => socket.once('open', resolve));
    friend.send({ t: 'hello', v: 0, token: 'some-long-enough-token', name: 'Old', brawler: 'avner', kit: USUAL_KIT });
    expect((await friend.wait('error')).code).toBe('old-version');
  });

  test('names are cleaned up', () => {
    expect(cleanName('  Itzik   the \n great and powerful ')).toBe('Itzik the grea');
    expect(cleanName('\u202Eevil\u0000')).toBe('evil');
    expect(cleanName('איציק')).toBe('איציק');
    expect(cleanName('   ')).toBe('Player');
    expect(cleanName(42)).toBe('Player');
    expect(readMessage('{"t":"me","name":"<b>x</b>"}')).toEqual({ t: 'me', name: '<b>x</b>' });
  });
});

describe('the website', () => {
  test('health check answers', async () => {
    const answer = await fetch(`http://localhost:${port}/health`);
    expect(await answer.json()).toEqual({ ok: true, players: 0, rooms: 0 });
  });

  test('open pages learn when there is a new version', async () => {
    const newer = createGameServer((_req, res) => res.end('page'), { build: 'abc123' });
    await new Promise<void>((resolve) => newer.http.listen(0, resolve));
    const before = port;
    port = (newer.http.address() as AddressInfo).port;
    try {
      const dana = await connect('Dana');
      expect(dana.last('welcome')?.build).toBe('abc123');
      dana.socket.terminate();
    } finally {
      port = before;
      await newer.close();
    }
  });

  test('files are served, and nothing outside the folder', async () => {
    const root = await mkdtemp(join(tmpdir(), 'itzik-'));
    await mkdir(join(root, 'site', 'assets'), { recursive: true });
    await writeFile(join(root, 'secret.txt'), 'secret');
    await writeFile(join(root, 'site', 'index.html'), '<h1>hi</h1><meta property="og:image" content="./cover.jpg" />');
    await writeFile(join(root, 'site', 'assets', 'app.js'), 'x'.repeat(5000));
    // The tools give a folder with dots in it.
    const site = createGameServer(serveFiles(`${root}/site/assets/..`));
    await new Promise<void>((resolve) => site.http.listen(0, resolve));
    const at = `http://localhost:${(site.http.address() as AddressInfo).port}`;
    try {
      const home = await fetch(at, { headers: { 'x-forwarded-proto': 'https' } });
      // Chat apps need the full address of the cover picture.
      expect(await home.text()).toBe(`<h1>hi</h1><meta property="og:image" content="${at.replace('http', 'https')}/cover.jpg" />`);
      expect(home.headers.get('cache-control')).toBe('no-cache');
      const script = await fetch(`${at}/assets/app.js`);
      expect(await script.text()).toHaveLength(5000);
      expect(script.headers.get('content-encoding')).toBe('gzip');
      expect(script.headers.get('cache-control')).toContain('immutable');
      for (const path of ['/..%2fsecret.txt', '/%2e%2e/secret.txt', '/nope.txt', '/assets']) {
        expect((await fetch(at + path)).status, path).toBe(404);
      }
      expect((await fetch(`${at}/%E0%A4%A`)).status).toBe(400);
    } finally {
      await site.close();
    }
  });
});
