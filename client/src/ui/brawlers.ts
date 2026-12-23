// Pick your brawler and read what they can do.

import { BRAWLERS } from '../../../shared/brawlers/index.ts';
import type { Ability, BrawlerDef } from '../../../shared/brawlers/types.ts';
import type { App } from '../app.ts';
import { el, icon, type IconName, nameOf } from './dom.ts';
import { button, face, iconButton } from './parts.ts';

const SPEED_WORDS: Record<BrawlerDef['speed'], string> = { slow: 'Slow', normal: 'Normal', fast: 'Fast', 'very fast': 'Very fast' };

const fact = (name: IconName, label: string, value: string): HTMLElement =>
  el('div', { class: 'fact' }, icon(name), el('dt', { text: label }), el('dd', { text: value }));

const move = (name: IconName, ability: Ability, kind: string): HTMLElement =>
  el(
    'div',
    { class: `move ${kind}` },
    icon(name),
    el('div', {}, el('h3', { text: ability.name }), el('p', { text: ability.description })),
  );

function facts(def: BrawlerDef): HTMLElement[] {
  return [
    el('header', {}, nameOf(def.name), el('span', { class: 'role', text: def.role })),
    el('p', { class: 'title', text: def.title, attrs: { dir: 'auto' } }),
    el(
      'dl',
      {},
      fact('heart', 'Health', String(def.hp)),
      fact('shoe', 'Speed', SPEED_WORDS[def.speed]),
      fact('clock', 'Reload', `${def.reload} s`),
    ),
    move('target', def.attack, 'attack-info'),
    move('bolt', def.super, 'super-info'),
  ];
}

export function brawlersScreen(app: App): HTMLElement {
  let shown = app.brawler;
  const info = el('section', { class: 'about' });
  const cards = BRAWLERS.map((def) =>
    el('button', { class: 'card', vars: { card: def.color }, tap: () => look(def) }, face(app, def.id), nameOf(def.name)),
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
    iconButton('back', 'Back', () => app.leavePicker()),
    app.stand(),
    info,
    el('div', { class: 'cards', attrs: { 'data-keep': 'cards' } }, ...cards),
    button('Choose', {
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
