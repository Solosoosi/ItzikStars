// The first screen: your brawler in the middle, everything else around it.

import { findMode, MODES } from '../../../shared/modes/index.ts';
import type { ModeId } from '../../../shared/modes/types.ts';
import type { App } from '../app.ts';
import { canFill, isFull } from '../browser.ts';
import { brawlerName, brawlerTitle, hebrew, t } from '../lang/index.ts';
import { iPhoneBrowser } from '../phone.ts';
import { save, saved } from '../store.ts';
import { el, icon, nameOf } from './dom.ts';
import { friendsWindow } from './friends.ts';
import { button, face, GEAR_ICONS, iconButton, modeCard, nameField, windowBox } from './parts.ts';
import { freeSpot } from './party.ts';
import { homeScreenTip, settingsWindow } from './settings.ts';

export const logo = (): HTMLElement =>
  el('h1', { class: 'logo inked', attrs: { 'aria-label': 'ItzikStars', dir: 'ltr' } }, 'Itzik', el('b', { attrs: { 'aria-hidden': 'true' } }, 'St', icon('star'), 'rs'));

/** All modes. `pick` runs after one was chosen. */
export function modesWindow(app: App, pick?: (mode: ModeId) => void): HTMLElement {
  return windowBox(
    app,
    t('Choose a game mode'),
    el(
      'div',
      { class: 'mode-list' },
      ...MODES.map((mode) => {
        const card = modeCard(mode, () => {
          save({ mode: mode.id });
          app.closeWindow();
          pick?.(mode.id);
          app.refresh();
        });
        card.setAttribute('aria-pressed', String(mode.id === saved.mode));
        return card;
      }),
    ),
  );
}

export function homeScreen(app: App): HTMLElement {
  const { brawler } = app;
  const mode = findMode(saved.mode) ?? MODES[0];
  return el(
    'main',
    { class: 'home' },
    app.stand(),
    app.canGoOnline && el('div', { class: 'spots' }, ...(['left', 'right'] as const).map((side) => freeSpot(side, () => app.open(friendsWindow(app))))),
    el(
      'div',
      { class: 'corner' },
      logo(),
      el(
        'div',
        { class: 'player' },
        face(app, brawler.id),
        nameField(app),
        el('button', { class: 'wins', tap: () => app.go('stats'), attrs: { title: t('Statistics'), 'aria-label': `${t('Wins')}: ${saved.wins}. ${t('Statistics')}` } }, icon('cup'), String(saved.wins)),
      ),
    ),
    el(
      'nav',
      { class: 'ways' },
      button(t('Play with friends'), { icon: 'people', look: 'green', big: true, tap: () => app.open(friendsWindow(app)) }),
      button(t('Brawlers'), { icon: 'fist', tap: () => app.go('brawlers') }),
    ),
    el(
      'button',
      { class: 'sign', tap: () => app.go('brawlers'), attrs: { 'aria-label': `${brawlerName(brawler)}. ${t('Choose another brawler')}` } },
      nameOf(brawlerName(brawler)),
      el(
        'span',
        { class: 'under' },
        el('small', { text: brawlerTitle(brawler), attrs: { dir: 'auto' } }),
        el('span', { class: 'wears', attrs: { 'aria-hidden': 'true' } }, ...app.kitOf(brawler).gears.map((id) => icon(GEAR_ICONS[id]))),
      ),
    ),
    el(
      'div',
      { class: 'tools' },
      canFill
        ? iconButton(isFull() ? 'shrink' : 'expand', t(isFull() ? 'Leave full screen' : 'Full screen'), () => app.setFullscreen(!isFull()))
        : iPhoneBrowser && iconButton('expand', t('Full screen'), () => app.open(homeScreenTip(app))),
      el('button', {
        class: 'chip words',
        text: hebrew() ? 'EN' : 'עב',
        tap: () => app.setLanguage(hebrew() ? 'en' : 'he'),
        attrs: { 'aria-label': hebrew() ? 'English' : 'עברית', lang: hebrew() ? 'en' : 'he' },
      }),
      iconButton('chart', t('Statistics'), () => app.go('stats'), 'to-stats'),
      iconButton('gear', t('Settings'), () => app.open(settingsWindow(app))),
    ),
    el(
      'section',
      { class: 'launch' },
      modeCard(mode, () => app.open(modesWindow(app)), icon('swap', 'icon turn')),
      el(
        'div',
        { class: 'row' },
        app.canGoOnline && button(t('Against bots'), { icon: 'robot', look: 'ink', tap: () => app.playSolo(saved.mode) }),
        button(t('Play'), { look: 'sun', big: true, tap: () => (app.canGoOnline ? app.playOnline(saved.mode) : app.playSolo(saved.mode)) }),
      ),
    ),
  );
}
