// A room with friends (or with bots): teams, mode, map, and the start button.

import { findBrawler } from '../../../shared/brawlers/index.ts';
import { findMap, mapsFor } from '../../../shared/maps/index.ts';
import { findMode } from '../../../shared/modes/index.ts';
import type { MemberView, RoomView } from '../../../shared/protocol.ts';
import { MAX_TEAM_SIZE } from '../../../shared/room/room.ts';
import type { App } from '../app.ts';
import { el, icon, nameOf } from './dom.ts';
import { button, choice, face, iconButton, mapPicture, modeTiles } from './parts.ts';

const BOT_WORDS: [RoomView['setup']['bots'], string][] = [
  ['off', 'No bots'],
  ['easy', 'Easy'],
  ['normal', 'Normal'],
  ['hard', 'Hard'],
];

function person(app: App, room: RoomView, member: MemberView): HTMLElement {
  const you = member.id === room.you;
  return el(
    'li',
    { class: `seat${you ? ' you' : ''}${member.online ? '' : ' away'}` },
    face(app, member.brawler),
    el('div', {}, nameOf(member.name), el('small', { text: member.online ? (findBrawler(member.brawler)?.name ?? '') : 'Lost connection…', attrs: { dir: 'auto' } })),
    room.kind === 'friends' && member.id === room.host && icon('crown', 'icon host'),
  );
}

const emptySeat = (bots: boolean): HTMLElement =>
  el('li', { class: 'seat free' }, icon(bots ? 'robot' : 'people'), el('div', { text: bots ? 'Bot' : 'Free' }));

/** A free seat in the other team. Tap it to sit there. */
const switchSeat = (app: App, team: number): HTMLElement =>
  el('li', {}, el('button', { class: 'seat free', tap: () => app.changeTeam(team) }, icon('swap'), 'Switch here'));

function teams(app: App, room: RoomView): HTMLElement {
  const { setup, members } = room;
  const me = members.find((m) => m.id === room.you);
  const bots = setup.bots !== 'off';
  // Your own team is always the blue one, like in the match.
  const mine = me?.team ?? 0;
  const list = (team: number) => {
    const seats = members.filter((m) => m.team === team).map((m) => person(app, room, m));
    if (team !== mine && seats.length < setup.size && !room.playing) seats.push(switchSeat(app, team));
    while (seats.length < setup.size) seats.push(emptySeat(bots));
    return el('ul', {}, ...seats);
  };
  return el(
    'section',
    { class: 'teams', attrs: { 'data-keep': 'teams' } },
    el('div', { class: 'team mine' }, el('h2', { text: 'Your team' }), list(mine)),
    el('div', { class: 'team theirs' }, el('h2', { text: 'Other team' }), list(1 - mine)),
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
      el('h2', { text: 'Everyone for themselves' }),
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
    const node = iconButton(name, label, () => step(by));
    node.disabled = locked || maps.length < 2;
    return node;
  };
  const size = (by: number) => {
    const node = iconButton(by < 0 ? 'minus' : 'plus', by < 0 ? 'Fewer players' : 'More players', () => app.changeSetup({ size: setup.size + by }));
    const wanted = setup.size + by;
    node.disabled = locked || wanted < Math.max(1, Math.ceil(room.members.length / 2)) || wanted > MAX_TEAM_SIZE;
    return node;
  };
  return el(
    'section',
    { class: 'rules', attrs: { 'data-keep': 'rules' } },
    modeTiles(setup.mode, (id) => app.changeSetup({ mode: id }), locked),
    el('p', { class: 'goal', text: mode?.goal ?? '' }),
    el(
      'div',
      { class: 'map' },
      arrow('back', 'Map before', -1),
      el('figure', {}, mapPicture(map), el('figcaption', { text: map.name })),
      arrow('next', 'Next map', 1),
    ),
    el(
      'div',
      { class: 'details' },
      mode?.teams &&
        el(
          'div',
          { class: 'setting' },
          el('span', { class: 'label', text: 'Team size' }),
          el('div', { class: 'stepper' }, size(-1), el('b', { text: setup.size }), size(1)),
        ),
      choice('Bots', BOT_WORDS, setup.bots, (bots) => app.changeSetup({ bots }), locked),
    ),
  );
}

export function lobbyScreen(app: App): HTMLElement {
  const { room } = app;
  if (!room) return el('main');
  const host = room.members.find((m) => m.id === room.host);
  const mine = room.you === room.host;
  const friends = room.kind === 'friends';
  const note = room.playing ? 'A match is running. You are in the next one!' : `${host?.name ?? 'The host'} starts the match`;
  return el(
    'main',
    { class: 'lobby' },
    el(
      'header',
      { class: 'bar' },
      iconButton('back', 'Leave the room', () => app.leave()),
      friends
        ? el('h1', { class: 'inked room-code' }, el('small', { text: 'Room' }), room.code)
        : el('h1', { class: 'inked', text: 'Against bots' }),
      friends && button('Invite', { icon: 'share', look: 'sun', tap: () => app.invite() }),
    ),
    findMode(room.setup.mode)?.teams ? teams(app, room) : everyone(app, room),
    rules(app, room),
    el(
      'footer',
      {},
      el(
        'button',
        { class: 'btn paper mine', tap: () => app.go('brawlers') },
        face(app, app.brawler.id),
        el('span', {}, nameOf(app.brawler.name), el('small', { text: 'Change brawler' })),
      ),
      mine && !room.playing
        ? button('Start', { icon: 'play', look: 'sun', big: true, tap: () => app.start() })
        : el('p', { class: 'note', attrs: { dir: 'auto' } }, note),
    ),
  );
}
