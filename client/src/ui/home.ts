// The first screen: your brawler, your name, and the way into a match.

import { findMode } from '../../../shared/modes/index.ts';
import type { App } from '../app.ts';
import { save, saved } from '../store.ts';
import { el, icon, nameOf } from './dom.ts';
import { friendsWindow } from './friends.ts';
import { button, iconButton, modeTiles, nameField } from './parts.ts';
import { settingsWindow } from './settings.ts';

export const logo = (): HTMLElement =>
  el('h1', { class: 'logo inked', attrs: { 'aria-label': 'ItzikStars' } }, 'Itzik', el('b', { attrs: { 'aria-hidden': 'true' } }, 'St', icon('star'), 'rs'));

export function homeScreen(app: App): HTMLElement {
  const { brawler } = app;
  return el(
    'main',
    { class: 'home' },
    logo(),
    nameField(app),
    app.stand(),
    el(
      'button',
      { class: 'sign', tap: () => app.go('brawlers'), attrs: { 'aria-label': `${brawler.name}. Choose another brawler` } },
      nameOf(brawler.name),
      icon('swap'),
    ),
    el(
      'section',
      { class: 'start' },
      modeTiles(saved.mode, (mode) => {
        save({ mode });
        app.refresh();
      }),
      el('p', { class: 'goal', text: findMode(saved.mode)?.goal ?? '' }),
      button('Play with friends', { icon: 'people', look: 'sun', big: true, tap: () => app.open(friendsWindow(app)) }),
      el(
        'div',
        { class: 'row' },
        button('Against bots', { icon: 'robot', tap: () => app.playSolo(saved.mode) }),
        button('Quick match', { icon: 'bolt', tap: () => app.playOnline(saved.mode) }),
      ),
    ),
    iconButton('gear', 'Settings', () => app.open(settingsWindow(app))),
  );
}
