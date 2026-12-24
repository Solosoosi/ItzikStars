// You and your friends next to each other, ready to play together against others.
// This room stays open: after every match all of you stand here again.

import { findBrawler } from '../../../shared/brawlers/index.ts';
import { findMode, MODES } from '../../../shared/modes/index.ts';
import type { MemberView, RoomView, Setup } from '../../../shared/protocol.ts';
import { mostTogether } from '../../../shared/room/room.ts';
import type { App } from '../app.ts';
import { adopt, isBookFull, isKept } from '../drawings.ts';
import { brawlerName, t } from '../lang/index.ts';
import { el, icon, nameOf } from './dom.ts';
import { placeOf } from './matches.ts';
import { button, choice, face, iconButton, matchCard } from './parts.ts';

/** You and two friends fit on the stage. With more, the room shows a list. */
export const ON_STAGE = 3;

type Side = 'middle' | 'left' | 'right';

/** Nothing about the match can change now: somebody plays, or we are looking for others. */
export const isBusy = (room: RoomView): boolean => room.playing || room.found !== undefined;

/** A place next to your brawler where nobody stands yet. */
export const freeSpot = (side: Side, tap: () => void): HTMLElement =>
  el('button', { class: `spot free ${side}`, tap, attrs: { 'aria-label': t('Invite friends') } }, el('i', {}, icon('plus')), el('span', { text: t('Invite') }));

/** What somebody in the room is doing. */
export function stateOf(member: MemberView): HTMLElement {
  if (!member.online) return el('small', { class: 'state', text: t('Lost connection…') });
  if (member.playing) return el('small', { class: 'state', text: t('In the match') });
  return el('small', { class: `state${member.ready ? ' ready' : ''}` }, member.ready && icon('check'), t(member.ready ? 'Ready' : 'Not ready'));
}

/** Only for the leader: sends somebody away. */
export const kickButton = (app: App, room: RoomView, member: MemberView): HTMLElement | false =>
  room.kind === 'friends' &&
  room.you === room.host &&
  member.id !== room.you &&
  el('button', { class: 'kick', tap: () => app.askToKick(member), attrs: { 'aria-label': t('Send {name} away', { name: member.name }) } }, icon('close'));

/** The friends who already want the next match, for the page with the results. */
export function eagerFriends(app: App, room: RoomView): HTMLElement | false {
  const eager = room.members.filter((m) => m.ready && m.id !== room.you);
  return eager.length > 0 && el('div', { class: 'eager' }, ...eager.slice(0, 5).map((m) => face(app, m.brawler, m.skin)), el('span', { text: t('Ready') }));
}

/** Together against other people, or against each other. */
export function sidesChoice(app: App, room: RoomView): HTMLElement {
  const pick = (against: Setup['against']) => {
    const most = mostTogether(room.setup.mode);
    if (against === 'others' && room.members.length > most) app.toast(t('Only {n} can play together in this mode.', { n: most }), 'bad');
    else app.changeSetup({ against });
  };
  const words: [Setup['against'], string][] = [['others', t('Together')], ['friends', t('Against each other')]];
  const node = choice(t('How you play'), words, room.setup.against, pick, room.you !== room.host || isBusy(room));
  node.classList.add('sides');
  return node;
}

/** A light for everybody in the room. It turns green when they are ready. */
const everybody = (room: RoomView): HTMLElement =>
  el('span', { class: 'lights', attrs: { 'aria-hidden': 'true' } }, ...room.members.map((m) => el('i', { class: m.ready ? 'on' : m.playing ? 'busy' : '' })));

/** The big button, and what everybody waits for. */
export function launchPad(app: App, room: RoomView): HTMLElement {
  const me = room.members.find((m) => m.id === room.you);
  const others = room.members.filter((m) => m !== me && m.online);
  const names = (list: MemberView[]) => list.map((m) => m.name).join(', ');
  const note = (text: string) => el('p', { class: 'note', attrs: { role: 'status', dir: 'auto' } }, others.length > 0 && everybody(room), el('span', { text }));
  const pad = (...parts: (HTMLElement | false)[]) => el('div', { class: 'pad' }, ...parts);

  if (room.found) {
    const [people, places] = room.found;
    return pad(
      el(
        'div',
        { class: 'looking', attrs: { role: 'status' } },
        el('b', { text: t('Looking for players…') }),
        el('span', { class: 'dots', attrs: { 'aria-hidden': 'true' } }, ...Array.from({ length: places }, (_, i) => el('i', { class: i < people ? 'on' : '' }))),
        el('small', { text: room.startsIn ? t('Starts in {n}', { n: room.startsIn }) : t('Here we go!') }),
      ),
      button(t('Cancel'), { icon: 'close', look: 'red', big: true, tap: () => app.wait() }),
    );
  }
  const playing = others.filter((m) => m.playing);
  const waiting = others.filter((m) => !m.ready && !m.playing);
  if (me?.ready) {
    return pad(
      note(playing.length ? t('Still in the match: {name}', { name: names(playing) }) : t('Waiting for {name}…', { name: names(waiting) })),
      button(t('Not ready'), { icon: 'close', look: 'ink', big: true, tap: () => app.wait() }),
    );
  }
  const eager = others.filter((m) => m.ready);
  return pad(
    playing.length > 0
      ? note(t('Still in the match: {name}', { name: names(playing) }))
      : eager.length > 0 && note(t(waiting.length ? '{n} of {all} are ready' : 'Everybody waits for you!', { n: eager.length, all: others.length + 1 })),
    others.length || room.playing
      ? button(t('Ready!'), { icon: 'check', look: 'sun', big: true, tap: () => app.start() })
      : button(t('Play'), { look: 'sun', big: true, tap: () => app.start() }),
  );
}

