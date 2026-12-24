// The window on the training ground where you change into somebody else.

import { BRAWLERS } from '../../../shared/brawlers/index.ts';
import type { Ability, BrawlerDef } from '../../../shared/brawlers/types.ts';
import type { App } from '../app.ts';
import { abilityWords, brawlerName, t, upgradeWords } from '../lang/index.ts';
import { el, icon, nameOf } from './dom.ts';
import { button, face, windowBox } from './parts.ts';

export function practiceWindow(app: App, now: BrawlerDef, worn: 0 | 1): HTMLElement {
  let shown = now;
  let star = worn;
  const about = el('div', { class: 'try-about' });
  const faces = BRAWLERS.map((def) =>
    el(
      'button',
      {
        class: 'card',
        vars: { card: def.color },
        tap: () => {
          shown = def;
          ({ star } = app.kitOf(def));
          fill();
        },
      },
      face(app, def.id),
      nameOf(brawlerName(def), 'name inked'),
    ),
  );
  const fill = () => {
    for (const [i, card] of faces.entries()) card.setAttribute('aria-pressed', String(BRAWLERS[i] === shown));
    const words = (ability: Ability) => abilityWords(shown, ability).description;
    about.replaceChildren(
      el('p', { class: 'try-power' }, icon('target'), el('span', { text: words(shown.attack), attrs: { dir: 'auto' } })),
      el('p', { class: 'try-power big-one' }, icon('bolt'), el('span', { text: words(shown.super), attrs: { dir: 'auto' } })),
      shown.gadget ? el('p', { class: 'try-power green-one' }, icon('gadget'), el('span', { text: words(shown.gadget), attrs: { dir: 'auto' } })) : '',
      el(
        'div',
        { class: 'try-stars', attrs: { role: 'group', 'aria-label': t('Star power') } },
        ...shown.stars.map((power, i) =>
          el(
            'button',
            {
              attrs: { 'aria-pressed': String(i === star), title: upgradeWords(power).description },
              tap: () => {
                star = i as 0 | 1;
                fill();
              },
            },
            icon('star'),
            el('span', { text: upgradeWords(power).name, attrs: { dir: 'auto' } }),
          ),
        ),
      ),
    );
  };
  fill();
  const box = windowBox(
    app,
    t('Try somebody'),
    el('div', { class: 'cards' }, ...faces),
    about,
    el('div', { class: 'row' }, button(t('Try'), { icon: 'target', look: 'sun', big: true, tap: () => app.train(shown, star) })),
  );
  box.classList.add('try');
  return box;
}
