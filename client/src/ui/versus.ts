// Who plays against whom. It hides that the arena is still being built, and opens like two
// doors when everything is ready.

import { findBrawler } from '../../../shared/brawlers/index.ts';
import { findMode, MODES } from '../../../shared/modes/index.ts';
import type { MatchView, PlayerView } from '../../../shared/protocol.ts';
import { dress } from '../../../shared/skins.ts';
import type { App } from '../app.ts';
import { brawlerName, modeGoal, playerName, t } from '../lang/index.ts';
import { el, icon, nameOf } from './dom.ts';
import { artOf, placeOf } from './matches.ts';
import { MODE_COLORS, MODE_ICONS, plainName, sizeSign } from './parts.ts';

/** At least so many seconds, because nobody can read faster. */
export const READING = 1.5;
/** Seconds until the doors are open. */
export const OPENING = 0.42;

function card(app: App, match: MatchView, player: PlayerView, n: number): HTMLElement {
  const def = findBrawler(player.brawler);
  return el(
    'li',
    { class: `fighter${player.id === match.you ? ' you' : ''}`, vars: { card: def ? dress(def, player.skin).color : '#ffffff', n } },
    app.portraits.image(player.brawler, player.skin),
    el('span', {}, nameOf(playerName(player)), el('small', { text: def ? brawlerName(def) : '', attrs: { dir: 'auto' } })),
  );
}

export function versusScreen(app: App, match: MatchView): HTMLElement {
  const mode = findMode(match.mode) ?? MODES[0];
  const team = match.players.find((p) => p.id === match.you)?.team ?? 0;
  const { name } = placeOf(mode.id, match.map, match.drawn);
  let n = 0;
  const line = (players: PlayerView[]) => el('ul', { class: 'side', vars: { count: players.length } }, ...players.map((p) => card(app, match, p, n++)));
  const door = (side: string, ...inside: HTMLElement[]) => el('div', { class: `door ${side}` }, artOf(mode.id, match.map, match.drawn), ...inside);

  const teams = [...new Set(match.players.map((p) => p.team))].sort((a, b) => Number(b === team) - Number(a === team));
  const sides = teams.map((side) => line(match.players.filter((p) => p.team === side)));
  return el(
    'section',
    { class: `versus ${mode.teams ? 'two' : 'many'}`, vars: { mode: MODE_COLORS[mode.id] }, attrs: { role: 'status', 'aria-label': plainName(mode) } },
    ...(mode.teams ? [door('mine', sides[0]), door('theirs', sides[1] ?? line([]))] : [door('all', el('div', { class: `groups${mode.group ? '' : ' single'}` }, ...sides))]),
    mode.teams && el('b', { class: 'vs inked', text: t('VS'), attrs: { 'aria-hidden': 'true' } }),
    el(
      'header',
      {},
      el('h1', { class: 'inked' }, icon(MODE_ICONS[mode.id]), el('span', { text: plainName(mode) }), sizeSign(mode)),
      el('p', { class: 'where' }, el('bdi', { text: name })),
    ),
    el('p', { class: 'task', text: modeGoal(mode) }),
  );
}
