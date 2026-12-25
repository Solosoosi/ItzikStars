import type { App } from '../app.ts';
import { canFill } from '../browser.ts';
import { buzz, canBuzz } from '../buzz.ts';
import { APP_DOWNLOAD } from '../../../shared/config.ts';
import { language, t, type Language, type Text } from '../lang/index.ts';
import { cleanAddress, previewOnly } from '../net/address.ts';
import { inApp, iPhoneBrowser, onAndroid } from '../phone.ts';
import { save, saved } from '../store.ts';
import type { Quality } from '../view/stage.ts';
import { el, icon } from './dom.ts';
import { button, choice, onEnter, windowBox } from './parts.ts';

const touch = matchMedia('(pointer: coarse)').matches;

const HELP: [string, Text][] = touch
  ? [
      ['Left thumb', 'Walk'],
      ['Red stick', 'Tap to attack, or pull to aim and let go'],
      ['Yellow stick', 'Your super, when it is charged'],
      ['Green button', 'Your gadget. It recharges by itself'],
    ]
  : [
      ['W A S D', 'Walk (arrow keys work too)'],
      ['Mouse', 'Aim, and click to attack'],
      ['Space', 'Attack the closest enemy'],
      ['E', 'Your super, when it is charged'],
      ['F', 'Your gadget. It recharges by itself'],
    ];
const KEYS = ['W A S D', 'E', 'F'];

/** iPhones only give a website the whole screen when it was opened from the Home Screen. */
const homeScreenHint = (): HTMLElement =>
  el('p', { class: 'tip', text: t('Tap the share button of Safari, then “Add to Home Screen”. After that the game opens like an app.') });

export const homeScreenTip = (app: App): HTMLElement => windowBox(app, t('Play in full screen'), homeScreenHint());

export function settingsWindow(app: App): HTMLElement {
  const again = () => app.open(settingsWindow(app));
  const address = el('input', {
    attrs: {
      type: 'text',
      inputmode: 'url',
      value: saved.server,
      placeholder: 'my-game.onrender.com',
      autocomplete: 'off',
      autocapitalize: 'none',
      dir: 'ltr',
      'aria-label': t('Address of the game server'),
    },
  });
  const keep = () => {
    const site = cleanAddress(address.value);
    if (address.value.trim() && !site) app.toast(t('That does not look like a web address.'), 'bad');
    else app.useWebsite(site);
  };
  onEnter(address, keep);

  return windowBox(
    app,
    t('Settings'),
    choice<Language>(t('Language'), [['en', 'English'], ['he', 'עברית']], language(), (next) => {
      app.setLanguage(next);
      again();
    }),
    choice(t('Sound'), [['on', t('On')], ['off', t('Off')]], saved.sound ? 'on' : 'off', (value) => {
      app.setSound(value === 'on');
      again();
    }),
    canBuzz &&
      choice(t('Vibration'), [['on', t('On')], ['off', t('Off')]], saved.buzz ? 'on' : 'off', (value) => {
        save({ buzz: value === 'on' });
        buzz('knockout');
        again();
      }),
    choice<Quality>(t('Graphics'), [['auto', t('Automatic')], ['high', t('Pretty')], ['low', t('Quick')]], saved.quality, (quality) => {
      app.setQuality(quality);
      again();
    }),
    canFill &&
      choice(t('Full screen'), [['on', t('On')], ['off', t('Off')]], saved.fullscreen ? 'on' : 'off', (value) => {
        app.setFullscreen(value === 'on');
        again();
      }),
    choice(t('Bot level'), [['easy', t('Easy')], ['normal', t('Medium')], ['hard', t('Hard')]], saved.bots, (bots) => {
      save({ bots });
      again();
    }),
    el('h3', { text: t('How to play') }),
    el(
      'dl',
      { class: 'help' },
      ...HELP.flatMap(([key, what]) => [el('dt', { text: KEYS.includes(key) ? key : t(key as Text) }), el('dd', { text: t(what) })]),
    ),
    el('p', { class: 'tip', text: t('Bushes hide you. Stay out of trouble for three seconds and your health comes back.') }),
    iPhoneBrowser && !canFill && el('h3', { text: t('Play in full screen') }),
    iPhoneBrowser && !canFill && homeScreenHint(),
    onAndroid &&
      !inApp &&
      !previewOnly &&
      el('a', { class: 'btn green', attrs: { href: APP_DOWNLOAD } }, icon('download'), el('span', { text: t('Get the Android app') })),
    inApp &&
      el(
        'div',
        { class: 'setting tall' },
        el('span', { class: 'label', text: t('Game server (only if you have one)') }),
        el('div', { class: 'joining' }, address, button(t('Save'), { icon: 'check', tap: keep })),
      ),
  );
}
