// The window on the training ground where you change into somebody else.

import { BRAWLERS } from '../../../shared/brawlers/index.ts';
import type { Ability, BrawlerDef } from '../../../shared/brawlers/types.ts';
import { gadgetsOf, type Kit, withKit } from '../../../shared/kit.ts';
import type { App } from '../app.ts';
import { abilityWords, brawlerName, t, upgradeWords } from '../lang/index.ts';
import { el, icon, nameOf } from './dom.ts';
import { gadgetLogo } from './logos.ts';
import { button, face, windowBox } from './parts.ts';

export function practiceWindow(app: App, now: BrawlerDef, worn: Pick<Kit, 'star' | 'gadget'>): HTMLElement {
  let shown = now;
  let { star, gadget } = worn;
  const about = el('div', { class: 'try-about' });
  const faces = BRAWLERS.map((def) =>
    el(
      'button',
      {
        class: 'card',
        vars: { card: def.color },
        tap: () => {
          shown = def;
          ({ star, gadget } = app.kitOf(def));
          fill();
        },
      },
      face(app, def.id),
      nameOf(brawlerName(def), 'name inked'),
    ),
  );
  /** One of two: a small button with a name on it. */
  const choice = (sign: HTMLElement, { name, description }: { name: string; description: string }, on: boolean, pick: () => void) =>
    el(
      'button',
      {
        attrs: { 'aria-pressed': String(on), title: description },
        tap: () => {
          pick();
          fill();
        },
      },
      sign,
      el('span', { text: name, attrs: { dir: 'auto' } }),
    );
  const fill = () => {
    for (const [i, card] of faces.entries()) card.setAttribute('aria-pressed', String(BRAWLERS[i] === shown));
    const words = (ability: Ability) => abilityWords(shown, ability).description;
    const worked = withKit(shown, { star, gadget }).gadget;
    about.replaceChildren(
      el('p', { class: 'try-power' }, icon('target'), el('span', { text: words(shown.attack), attrs: { dir: 'auto' } })),
      el('p', { class: 'try-power big-one' }, icon('bolt'), el('span', { text: words(shown.super), attrs: { dir: 'auto' } })),
      worked ? el('p', { class: 'try-power green-one' }, gadgetLogo(worked.logo), el('span', { text: words(worked), attrs: { dir: 'auto' } })) : '',
      el(
        'div',
        { class: 'try-picks' },
        el('div', { class: 'try-stars', attrs: { role: 'group', 'aria-label': t('Star power') } }, ...shown.stars.map((power, i) => choice(icon('star'), upgradeWords(power), i === star, () => (star = i as 0 | 1)))),
        el('div', { class: 'try-stars green', attrs: { role: 'group', 'aria-label': t('Gadget') } }, ...gadgetsOf(shown).map((ability, i) => choice(gadgetLogo(ability.logo), abilityWords(shown, ability), i === gadget, () => (gadget = i as 0 | 1)))),
      ),
    );
  };
  fill();
  const box = windowBox(
    app,
    t('Try somebody'),
    el('div', { class: 'cards' }, ...faces),
    about,
    el('div', { class: 'row' }, button(t('Try'), { icon: 'target', look: 'sun', big: true, tap: () => app.train(shown, { star, gadget }) })),
  );
  box.classList.add('try');
  return box;
}
