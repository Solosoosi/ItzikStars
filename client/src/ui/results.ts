// Who won, and what everybody did.

import { findBrawler } from '../../../shared/brawlers/index.ts';
import { findMode } from '../../../shared/modes/index.ts';
import type { MatchResults, ResultRow } from '../../../shared/protocol.ts';
import { skinsOf, WINS_FOR } from '../../../shared/skins.ts';
import type { App } from '../app.ts';
import { hebrew, ordinal, playerName, t } from '../lang/index.ts';
import { saved } from '../store.ts';
import { el, icon, nameOf } from './dom.ts';
import { button, face, short } from './parts.ts';
import { eagerFriends } from './party.ts';

function row(app: App, results: MatchResults, player: ResultRow, teams: boolean): HTMLElement {
  const partner = !teams && player.id !== results.you && player.team === results.rows.find((r) => r.id === results.you)?.team;
  const star = player.id === results.best && teams;
  return el(
    'li',
    { class: `score${player.id === results.you ? ' you' : partner ? ' partner' : ''}` },
    !teams && el('b', { class: 'place', text: player.place || '…' }),
    face(app, player.brawler, player.skin),
    el('div', { class: 'who-is' }, nameOf(playerName(player)), star && el('small', { class: 'best' }, icon('star'), t('Star player'))),
    el('span', { class: 'stat', attrs: { title: t('Knockouts'), 'aria-label': t('{n} knockouts', { n: player.knockouts }) } }, icon('burst'), String(player.knockouts)),
    el(
      'span',
      { class: 'stat', attrs: { title: t('Damage'), 'aria-label': t('{n} damage', { n: player.damage }) } },
      icon('target'),
      short(player.damage),
    ),
  );
}

/** A new outfit, or how many wins are missing until the next one. */
function outfitNews(app: App, brawler: string, won: boolean): HTMLElement | false {
  const { prize } = app;
  if (prize) {
    const { name, hebrew: his } = skinsOf(prize.def)[prize.skin - 1];
    return el(
      'div',
      { class: 'prize' },
      face(app, prize.def.id, prize.skin),
      el('div', {}, el('small', { text: t('New outfit!') }), el('b', { text: hebrew() ? his : name, attrs: { dir: 'auto' } })),
      prize.worn ? icon('check') : button(t('Wear it'), { look: 'sun', tap: () => app.wearPrize() }),
    );
  }
  const def = findBrawler(brawler);
  const wins = saved.stats.brawlers[brawler]?.wins ?? 0;
  const next = WINS_FOR.find((needed) => needed > wins);
  if (!won || !def || !next) return false;
  return el('div', { class: 'prize soon' }, icon('shirt'), el('span', {}, `${t('Next outfit')}: `, el('bdi', { text: `${wins}/${next}` })), el('i', { vars: { share: (wins / next).toFixed(2) } }));
}

export function resultsScreen(app: App): HTMLElement {
  const { results, room } = app;
  if (!results) return el('main');
  const teams = findMode(results.mode)?.teams ?? true;
  const me = results.rows.find((r) => r.id === results.you) ?? results.rows[0];
  const byScore = [...results.rows].sort((a, b) =>
    teams ? b.knockouts - a.knockouts || b.damage + b.healing - a.damage - a.healing : a.place - b.place || b.knockouts - a.knockouts || b.damage - a.damage,
  );
  const won = teams ? results.winner === me.team : me.place === 1;
  const title = teams ? t(results.winner < 0 ? 'Draw!' : won ? 'Victory!' : 'Defeat') : won ? t('You won!') : t('{place} place', { place: ordinal(me.place) });
  let n = 0;
  // One line after the other comes in.
  const list = (rows: ResultRow[]) =>
    el('ul', {}, ...rows.map((r) => {
      const line = row(app, results, r, teams);
      line.style.setProperty('--n', String(n++));
      return line;
    }));

  const friends = room?.kind === 'friends';
  return el(
    'main',
    { class: `results ${won ? 'won' : results.winner < 0 ? 'draw' : 'lost'}` },
    app.stand(),
    el('h1', { class: 'inked', text: title }),
    outfitNews(app, me.brawler, won),
    el(
      'section',
      { class: `teams${teams ? '' : ' single'}${teams && results.rows.length > 6 ? ' tight' : ''}`, attrs: { 'data-keep': 'teams' } },
      ...(teams
        ? [
            el('div', { class: 'team mine' }, list(byScore.filter((r) => r.team === me.team))),
            el('div', { class: 'team theirs' }, list(byScore.filter((r) => r.team !== me.team))),
          ]
        : [el('div', { class: 'team all' }, list(byScore))]),
    ),
    el(
      'footer',
      {},
      friends && eagerFriends(app, room),
      // The room of your friends stays open. You leave it from there.
      friends
        ? button(t('Back to the room'), { icon: 'people', tap: () => app.go('lobby') })
        : button(t('Home'), { icon: 'house', look: 'ink', tap: () => app.leaveRoom() }),
      room?.kind === 'solo' && button(t('Change'), { icon: 'gear', tap: () => app.go('lobby') }),
      button(t('Play again'), { icon: 'play', look: 'sun', big: true, tap: () => app.again() }),
    ),
  );
}
