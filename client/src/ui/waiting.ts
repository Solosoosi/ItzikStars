// Shown while the game connects or looks for other players.

import { findMode } from '../../../shared/modes/index.ts';
import type { App } from '../app.ts';
import { t, type Text } from '../lang/index.ts';
import { gameServer } from '../net/address.ts';
import { el, icon } from './dom.ts';
import { button, face } from './parts.ts';

/** After this many seconds it is clear that the server was asleep. */
const NAP = 4;

/** Something to read in the meantime. */
const TIPS: Text[] = [
  'Tap the red button to shoot at the closest enemy, or pull it to aim.',
  'Bushes hide you, but when you shoot, everybody sees you.',
  'Your super fills up when you hit enemies.',
  'Three seconds without a fight, and your health comes back.',
  'On the training ground you can try every brawler.',
  'A power cube makes your whole team stronger.',
  'Every brawler has two star powers and two gadgets. Try them all!',
  'Gadgets recharge by themselves. The strongest ones take a bit longer.',
];
/** Seconds for one of them. */
const READ = 5;
const firstTip = Math.floor(Math.random() * TIPS.length);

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
  const tip = el('span');
  const update = () => {
    const [big, more] = words(app);
    if (title.textContent !== big) title.textContent = big;
    if (small.textContent !== more) small.textContent = more;
    const now = t(TIPS[(firstTip + Math.floor(performance.now() / 1000 / READ)) % TIPS.length]);
    if (tip.textContent !== now) tip.textContent = now;
  };
  update();
  const timer = setInterval(() => (title.isConnected ? update() : clearInterval(timer)), 500);
  const { room } = app;
  const members = room?.members ?? [];
  const mode = findMode(room?.setup.mode ?? '');
  // The places that nobody has yet. Bots will take them.
  const places = room?.kind === 'public' && mode ? (mode.group ? mode.group.size * mode.group.teams : mode.teams ? 2 * (mode.size ?? 3) : 8) : 0;
  return el(
    'main',
    { class: 'waiting' },
    app.stand(),
    el(
      'section',
      { class: 'panel' },
      title,
      small,
      members.length > 0 && el('div', { class: 'faces' }, ...members.map((m) => face(app, m.brawler, m.skin)), ...Array.from({ length: Math.max(0, places - members.length) }, (_, n) => el('i', { vars: { n } }))),
      el('p', { class: 'hint' }, icon('star'), tip),
      button(t('Cancel'), { icon: 'close', look: 'red', tap: () => app.leave() }),
    ),
  );
}
