import type { App } from '../app.ts';
import { cleanAddress, inApp, previewOnly } from '../net/address.ts';
import { save, saved } from '../store.ts';
import type { Quality } from '../view/stage.ts';
import { el } from './dom.ts';
import { button, choice, onEnter, windowBox } from './parts.ts';

const touch = matchMedia('(pointer: coarse)').matches;

const HELP: [string, string][] = touch
  ? [
      ['Left thumb', 'Walk'],
      ['Red stick', 'Tap to attack, or pull to aim and let go'],
      ['Yellow stick', 'Your super, when it is charged'],
    ]
  : [
      ['W A S D', 'Walk (arrow keys work too)'],
      ['Mouse', 'Aim, and click to attack'],
      ['Space', 'Attack the closest enemy'],
      ['E', 'Your super, when it is charged'],
    ];

export function settingsWindow(app: App): HTMLElement {
  const again = () => app.open(settingsWindow(app));
  const address = el('input', {
    attrs: { type: 'text', inputmode: 'url', value: saved.server, placeholder: 'my-game.onrender.com', autocomplete: 'off', autocapitalize: 'none', 'aria-label': 'Address of the game website' },
  });
  const keep = () => {
    const site = cleanAddress(address.value);
    if (address.value.trim() && !site) {
      app.toast('That does not look like a web address.', 'bad');
      return;
    }
    save({ server: site });
    address.value = site;
    app.toast(site ? 'Saved.' : 'Uses the normal address again.', 'good');
  };
  onEnter(address, keep);

  return windowBox(
    app,
    'Settings',
    choice('Sound', [['on', 'On'], ['off', 'Off']], saved.sound ? 'on' : 'off', (value) => {
      app.setSound(value === 'on');
      again();
    }),
    choice<Quality>('Graphics', [['auto', 'Automatic'], ['high', 'Pretty'], ['low', 'Fast']], saved.quality, (quality) => {
      app.setQuality(quality);
      again();
    }),
    choice('Bot level', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], saved.bots, (bots) => {
      save({ bots });
      again();
    }),
    el('h3', { text: 'How to play' }),
    el('dl', { class: 'help' }, ...HELP.flatMap(([key, what]) => [el('dt', { text: key }), el('dd', { text: what })])),
    el('p', { class: 'tip', text: 'Bushes hide you. Stay out of trouble for three seconds and your health comes back.' }),
    inApp &&
      !previewOnly &&
      el(
        'div',
        { class: 'setting tall' },
        el('span', { class: 'label', text: 'Game website' }),
        el('div', { class: 'joining' }, address, button('Save', { icon: 'check', tap: keep })),
      ),
  );
}
