// Your own numbers: how often you win, with whom, and your records.

import { findBrawler } from '../../../shared/brawlers/index.ts';
import { findMode, MODES } from '../../../shared/modes/index.ts';
import type { App } from '../app.ts';
import { brawlerName, language, modeName, ordinal, t, type Text } from '../lang/index.ts';
import { type Count, type Played, winRate } from '../stats.ts';
import { saved } from '../store.ts';
import { el, icon, type IconName, nameOf } from './dom.ts';
import { button, face, iconButton, MODE_COLORS, MODE_ICONS, short } from './parts.ts';

const tile = (name: IconName, label: Text, value: string | number, kind = ''): HTMLElement =>
  el('div', { class: `tile ${kind}` }, icon(name), el('dd', { text: value }), el('dt', { text: t(label) }));

const matches = (n: number): string => (n === 1 ? t('1 match') : t('{n} matches', { n }));

/** How often somebody wins, as a bar and as a number. */
const rate = (count: Count): HTMLElement =>
  el(
    'div',
    { class: 'rate' },
    el('b', { text: `${winRate(count)}%` }),
    el('i', { vars: { share: winRate(count) / 100 }, attrs: { role: 'img', 'aria-label': `${t('Win rate')}: ${winRate(count)}%` } }),
  );

const sign = (mode: Played['mode']): HTMLElement => el('span', { class: 'mode-sign', vars: { mode: MODE_COLORS[mode] } }, icon(MODE_ICONS[mode]));

const row = (picture: HTMLElement, name: string, count: Count): HTMLElement =>
  el(
    'li',
    { class: 'line-of' },
    picture,
    el('div', { class: 'who-is' }, nameOf(name), el('small', { text: matches(count.matches) })),
    el('span', { class: 'stat', attrs: { title: t('Knockouts'), 'aria-label': t('{n} knockouts', { n: count.knockouts }) } }, icon('burst'), short(count.knockouts)),
    rate(count),
  );

function played(app: App, match: Played): HTMLElement | null {
  const def = findBrawler(match.brawler);
  const mode = findMode(match.mode);
  if (!def || !mode) return null;
  const end = match.end === 'won' ? t('Won') : match.end === 'draw' ? t('Draw') : match.place ? t('{place} place', { place: ordinal(match.place) }) : t('Lost');
  return el(
    'li',
    { class: 'line-of' },
    face(app, def.id),
    el('div', { class: 'who-is' }, nameOf(brawlerName(def)), el('small', { text: modeName(mode) })),
    el('span', { class: 'stat', attrs: { title: t('Knockouts'), 'aria-label': t('{n} knockouts', { n: match.knockouts }) } }, icon('burst'), String(match.knockouts)),
    el('span', { class: 'stat', attrs: { title: t('Damage'), 'aria-label': t('{n} damage', { n: match.damage }) } }, icon('target'), short(match.damage)),
    el('span', { class: `end ${match.end}`, text: end }),
  );
}

type Page = 'brawlers' | 'modes' | 'last';

/** Stays open when you come back. */
let page: Page = 'brawlers';

export function statsScreen(app: App): HTMLElement {
  const { stats } = saved;
  const { all } = stats;
  const header = el('header', { class: 'bar' }, iconButton('back', t('Back'), () => app.go('home'), 'flip'), el('h1', { class: 'inked', text: t('Statistics') }));
  if (!all.matches) {
    return el(
      'main',
      { class: 'stats empty' },
      header,
      app.stand(),
      el(
        'section',
        { class: 'panel' },
        icon('chart', 'icon large'),
        el('p', { text: t('Play a match and your numbers show up here.') }),
        button(t('Play'), { icon: 'play', look: 'sun', big: true, tap: () => (app.canGoOnline ? app.playOnline(saved.mode) : app.playSolo(saved.mode)) }),
      ),
    );
  }

  const list = el('ul', { class: 'lines', attrs: { 'data-keep': 'lines' } });
  const tabs = el('div', { class: 'tabs', attrs: { role: 'group' } });
  const fill = () => {
    const tab = (name: Page, words: Text) =>
      el('button', {
        text: t(words),
        attrs: { 'aria-pressed': String(page === name) },
        tap: () => {
          page = name;
          fill();
          list.scrollTo(0, 0);
        },
      });
    tabs.replaceChildren(tab('brawlers', 'Brawlers'), tab('modes', 'Modes'), tab('last', 'Last matches'));
    const often = Object.entries(stats.brawlers).sort(([, a], [, b]) => b.matches - a.matches || b.wins - a.wins);
    const lines =
      page === 'brawlers'
        ? often.map(([id, count]) => {
            // Somebody may have left the game since then.
            const def = findBrawler(id);
            return def ? row(face(app, id), brawlerName(def), count) : null;
          })
        : page === 'modes'
          ? MODES.map((mode) => {
              const count = stats.modes[mode.id];
              return count ? row(sign(mode.id), modeName(mode), count) : null;
            })
          : stats.last.map((match) => played(app, match));
    list.replaceChildren(...lines.filter((line) => line !== null));
  };
  fill();

  const since = new Date(stats.since).toLocaleDateString(language() === 'he' ? 'he-IL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return el(
    'main',
    { class: 'stats' },
    header,
    el(
      'dl',
      { class: 'tiles' },
      tile('cup', 'Wins', all.wins, 'gold'),
      tile('chart', 'Win rate', `${winRate(all)}%`, 'gold'),
      tile('play', 'Matches', all.matches),
      tile('star', 'Star player', stats.stars),
      tile('burst', 'Knockouts', short(all.knockouts)),
      tile('target', 'Damage', short(all.damage)),
      tile('crown', 'Most wins in a row', stats.bestStreak),
      tile('fist', 'Most knockouts in a match', stats.mostKnockouts),
    ),
    el('section', { class: 'book' }, tabs, list),
    el('p', { class: 'since', text: t('Counting on this device since {date}', { date: since }) }),
  );
}
