// The training ground, the bigger teams, and which map gets played.

import { expect, test } from 'vitest';
import { ticks } from '../shared/config.ts';
import { USUAL_KIT } from '../shared/kit.ts';
import { findMap } from '../shared/maps/index.ts';
import type { ModeId } from '../shared/modes/types.ts';
import type { ServerMessage, Setup } from '../shared/protocol.ts';
import { readMessage } from '../shared/room/messages.ts';
import { Room } from '../shared/room/room.ts';

function solo(setup: Partial<Setup> & { mode: ModeId }, kind: 'solo' | 'friends' = 'solo') {
  const inbox: ServerMessage[] = [];
  const room = new Room({ code: '1', kind, setup, random: () => 0.4 });
  room.join({ id: 'dana', name: 'Dana', brawler: 'tima', kit: USUAL_KIT, send: (m) => inbox.push(structuredClone(m)) });
  const start = () => {
    room.handle('dana', { t: 'play', on: true });
    room.handle('dana', { t: 'ready' });
    return inbox.findLast((m) => m.t === 'match')!.match;
  };
  const pass = (seconds: number) => {
    for (let i = 0; i < ticks(seconds); i++) room.step();
  };
  return { room, inbox, start, pass };
}

test('seven dummies stand on the training ground, and only fight when you want', () => {
  const { room, inbox, start, pass } = solo({ mode: 'training' });
  const match = start();
  expect(match.map).toBe('training-ground');
  expect(match.players.filter((p) => p.brawler === 'dummy')).toHaveLength(7);
  const hits = () => inbox.filter((m) => m.t === 's' && m.e?.some((e) => e.t === 'hit' && e.id === match.you)).length;
  pass(12);
  expect(hits()).toBe(0);
  room.handle('dana', { t: 'train', wishes: { fight: true } });
  pass(12);
  expect(hits()).toBeGreaterThan(0);
  // It never ends by itself.
  expect(inbox.some((m) => m.t === 'end')).toBe(false);
});

test('nobody gets to the training ground over the network', () => {
  expect(readMessage(JSON.stringify({ t: 'quick', mode: 'training' }))).toBeNull();
  expect(readMessage(JSON.stringify({ t: 'train', wishes: { super: true } }))).toBeNull();
  const { room, inbox } = solo({ mode: 'starGrab' }, 'friends');
  room.handle('dana', { t: 'setup', setup: { mode: 'training' } });
  expect(inbox.findLast((m) => m.t === 'room')!.room.setup.mode).toBe('starGrab');
});

test.each(['starGrab5', 'football5', 'knockout5'] as const)('ten players in %s', (mode) => {
  const { start } = solo({ mode });
  const { players } = start();
  expect(players.filter((p) => p.team === 0)).toHaveLength(5);
  expect(players.filter((p) => p.team === 1)).toHaveLength(5);
});

test('the map you choose is the one you play, and a surprise fits the mode', () => {
  expect(solo({ mode: 'trios', map: 'white-mountain' }).start().map).toBe('white-mountain');
  expect(findMap(solo({ mode: 'football' }).start().map)?.modes).toContain('football');

  const { room, inbox } = solo({ mode: 'starGrab', map: 'star-square' }, 'friends');
  const setup = () => inbox.findLast((m) => m.t === 'room')!.room.setup;
  expect(setup().map).toBe('star-square');
  // This map has no goals, so football is played on another one.
  room.handle('dana', { t: 'setup', setup: { mode: 'football5' } });
  expect(setup()).toMatchObject({ mode: 'football5', map: '', size: 5 });
  room.handle('dana', { t: 'setup', setup: { mode: 'starGrab' } });
  expect(setup().size).toBe(3);
});
