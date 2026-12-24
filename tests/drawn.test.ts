// The map maker: whatever somebody draws, a match on it has to work.

import { describe, expect, test } from 'vitest';
import { boardFor, buildDrawing, closedIn, copyOf, type Drawing, fillClosedIn, letterAt, movePiece, paint, readDraft, readDrawing, wholeOf } from '../shared/maps/drawn.ts';
import { mapsFor, sourceOf } from '../shared/maps/index.ts';
import type { MapSource } from '../shared/maps/types.ts';
import { findMode, MODES } from '../shared/modes/index.ts';
import type { ModeId } from '../shared/modes/types.ts';
import type { ServerMessage } from '../shared/protocol.ts';
import { Match, type Seat } from '../shared/room/match.ts';
import { readMessage } from '../shared/room/messages.ts';
import { Room } from '../shared/room/room.ts';

const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

const draw = (mode: ModeId, rows: string[]): Drawing => ({ id: 'own-test1', name: 'Test', theme: 'park', mode, rows });
const bare = (mode: ModeId): string[] => copyOf(sourceOf(mapsFor(mode)[0].id) as MapSource, mode, true);

describe.each(MODES.map((mode) => mode.id))('drawing a map for %s', (mode) => {
  const board = boardFor(mode);
  if (!board) throw new Error(`no board for ${mode}`);
  const { width, height } = wholeOf(board);

  test('starts with an empty map that works', () => {
    const drawing = draw(mode, bare(mode));
    expect(readDrawing(drawing)).toEqual(drawing);
    expect(buildDrawing(drawing).modes).toContain(mode);
  });

  test('or with one of our maps', () => {
    for (const map of mapsFor(mode)) {
      const rows = copyOf(sourceOf(map.id) as MapSource, mode);
      expect(readDrawing(draw(mode, rows)), map.name).not.toBeNull();
      const tiles = buildDrawing(draw(mode, rows)).tiles;
      const same = tiles.filter((tile, i) => tile === map.tiles[i]).length;
      expect(same / tiles.length, `${map.name} should look the same`).toBeGreaterThan(0.98);
    }
  });

  test('shows what you paint where you paint it, and the copy on the other side', () => {
    for (const letter of '#=X*~_^v<>') {
      for (const [x, y] of [[4, 5], [width - 5, 5], [4, height - 6], [width - 5, height - 6]]) {
        const rows = paint(mode, bare(mode), x, y, letter);
        if (rows.join() === bare(mode).join()) continue;
        expect(letterAt(board, rows, x, y)).toBe(letter);
        const other = letterAt(board, rows, width - 1 - x, height - 1 - y);
        expect(other).toBe({ '^': 'v', v: '^', '<': '>', '>': '<' }[letter] ?? letter);
      }
    }
  });

  test('can never go wrong, whatever somebody paints', () => {
    const random = seeded(mode.length * 77 + 5);
    const pick = <T,>(from: ArrayLike<T>): T => from[Math.floor(random() * from.length)];
    let rows = bare(mode);
    let changed = 0;
    for (let i = 0; i < 1500; i++) {
      const [x, y] = [Math.floor(random() * width), Math.floor(random() * height)];
      const before = rows;
      if (random() < 0.12) {
        const from = [...Array(width * height).keys()].filter((tile) => '12PKk'.includes(letterAt(board, rows, tile % width, Math.floor(tile / width))));
        const tile = pick(from);
        rows = movePiece(mode, rows, tile % width, Math.floor(tile / width), x, y);
      } else rows = paint(mode, rows, x, y, pick('....##=X**~_^v<>TUWO-|'));
      if (rows !== before) changed++;
      if (i % 50 === 0 || i > 1480) expect(readDraft(draw(mode, rows)), `after step ${i}\n${rows.join('\n')}`).not.toBeNull();
    }
    expect(changed).toBeGreaterThan(400);
    // And with one tap it is ready to play.
    const filled = fillClosedIn(draw(mode, rows));
    expect(closedIn(buildDrawing(draw(mode, filled)))).toEqual([]);
    expect(readDrawing(draw(mode, filled))).not.toBeNull();
  });

  test('gives a map where bots can play', () => {
    const random = seeded(9);
    let rows = bare(mode);
    for (let i = 0; i < 160; i++) rows = paint(mode, rows, Math.floor(random() * width), Math.floor(random() * height), '#=*~_^>TU-'[Math.floor(random() * 10)]);
    const drawing = draw(mode, fillClosedIn(draw(mode, rows)));
    const def = findMode(mode);
    if (!def) throw new Error('gone');
    const seats: Seat[] = Array.from({ length: def.teams ? 6 : 8 }, (_, i) => ({ name: `B${i}`, brawler: ['tima', 'odex', 'nitzan', 'rotem', 'nine', 'goni', 'yam', 'ili'][i], team: def.teams ? i % 2 : i, bot: true }));
    const match = new Match({ mode: def, map: buildDrawing(drawing), seats, level: 'normal', seed: 4 });
    expect(match.viewFor(0).drawn).toEqual(drawing);
    for (let i = 0; i < 30 * 25; i++) match.step();
    const { world } = match;
    expect(world.fighters.some((f) => f.stats.damage > 0 || Math.hypot(f.x - map0(f.id).x, f.y - map0(f.id).y) > 3)).toBe(true);
    function map0(id: number) {
      const map = buildDrawing(drawing);
      return [...map.teamSpawns.flat(), ...map.soloSpawns][id];
    }
  });
});

