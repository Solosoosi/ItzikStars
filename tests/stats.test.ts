import { describe, expect, test } from 'vitest';
import { addMatch, noStats, winRate } from '../client/src/stats.ts';
import type { MatchResults, ResultRow } from '../shared/protocol.ts';

const row = (id: number, values: Partial<ResultRow> = {}): ResultRow => ({ id, name: `P${id}`, brawler: 'rotem', team: id % 2, place: 0, knockouts: 0, deaths: 0, damage: 0, healing: 0, ...values }) as ResultRow;
const results = (values: Partial<MatchResults> = {}): MatchResults => ({ mode: 'starGrab', winner: 0, you: 0, best: 1, rows: [row(0, { knockouts: 3, deaths: 1, damage: 9000 }), row(1)], ...values });

describe('Statistics', () => {
  test('count every match for you, your brawler and the mode', () => {
    let stats = addMatch(noStats(5), results({ best: 0 }), true, true);
    stats = addMatch(stats, results({ mode: 'football', winner: 1, rows: [row(0, { brawler: 'nir', knockouts: 1, damage: 12000 }), row(1)] }), false, true);
    expect(stats.since).toBe(5);
    expect(stats.all).toEqual({ matches: 2, wins: 1, knockouts: 4, defeats: 1, damage: 21000 });
    expect(stats.brawlers.rotem).toMatchObject({ matches: 1, wins: 1 });
    expect(stats.brawlers.nir).toMatchObject({ matches: 1, wins: 0 });
    expect(stats.modes.football).toMatchObject({ matches: 1, wins: 0 });
    expect(stats).toMatchObject({ stars: 1, mostKnockouts: 3, mostDamage: 12000 });
    expect(stats.last.map((match) => match.end)).toEqual(['lost', 'won']);
    expect(winRate(stats.all)).toBe(50);
  });

  test('wins in a row survive a draw and end with a defeat', () => {
    let stats = noStats(0);
    stats = addMatch(stats, results(), true, true);
    stats = addMatch(stats, results({ winner: -1 }), false, true);
    expect(stats.last[0].end).toBe('draw');
    stats = addMatch(stats, results(), true, true);
    expect(stats.streak).toBe(2);
    stats = addMatch(stats, results({ winner: 1 }), false, true);
    expect(stats).toMatchObject({ streak: 0, bestStreak: 2 });
  });

  test('only the last matches are kept, and a stranger changes nothing', () => {
    let stats = noStats(0);
    for (let i = 0; i < 30; i++) stats = addMatch(stats, results(), true, true);
    expect(stats.last).toHaveLength(12);
    expect(stats.all.matches).toBe(30);
    expect(addMatch(stats, results({ you: 9 }), true, true)).toBe(stats);
  });
});
