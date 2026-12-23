// A room with friends (or with bots): teams, mode, map, and the start button.

import { findBrawler } from '../../../shared/brawlers/index.ts';
import { findMap, mapsFor } from '../../../shared/maps/index.ts';
import { findMode } from '../../../shared/modes/index.ts';
import type { MemberView, RoomView } from '../../../shared/protocol.ts';
import { MAX_TEAM_SIZE } from '../../../shared/room/room.ts';
import type { App } from '../app.ts';
import { brawlerName, mapName, modeGoal, t, type Text } from '../lang/index.ts';
import { el, icon, nameOf } from './dom.ts';
import { button, choice, face, iconButton, mapPicture, modeTiles } from './parts.ts';

const BOT_WORDS: [RoomView['setup']['bots'], Text][] = [
  ['off', 'No bots'],
  ['easy', 'Easy'],
  ['normal', 'Medium'],
  ['hard', 'Hard'],
];

function person(app: App, room: RoomView, member: MemberView): HTMLElement {
  const you = member.id === room.you;
  const def = findBrawler(member.brawler);
  return el(
    'li',
    { class: `seat${you ? ' you' : ''}${member.online ? '' : ' away'}` },
    face(app, member.brawler),
    el('div', {}, nameOf(member.name), el('small', { text: member.online ? (def ? brawlerName(def) : '') : t('Lost connection…'), attrs: { dir: 'auto' } })),
    room.kind === 'friends' && member.id === room.host && icon('crown', 'icon host'),
  );
}

const emptySeat = (bots: boolean): HTMLElement =>
  el('li', { class: 'seat free' }, icon(bots ? 'robot' : 'people'), el('div', { text: t(bots ? 'Bot' : 'Free') }));

/** A free seat in the other team. Tap it to sit there. */
const switchSeat = (app: App, team: number): HTMLElement =>
  el('li', {}, el('button', { class: 'seat free', tap: () => app.changeTeam(team) }, icon('swap'), t('Switch here')));

function teams(app: App, room: RoomView): HTMLElement {
  const { setup, members } = room;
  const me = members.find((m) => m.id === room.you);
  const bots = setup.bots !== 'off';
  const group = findMode(setup.mode)?.group;
  const size = group?.size ?? setup.size;
  // Your own team is always the blue one, like in the match.
  const mine = me?.team ?? 0;
  const list = (team: number) => {
    const seats = members.filter((m) => m.team === team).map((m) => person(app, room, m));
    if (team !== mine && seats.length < size && !room.playing && room.kind !== 'solo') seats.push(switchSeat(app, team));
    while (seats.length < size) seats.push(emptySeat(bots));
    return el('ul', {}, ...seats);
  };
  if (group) {
    const count = Math.max(group.teams, ...members.map((m) => m.team + 1));
    const others = Array.from({ length: count }, (_, team) => team).filter((team) => team !== mine);
    return el(
      'section',
      { class: 'teams small', attrs: { 'data-keep': 'teams' } },
      el('div', { class: 'team mine' }, el('h2', { text: t('Your team') }), list(mine)),
      ...others.map((team, i) => el('div', { class: 'team theirs' }, el('h2', { text: t('Team {n}', { n: i + 2 }) }), list(team))),
    );
  }
  return el(
    'section',
    { class: 'teams', attrs: { 'data-keep': 'teams' } },
    el('div', { class: 'team mine' }, el('h2', { text: t('Your team') }), list(mine)),
    el('div', { class: 'team theirs' }, el('h2', { text: t('Other team') }), list(1 - mine)),
  );
}

function everyone(app: App, room: RoomView): HTMLElement {
  const bots = room.setup.bots !== 'off';
  return el(
    'section',
    { class: 'teams single', attrs: { 'data-keep': 'teams' } },
    el(
      'div',
      { class: 'team all' },
      el('h2', { text: t('Everyone for themselves') }),
      el('ul', {}, ...room.members.map((m) => person(app, room, m)), bots && emptySeat(true)),
    ),
  );
}

function rules(app: App, room: RoomView): HTMLElement {
  const { setup } = room;
  const locked = room.you !== room.host || room.playing;
  const mode = findMode(setup.mode);
  const maps = mapsFor(setup.mode);
  const map = findMap(setup.map) ?? maps[0];
  const step = (by: number) => app.changeSetup({ map: maps[(maps.indexOf(map) + by + maps.length) % maps.length].id });
  const arrow = (name: 'back' | 'next', label: string, by: number) => {
    const node = iconButton(name, label, () => step(by), 'flip');
    node.disabled = locked || maps.length < 2;
    return node;
  };
  const size = (by: number) => {
    const node = iconButton(by < 0 ? 'minus' : 'plus', t(by < 0 ? 'Fewer players' : 'More players'), () => app.changeSetup({ size: setup.size + by }));
    const wanted = setup.size + by;
    node.disabled = locked || wanted < Math.max(1, Math.ceil(room.members.length / 2)) || wanted > MAX_TEAM_SIZE;
    return node;
  };
  return el(
    'section',
    { class: 'rules', attrs: { 'data-keep': 'rules' } },
    modeTiles(setup.mode, (id) => app.changeSetup({ mode: id }), locked),
    el('p', { class: 'goal', text: mode ? modeGoal(mode) : '' }),
    el(
      'div',
      { class: 'map' },
      arrow('back', t('Map before'), -1),
      el('figure', {}, mapPicture(map), el('figcaption', { text: mapName(map) })),
      arrow('next', t('Next map'), 1),
    ),
    el(
      'div',
      { class: 'details' },
      mode?.teams &&
        el(
          'div',
          { class: 'setting' },
          el('span', { class: 'label', text: t('Team size') }),
          el('div', { class: 'stepper', attrs: { dir: 'ltr' } }, size(-1), el('b', { text: setup.size }), size(1)),
        ),
      choice(t('Bots'), BOT_WORDS.map(([value, words]) => [value, t(words)]), setup.bots, (bots) => app.changeSetup({ bots }), locked),
    ),
    app.hosting && el('p', { class: 'goal runs-here', text: t('This room runs on your device. Keep the game open while you play.') }),
  );
}

export function lobbyScreen(app: App): HTMLElement {
  const { room } = app;
  if (!room) return el('main');
  const host = room.members.find((m) => m.id === room.host);
  const mine = room.you === room.host;
  const friends = room.kind === 'friends';
  const mode = findMode(room.setup.mode);
  const note = room.playing ? t('A match is running. You are in the next one!') : t('{name} starts the match', { name: host?.name ?? t('Player') });
  return el(
    'main',
    { class: 'lobby' },
    el(
      'header',
      { class: 'bar' },
      iconButton('back', t('Leave the room'), () => app.leaveRoom(), 'flip'),
      friends
        ? el('h1', { class: 'inked room-code' }, el('small', { text: t('Room') }), el('bdi', { text: room.code }))
        : el('h1', { class: 'inked', text: t('Against bots') }),
      friends && button(t('Invite'), { icon: 'share', look: 'green', tap: () => app.invite() }),
    ),
    mode?.teams || mode?.group ? teams(app, room) : everyone(app, room),
    rules(app, room),
    el(
      'footer',
      {},
      el(
        'button',
        { class: 'btn blue mine', tap: () => app.go('brawlers') },
        face(app, app.brawler.id),
        el('span', {}, nameOf(brawlerName(app.brawler)), el('small', { text: t('Change brawler') })),
      ),
      mine && !room.playing
        ? button(t('Start'), { icon: 'play', look: 'sun', big: true, tap: () => app.start() })
        : el('p', { class: 'note' }, note),
    ),
  );
}