describe('the map maker', () => {
  test('lays rails from one side to the other, and takes them away as a whole', () => {
    const board = boardFor('knockout');
    if (!board) throw new Error('gone');
    const across = paint('knockout', bare('knockout'), 3, 9, '-');
    expect(across[9]).toBe('-'.repeat(21));
    const both = paint('knockout', across, 2, 0, '|');
    expect(buildDrawing(draw('knockout', both)).rails).toHaveLength(4);
    expect(paint('knockout', both, 5, 14, '-'), 'four trains are enough').toBe(both);
    // Where they cross both go.
    expect(paint('knockout', both, 2, 9, '.')).toEqual(bare('knockout'));
    // Not over a place where somebody starts.
    expect(paint('knockout', bare('knockout'), 6, 5, '|')).toEqual(bare('knockout'));
  });

  test('has one pair of teleporters for every color', () => {
    const one = paint('hill', bare('hill'), 3, 9, 'T');
    const moved = paint('hill', one, 17, 9, 'T');
    expect(buildDrawing(draw('hill', moved)).portals).toHaveLength(2);
    expect(paint('hill', bare('hill'), 10, 16, 'T'), 'in the very middle it has no partner').toEqual(bare('hill'));
  });

  test('keeps what a match needs', () => {
    const rows = bare('safe');
    const [y] = rows.map((row, i) => (row.includes('K') ? i : -1)).filter((i) => i >= 0);
    const x = rows[y].indexOf('K');
    expect(paint('safe', rows, x, y, '.')).toBe(rows);
    expect(paint('safe', rows, x + 1, y, '#'), 'no walls right next to a safe').toBe(rows);
    const moved = movePiece('safe', paint('safe', rows, 15, 7, '#'), x, y, 14, 7);
    expect(moved[7][14]).toBe('K');
    expect(moved[7][15]).toBe('.');
    expect(paint('hill', bare('hill'), 10, 15, '#'), 'the circle stays free').toEqual(bare('hill'));
    expect(paint('knockout', bare('knockout'), 10, 15, 'O'), 'boxes are for Last One Standing').toEqual(bare('knockout'));
  });

  test('finds places without a way out', () => {
    let rows = bare('knockout');
    for (const [x, y] of [[3, 8], [4, 8], [5, 8], [3, 9], [5, 9], [3, 10], [4, 10], [5, 10]]) rows = paint('knockout', rows, x, y, '#');
    const stuck = closedIn(buildDrawing(draw('knockout', rows)));
    expect(stuck).toEqual([9 * 21 + 4, 23 * 21 + 16]);
    expect(readDrawing(draw('knockout', rows))).toBeNull();
    expect(readDraft(draw('knockout', rows))).not.toBeNull();
    expect(fillClosedIn(draw('knockout', rows))[9][4]).toBe('#');
    // A jump pad is a way out.
    expect(closedIn(buildDrawing(draw('knockout', paint('knockout', rows, 4, 9, '>'))))).toEqual([]);
  });

  test('takes no nonsense from anybody', () => {
    const good = draw('starGrab', bare('starGrab'));
    const row = (y: number, text: string) => good.rows.map((r, i) => (i === y ? text : r));
    const nonsense: unknown[] = [
      null, 5, 'own-test1', [], {},
      { ...good, id: 'star-square' }, { ...good, id: 'own-<b>' }, { ...good, theme: 'moon' }, { ...good, mode: 'training' }, { ...good, mode: 'constructor' },
      { ...good, rows: [] }, { ...good, rows: good.rows.slice(1) }, { ...good, rows: 'x'.repeat(17) }, { ...good, rows: Array(17).fill(null) }, { ...good, rows: Array(5000).fill('.'.repeat(21)) },
      { ...good, rows: row(3, '.'.repeat(500)) },
      { ...good, rows: row(3, '..........?..........') },
      { ...good, rows: row(3, '..........G..........') },
      { ...good, rows: row(3, '..........O..........') },
      { ...good, rows: row(3, '..........1..........') },
      { ...good, rows: row(3, '..........T..........').map((r, i) => (i === 7 ? '..........T..........' : i === 9 ? '.T...................' : r)) },
      { ...good, rows: row(3, '-------.-------------') },
      { ...good, rows: row(16, '.#...................') },
      { ...good, rows: row(1, '.....................') },
      { ...good, rows: row(15, '.........###.........') },
      { ...good, rows: good.rows.map((r, i) => (i > 3 && i < 12 ? '-'.repeat(21) : r)) },
    ];
    for (const raw of nonsense) {
      expect(readDraft(raw), JSON.stringify(raw)?.slice(0, 200)).toBeNull();
      expect(readMessage(JSON.stringify({ t: 'setup', setup: { drawn: raw } }))).toEqual({ t: 'setup', setup: {} });
    }
    // Nothing else comes along, and names are short.
    const read = readDrawing({ ...good, name: ` ${'a'.repeat(99)}`, evil: 1 });
    expect(read).toEqual({ ...good, name: 'a'.repeat(16) });
  });

  test('friends play on the map of the leader', () => {
    const drawn = draw('hill', paint('hill', bare('hill'), 4, 9, '#'));
    const heard: ServerMessage[] = [];
    const guest: ServerMessage[] = [];
    // Somebody else who waits for others is not pulled onto it.
    const room = new Room({ code: '1234', kind: 'friends', random: seeded(3), find: () => { throw new Error('strangers do not know this map'); } });
    const kit = { star: 0 as const, gadget: 0 as const, gears: ['shield', 'healing'] as ['shield', 'healing'], skin: 0 };
    room.join({ id: 'a', name: 'A', brawler: 'tima', kit, send: (m) => heard.push(m) });
    room.join({ id: 'b', name: 'B', brawler: 'nir', kit, send: (m) => guest.push(m) });
    const say = (id: string, message: object) => {
      const read = readMessage(JSON.stringify(message));
      if (!read) throw new Error('not understood');
      room.handle(id, read);
    };
    const setup = () => guest.findLast((m) => m.t === 'room')?.room.setup;
    say('b', { t: 'setup', setup: { mode: 'hill', drawn } });
    expect(setup()?.drawn, 'only the leader chooses').toBeUndefined();
    say('a', { t: 'setup', setup: { mode: 'hill', drawn } });
    expect(setup()).toMatchObject({ mode: 'hill', map: drawn.id, drawn });
    say('a', { t: 'play', on: true });
    say('b', { t: 'play', on: true });
    const match = guest.findLast((m) => m.t === 'match')?.match;
    expect(match).toMatchObject({ mode: 'hill', map: drawn.id, drawn });
    expect(match?.players).toHaveLength(6);
  });

  test('another map or mode takes the drawing away again', () => {
    const drawn = draw('hill', bare('hill'));
    const heard: ServerMessage[] = [];
    const room = new Room({ code: '1234', kind: 'friends', random: seeded(3), setup: { mode: 'hill', map: drawn.id, drawn } });
    room.join({ id: 'a', name: 'A', brawler: 'tima', kit: { star: 0, gadget: 0, gears: ['shield', 'healing'], skin: 0 }, send: (m) => heard.push(m) });
    const setup = () => heard.findLast((m) => m.t === 'room')?.room.setup;
    expect(setup()?.drawn).toEqual(drawn);
    room.handle('a', { t: 'setup', setup: { bots: 'hard' } });
    expect(setup()?.drawn).toEqual(drawn);
    room.handle('a', { t: 'setup', setup: { map: 'campfire' } });
    expect(setup()).toMatchObject({ map: 'campfire' });
    expect(setup()?.drawn).toBeUndefined();
    room.handle('a', { t: 'setup', setup: { drawn, map: drawn.id } });
    room.handle('a', { t: 'setup', setup: { mode: 'football' } });
    expect(setup()).toMatchObject({ mode: 'football', map: '' });
    expect(setup()?.drawn).toBeUndefined();
  });
});
