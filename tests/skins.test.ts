import { describe, expect, test } from 'vitest';
import { BRAWLERS } from '../shared/brawlers/index.ts';
import { withStar } from '../shared/kit.ts';
import { findMap } from '../shared/maps/index.ts';
import { findMode } from '../shared/modes/index.ts';
import { Match } from '../shared/room/match.ts';
import { readMessage } from '../shared/room/messages.ts';
import { Room } from '../shared/room/room.ts';
import type { ServerMessage } from '../shared/protocol.ts';
import { dress, skinsOf, unlocked, WINS_FOR } from '../shared/skins.ts';

describe('outfits', () => {
  test.each(BRAWLERS.map((def) => [def.name, def] as const))('%s has three, with names in both languages', (_name, def) => {
    const skins = skinsOf(def);
    expect(skins).toHaveLength(WINS_FOR.length - 1);
    expect(new Set(skins.map((s) => s.name)).size).toBe(skins.length);
    for (const { name, hebrew, look } of skins) {
      // The names stand on small cards.
      expect(name.length).toBeLessThanOrEqual(17);
      expect(hebrew).toMatch(/[א-ת]/);
      expect(hebrew.length).toBeLessThanOrEqual(17);
      expect(look.shirt).toBeDefined();
      // Everybody still knows who it is.
      expect(look.hair ?? def.look.hair).toEqual(def.look.hair);
      expect(look.head ?? def.look.head).toEqual(def.look.head);
    }
  });

  test('change how somebody looks, and nothing else', () => {
    for (const def of BRAWLERS) {
      const starred = withStar(def, 1);
      const dressed = dress(starred, 1);
      expect(dressed).not.toBe(starred);
      expect({ ...dressed, id: 0, look: 0, color: 0 }).toEqual({ ...starred, id: 0, look: 0, color: 0 });
      // The same object every time, so models are only built once.
      expect(dress(starred, 1)).toBe(dressed);
      expect(dress(def, 0)).toBe(def);
      expect(dress(def, 99)).toBe(def);
    }
  });

  test('come with wins', () => {
    expect([0, 2, 3, 7, 8, 19, 20, 500].map(unlocked)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });

  test('friends see them in the room, in the match and in the results', () => {
    const heard: ServerMessage[] = [];
    const room = new Room({ code: '1234', kind: 'friends', setup: { against: 'friends', mode: 'knockout', map: 'star-square', bots: 'normal', size: 1 }, random: () => 0.5 });
    const kit = { star: 0 as const, gadget: 0 as const, gears: ['shield', 'healing'] as ['shield', 'healing'], skin: 2 };
    room.join({ id: 'a', name: 'A', brawler: 'tima', kit, send: (m) => heard.push(m) });
    room.join({ id: 'b', name: 'B', brawler: 'nir', kit: { ...kit, skin: 0 }, send: () => {} });
    const view = heard.findLast((m) => m.t === 'room');
    expect(view?.room.members.map((m) => m.skin)).toEqual([2, undefined]);

    const [mode, map] = [findMode('knockout'), findMap('star-square')];
    if (!mode || !map) throw new Error('gone');
    const match = new Match({ mode, map, seats: [{ name: 'A', brawler: 'tima', team: 0, bot: false, kit }, { name: 'B', brawler: 'nir', team: 1, bot: false }], level: 'normal', seed: 1 });
    expect(match.viewFor(1).players.map((p) => p.skin)).toEqual([2, undefined]);
    expect(match.resultsFor(1).rows.map((r) => r.skin)).toEqual([2, undefined]);
  });

  test('nobody can send nonsense', () => {
    const message = readMessage(JSON.stringify({ t: 'me', kit: { star: 1, gears: [], skin: 'x'.repeat(100) } }));
    expect(message).toMatchObject({ t: 'me', kit: { skin: 0 } });
  });
});
