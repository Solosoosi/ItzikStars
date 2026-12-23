// Shown while the game connects or looks for other players.

import type { App } from '../app.ts';
import { t } from '../lang/index.ts';
import { gameServer } from '../net/address.ts';
import { el } from './dom.ts';
import { button, face } from './parts.ts';

/** After this many seconds it is clear that the server was asleep. */
const NAP = 4;

function words(app: App): [string, string] {
  const { room, linkState } = app;
  if (room?.kind === 'public') {
    const left = room.startsIn ?? 0;
    return [left > 0 ? t('Starts in {n}', { n: left }) : t('Here we go!'), t('Bots take the places that stay empty')];
  }
  if (linkState === 'lost') return [t('Connection lost'), t('Trying to get it back…')];
  if (!gameServer()) {
    if (app.searching) return [t('Looking for players…'), t('Connecting your devices')];
    if (performance.now() - app.connectingSince > NAP * 1000 && !app.hosting) {
      return [t('Looking for the room…'), t('Your friend has to keep the game open. Is the code right?')];
    }
    return [t('One moment…'), t('Connecting your devices')];
  }
  if (linkState === 'connecting' && performance.now() - app.connectingSince > NAP * 1000) {
    return [t('Waking up the server…'), t('It takes a nap when nobody plays. This can take up to a minute.')];
  }
  return [t('One moment…'), t('Connecting to the server')];
}

export function waitingScreen(app: App): HTMLElement {
  const title = el('h1', { class: 'inked', attrs: { role: 'status' } });
  const small = el('p');
  const update = () => {
    const [big, more] = words(app);
    if (title.textContent !== big) title.textContent = big;
    if (small.textContent !== more) small.textContent = more;
  };
  update();
  const timer = setInterval(() => (title.isConnected ? update() : clearInterval(timer)), 500);
  const members = app.room?.members ?? [];
  return el(
    'main',
    { class: 'waiting' },
    app.stand(),
    el(
      'section',
      { class: 'panel' },
      title,
      small,
      members.length > 0 && el('div', { class: 'faces' }, ...members.map((m) => face(app, m.brawler))),
      button(t('Cancel'), { icon: 'close', look: 'red', tap: () => app.leave() }),
    ),
  );
}
