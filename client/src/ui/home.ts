// The first screen: your brawler in the middle, everything else around it.

import { BRAWLERS, findBrawler } from '../../../shared/brawlers/index.ts';
import { findMode, MODES } from '../../../shared/modes/index.ts';
import type { App } from '../app.ts';
import { canFill, isFull } from '../browser.ts';
import { brawlerName, brawlerTitle, hebrew, t } from '../lang/index.ts';
import { iPhoneBrowser } from '../phone.ts';
import { saved } from '../store.ts';
import { el, icon, nameOf } from './dom.ts';
import { friendsWindow } from './friends.ts';
import { placeOf } from './matches.ts';
import { button, face, GEAR_ICONS, iconButton, matchCard, nameField, nextOutfit, short } from './parts.ts';
import { freeSpot } from './party.ts';
import { homeScreenTip, settingsWindow } from './settings.ts';

export const logo = (): HTMLElement =>
  el('h1', { class: 'logo inked', attrs: { 'aria-label': 'ItzikStars', dir: 'ltr' } }, 'Itzik', el('b', { attrs: { 'aria-hidden': 'true' } }, 'St', icon('star'), 'rs'));

/** Three others for the button to all brawlers. Every day somebody else. */
function crew(you: string): string[] {
  const others = BRAWLERS.map((b) => b.id).filter((id) => id !== you);
  const first = (Math.floor(Date.now() / 86_400_000) * 3) % others.length;
  return [0, 1, 2].map((i) => others[(first + i) % others.length]);
}

/** How far it is to the next outfit of your brawler. */
function outfitBar(app: App): HTMLElement {
  const next = nextOutfit(app.brawler.id);
  const words = next ? `${t('Next outfit')}: ${next.wins}/${next.needed}` : t('You have every outfit');
  return el(
    'button',
    { class: `outfit-bar${next ? '' : ' full'}`, vars: { share: next?.share.toFixed(2) ?? 1 }, tap: () => app.go('brawlers'), attrs: { title: words, 'aria-label': words } },
    icon(next ? 'shirt' : 'crown'),
    el('i', {}, el('bdi', { text: next ? `${next.wins}/${next.needed}` : '' })),
  );
}

export function homeScreen(app: App): HTMLElement {
  const { brawler } = app;
  const mode = findMode(saved.mode) ?? MODES[0];
  return el(
    'main',
    { class: 'home' },
    logo(),
    app.stand(),
    app.canGoOnline && el('div', { class: 'spots' }, ...(['left', 'right'] as const).map((side) => freeSpot(side, () => app.open(friendsWindow(app))))),
    el(
      'div',
      { class: 'corner' },
      el(
        'div',
        { class: 'player', vars: { card: app.dressed().color } },
        face(app, brawler.id, app.kitOf(brawler).skin),
        el('div', { class: 'about-you' }, el('label', { class: 'named' }, nameField(app), icon('pencil')), outfitBar(app)),
      ),
      el('button', { class: 'wins', tap: () => app.go('stats'), attrs: { title: t('Statistics'), 'aria-label': `${t('Wins')}: ${saved.wins}. ${t('Statistics')}` } }, icon('cup'), el('b', { class: 'inked', text: short(saved.wins) })),
    ),
    el(
      'nav',
      { class: 'ways' },
      button(t('Play with friends'), { icon: 'people', look: 'green', big: true, tap: () => app.open(friendsWindow(app)) }),
      el(
        'div',
        { class: 'tiles-row' },
        el(
          'button',
          { class: 'btn blue tile-btn', tap: () => app.go('brawlers') },
          el('span', { class: 'crew icon', attrs: { 'aria-hidden': 'true' } }, ...crew(brawler.id).map((id) => face(app, id, app.kitOf(findBrawler(id) ?? brawler).skin))),
          el('span', { text: t('Brawlers') }),
        ),
        el('button', { class: 'btn ink tile-btn', tap: () => app.train() }, icon('target'), el('span', { text: t('Training') })),
      ),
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
      matchCard(mode, placeOf(mode.id, app.wishFor(mode.id)), () => app.go('matches'), icon('swap', 'icon turn')),
      el(
        'div',
        { class: 'row go' },
        app.canGoOnline && button(t('Against bots'), { icon: 'robot', look: 'ink', tap: () => app.playSolo(saved.mode) }),
        button(t('Play'), { look: 'sun', big: true, tap: () => (app.canGoOnline ? app.playOnline(saved.mode) : app.playSolo(saved.mode)) }),
      ),
    ),
  );
}