export function roomBar(app: App, room: RoomView, middle: HTMLElement | false = false): HTMLElement {
  const friends = room.kind === 'friends';
  return el(
    'header',
    { class: 'bar' },
    iconButton('back', t('Leave the room'), () => app.leaveRoom(), 'flip'),
    friends
      ? el(
          'button',
          { class: 'room-code', tap: () => app.copyCode(), attrs: { 'aria-label': `${t('Room')} ${room.code}. ${t('Copy the code')}` } },
          el('small', { text: t('Room') }),
          el('b', { class: 'inked' }, el('bdi', { text: room.code })),
          icon('copy'),
        )
      : el('h1', { class: 'inked', text: t('Against bots') }),
    middle,
    friends && button(t('Invite'), { icon: 'share', look: 'green', tap: () => app.invite() }),
  );
}

function sign(app: App, room: RoomView, member: MemberView, side: Side): HTMLElement {
  const def = findBrawler(member.brawler);
  return el(
    'li',
    { class: `spot ${side}${member.online ? '' : ' away'}${member.ready && room.members.length > 1 ? ' set' : ''}` },
    el('div', { class: 'who' }, member.id === room.host && room.members.length > 1 && icon('crown', 'icon host'), nameOf(member.name), kickButton(app, room, member)),
    def && el('small', { class: 'as', text: brawlerName(def), attrs: { dir: 'auto' } }),
    room.members.length > 1 && stateOf(member),
  );
}

/** What is different when somebody in the room drew the map. */
export function ownMapWords(app: App, { setup: { drawn, against }, you, host }: RoomView): (HTMLElement | false)[] {
  if (!drawn) return [];
  return [
    against === 'others' && el('p', { class: 'goal runs-here', text: t('On drawn maps you play against bots.') }),
    you !== host &&
      !isKept(drawn) &&
      button(t('Keep this map'), {
        icon: 'download',
        look: 'ink',
        tap: () => {
          if (isBookFull()) return app.toast(t('You have a lot of maps. Delete one first.'), 'bad');
          adopt(drawn);
          app.toast(t('Now it is yours, too.'), 'good');
          app.refresh();
        },
      }),
  ];
}

export function partyScreen(app: App, room: RoomView): HTMLElement {
  const me = room.members.find((m) => m.id === room.you);
  const others = room.members.filter((m) => m !== me);
  const locked = room.you !== room.host || isBusy(room);
  const mode = findMode(room.setup.mode) ?? MODES[0];
  const card = matchCard(mode, placeOf(mode.id, room.setup.map, room.setup.drawn), () => app.go('matches'), !locked && icon('swap', 'icon turn'));
  card.disabled = locked;
  const places = (['left', 'right'] as const).map((side, i) => {
    if (others[i]) return sign(app, room, others[i], side);
    // A full team has no free place.
    return mostTogether(mode.id) > i + 1 && el('li', {}, freeSpot(side, () => app.invite()));
  });
  return el(
    'main',
    { class: 'lobby party' },
    roomBar(app, room),
    app.stand(),
    el('ul', { class: 'spots' }, me && sign(app, room, me, 'middle'), ...places),
    el(
      'section',
      { class: 'ways' },
      sidesChoice(app, room),
      button(t('Change brawler'), { icon: 'fist', tap: () => app.go('brawlers') }),
      ...ownMapWords(app, room),
      app.hosting && el('p', { class: 'goal runs-here', text: t('This room runs on your device. Keep the game open while you play.') }),
    ),
    el('section', { class: 'launch' }, card, launchPad(app, room)),
  );
}
