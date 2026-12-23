// Counts what you do in every match on this device, for the page with your statistics.

import type { ModeId } from '../../shared/modes/types.ts';
import type { MatchResults } from '../../shared/protocol.ts';

export interface Count {
  matches: number;
  wins: number;
  knockouts: number;
  defeats: number;
  damage: number;
}

/** One finished match, for the list of the last ones. */
export interface Played {
  mode: ModeId;
  brawler: string;
  /** `place` is 0 in modes with two teams. */
  end: 'won' | 'lost' | 'draw';
  place: number;
  knockouts: number;
  damage: number;
}

export interface Stats {
  /** When the counting began, in milliseconds. */
  since: number;
  all: Count;
  brawlers: Record<string, Count>;
  modes: Partial<Record<ModeId, Count>>;
  /** Matches in which you were the star player. */
  stars: number;
  /** Wins in a row, now and the longest time ever. */
  streak: number;
  bestStreak: number;
  /** The best single match. */
  mostKnockouts: number;
  mostDamage: number;
  /** The newest one comes first. */
  last: Played[];
}

/** So many of the last matches stay in the list. */
const KEEP = 12;

const nothing = (): Count => ({ matches: 0, wins: 0, knockouts: 0, defeats: 0, damage: 0 });

export const noStats = (now: number): Stats => ({
  since: now,
  all: nothing(),
  brawlers: {},
  modes: {},
  stars: 0,
  streak: 0,
  bestStreak: 0,
  mostKnockouts: 0,
  mostDamage: 0,
  last: [],
});

/** The statistics after one more match. */
export function addMatch(stats: Stats, results: MatchResults, won: boolean, twoTeams: boolean): Stats {
  const me = results.rows.find((row) => row.id === results.you);
  if (!me) return stats;
  const more = (count: Count = nothing()): Count => ({
    matches: count.matches + 1,
    wins: count.wins + Number(won),
    knockouts: count.knockouts + me.knockouts,
    defeats: count.defeats + me.deaths,
    damage: count.damage + me.damage,
  });
  const draw = twoTeams && results.winner < 0;
  // A draw does not end a row of wins.
  const streak = won ? stats.streak + 1 : draw ? stats.streak : 0;
  return {
    since: stats.since,
    all: more(stats.all),
    brawlers: { ...stats.brawlers, [me.brawler]: more(stats.brawlers[me.brawler]) },
    modes: { ...stats.modes, [results.mode]: more(stats.modes[results.mode]) },
    stars: stats.stars + Number(twoTeams && results.best === me.id),
    streak,
    bestStreak: Math.max(stats.bestStreak, streak),
    mostKnockouts: Math.max(stats.mostKnockouts, me.knockouts),
    mostDamage: Math.max(stats.mostDamage, me.damage),
    last: [
      { mode: results.mode, brawler: me.brawler, end: won ? ('won' as const) : draw ? ('draw' as const) : ('lost' as const), place: me.place, knockouts: me.knockouts, damage: me.damage },
      ...stats.last,
    ].slice(0, KEEP),
  };
}

/** Wins out of 100 matches. */
export const winRate = ({ wins, matches }: Count): number => (matches ? Math.round((100 * wins) / matches) : 0);
