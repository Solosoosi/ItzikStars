// Pick your brawler and read what they can do.

import { BRAWLERS } from '../../../shared/brawlers/index.ts';
import type { Ability, BrawlerDef, Gadget } from '../../../shared/brawlers/types.ts';
import { SPEEDS } from '../../../shared/config.ts';
import type { App } from '../app.ts';
import { abilityWords, brawlerName, brawlerTitle, t, type Text } from '../lang/index.ts';
import { el, icon, type IconName, nameOf } from './dom.ts';
import { button, face, iconButton } from './parts.ts';

const SPEED_WORDS: Record<BrawlerDef['speed'], Text> = { slow: 'Slow', normal: 'Normal', fast: 'Fast', 'very fast': 'Very fast' };

/** `share` from 0 to 1 is how full the bar is. */
const fact = (name: IconName, label: string, value: string, share: number): HTMLElement =>
  el('div', { class: `fact is-${name}`, vars: { share: Math.max(0.08, Math.min(1, share)).toFixed(2) } }, icon(name), el('dt', { text: label }), el('dd', { text: value }), el('i'));

const move = (def: BrawlerDef, ability: Ability | Gadget, name: IconName, kind: string): HTMLElement => {
  const words = abilityWords(def, ability);
  return el(
    'div',
    { class: `move ${kind}` },
    icon(name),
    el('div', {}, el('h3', { text: words.name, attrs: { dir: 'auto' } }), el('p', { text: words.description, attrs: { dir: 'auto' } })),
  );
};

function facts(def: BrawlerDef): HTMLElement[] {
  return [
    el('header', {}, nameOf(brawlerName(def), 'name inked'), el('span', { class: 'role', text: t(def.role) })),
    el('p', { class: 'title', text: brawlerTitle(def), attrs: { dir: 'auto' } }),
    el(
      'dl',
      {},
      fact('heart', t('Health'), String(def.hp), def.hp / 9000),
      fact('shoe', t('Speed'), t(SPEED_WORDS[def.speed]), (SPEEDS[def.speed] - 2) / 1.3),
      fact('clock', t('Reload'), t('{n} s', { n: def.reload }), 1.25 - def.reload / 2.4),
    ),
    move(def, def.attack, 'target', 'attack-info'),
    move(def, def.super, 'bolt', 'super-info'),
    ...(def.gadget ? [move(def, def.gadget, def.gadget.kind, 'gadget-info')] : []),
  ];
}

export function brawlersScreen(app: App): HTMLElement {
  let shown = app.brawler;
  const info = el('section', { class: 'about' });
  const cards = BRAWLERS.map((def) =>
    el('button', { class: 'card', vars: { card: def.color }, tap: () => look(def) }, face(app, def.id), nameOf(brawlerName(def), 'name inked')),
  );
  const look = (def: BrawlerDef) => {
    shown = def;
    app.paint(def);
    info.replaceChildren(...facts(def));
    cards.forEach((card, i) => card.setAttribute('aria-pressed', String(BRAWLERS[i] === def)));
  };
  const screen = el(
    'main',
    { class: 'brawlers' },
    app.stand(),
    el('header', { class: 'bar' }, iconButton('back', t('Back'), () => app.leavePicker(), 'flip'), el('h1', { class: 'inked', text: t('Brawlers') })),
    el('div', { class: 'cards', attrs: { 'data-keep': 'cards' } }, ...cards),
    info,
    button(t('Choose'), {
      icon: 'check',
      look: 'sun',
      big: true,
      tap: () => {
        app.choose(shown);
        app.click('pick');
        app.leavePicker();
      },
    }),
  );
  // The colors change once the screen is on the page.
  queueMicrotask(() => look(shown));
  return screen;
}
