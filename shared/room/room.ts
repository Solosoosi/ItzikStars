// A room: the place where players gather, pick teams and start matches.
// It does not know how messages travel. The server gives it WebSockets, and a
// match against bots gives it a direct line to the same browser tab.

import { BRAWLERS, findBrawler } from '../brawlers/index.ts';
import { TICK_RATE, ticks } from '../config.ts';
import { type Kit, randomKit } from '../kit.ts';
import { findMap, mapsFor } from '../maps/index.ts';
import { findMode, MODES } from '../modes/index.ts';
import {
  type ClientMessage,
  EMOTES,
  type RoomView,
  type ServerMessage,
  type Setup,
} from '../protocol.ts';
import { Match, type Seat } from './match.ts';

export const MAX_TEAM_SIZE = 5;
/** Most people in one room. */
export const MAX_MEMBERS = 10;
/** Players in a match without teams, once bots have filled it up. */
const SOLO_PLAYERS = 8;
/** How long a public room waits for more people. */
const PUBLIC_WAIT = 7;
/** Slow phones need a while to draw the arena. The countdown waits this long for them, and no longer. */
const LOADING = 10;
/** How long the arena stays visible behind the "Victory!" sign. */
const CURTAIN = 3;
/** When only bots are left in the match, it is decided quickly after this many seconds. */
const LONELY = 3;
/** Game steps per normal step during such a quick finish. */
const RUSH = 40;
const EMOTE_PAUSE = ticks(1.5);

const BOT_NAMES = [
  'Beepo', 'Noodle', 'Captain Lag', 'Tofu', 'Sir Dodge', 'Waffle', 'Turbo', 'Pickle', 'Bolt', 'Biscuit', 'Mango',
  'Zigzag', 'Nugget', 'Pixel', 'Peanut', 'Chili',
];

interface Member {
  id: string;
  name: string;
  brawler: string;
  kit: Kit;
  team: number;
  online: boolean;
  send: (message: ServerMessage) => void;
  /** Their fighter in the running match, or -1. */
  fighter: number;
  /** Has the arena on the screen. */
  ready: boolean;
  nextEmote: number;
}

export interface Newcomer {
  id: string;
  name: string;
  brawler: string;
  kit: Kit;
  send: (message: ServerMessage) => void;
}

export class Room {
  readonly code: string;
  readonly kind: RoomView['kind'];
  private setup: Setup;
  private members: Member[] = [];
  private host = '';
  private match: Match | null = null;
  private curtain = 0;
  /** Until then the match waits for everybody's screen. */
  private holdUntil = 0;
  /** Counts game steps, for the waiting time and emotes. */
  private clock = 0;
  private startsAt = -1;
  /** For how many steps nobody in this room has been part of the match. */
  private lonely = 0;
  private readonly random: () => number;

  constructor(options: { code: string; kind: RoomView['kind']; setup?: Partial<Setup>; random?: () => number }) {
    this.code = options.code;
    this.kind = options.kind;
    this.random = options.random ?? Math.random;
    const mode = MODES[0];
    this.setup = { mode: mode.id, map: mapsFor(mode.id)[0].id, size: 3, bots: 'normal' };
    if (options.setup) this.changeSetup(options.setup);
    if (this.kind === 'public') this.setup.map = this.pick(mapsFor(this.setup.mode)).id;
  }

  // ---------------------------------------------------------------- members

  get empty(): boolean {
    return this.members.length === 0;
  }

  /** Nobody is connected any more. */
  get deserted(): boolean {
    return this.members.every((m) => !m.online);
  }

  get playing(): boolean {
    return this.match !== null;
  }

  get mode(): Setup['mode'] {
    return this.setup.mode;
  }

  get capacity(): number {
    if (this.kind === 'solo') return 1;
    if (this.kind !== 'public') return MAX_MEMBERS;
    const { teams } = this;
    return teams ? Math.min(MAX_MEMBERS, teams.count * teams.size) : SOLO_PLAYERS;
  }

  get full(): boolean {
    return this.members.length >= this.capacity;
  }

  /** How many teams this mode has and how many fit in each, or null when everybody is alone. */
  private get teams(): { count: number; size: number } | null {
    const mode = findMode(this.setup.mode);
    if (mode?.teams) return { count: 2, size: this.setup.size };
    if (!mode?.group) return null;
    // A room full of friends may need one more team.
    return { count: Math.max(mode.group.teams, Math.ceil(this.members.length / mode.group.size)), size: mode.group.size };
  }

  /** Where a new player sits: two big teams grow evenly, small teams fill up one after the other. */
  private freeTeam(): number {
    const { teams } = this;
    if (!teams || teams.count === 2) return this.count(0) <= this.count(1) ? 0 : 1;
    for (let team = 0; team < teams.count; team++) if (this.count(team) < teams.size) return team;
    return teams.count;
  }

  join(newcomer: Newcomer): void {
    this.members.push({ ...newcomer, team: this.freeTeam(), online: true, fighter: -1, ready: false, nextEmote: 0 });
    if (!this.host) this.host = newcomer.id;
    this.makeRoomForTeams();
    if (this.kind === 'public') {
      // Give others a moment to join. A full room starts right away.
      if (this.startsAt < 0) this.startsAt = this.clock + ticks(PUBLIC_WAIT);
      if (this.full) this.startsAt = Math.min(this.startsAt, this.clock + ticks(1.5));
    }
    this.tellEveryone();
  }

  leave(id: string): void {
    const member = this.find(id);
    if (!member) return;
    if (member.fighter >= 0) this.match?.setAway(member.fighter, true);
    this.members = this.members.filter((m) => m !== member);
    if (this.host === id) this.host = (this.members.find((m) => m.online) ?? this.members[0])?.id ?? '';
    this.tellEveryone();
  }

  /** Someone lost their connection. Their place stays, and a bot plays for them until they are back. */
  setOffline(id: string): void {
    const member = this.find(id);
    if (!member?.online) return;
    member.online = false;
    if (member.fighter >= 0) this.match?.setAway(member.fighter, true);
    if (this.host === id) this.host = this.members.find((m) => m.online)?.id ?? id;
    this.tellEveryone();
  }

  setOnline(id: string, send: Member['send']): void {
    const member = this.find(id);
    if (!member) return;
    member.online = true;
    member.send = send;
    if (this.match && member.fighter >= 0) {
      this.match.setAway(member.fighter, false);
      member.send({ t: 'match', match: this.match.viewFor(member.fighter) });
    }
    this.tellEveryone();
  }

  // --------------------------------------------------------------- messages

  handle(id: string, message: ClientMessage): void {
    const member = this.find(id);
    if (!member) return;
    switch (message.t) {
      case 'in':
        if (this.match && member.fighter >= 0) this.match.receive(member.fighter, message.c);
        return;
      case 'ready':
        member.ready = true;
        return;
      case 'emote':
        if (this.match && member.fighter >= 0 && message.e < EMOTES.length && this.clock >= member.nextEmote) {
          member.nextEmote = this.clock + EMOTE_PAUSE;
          this.match.emote(member.fighter, message.e);
        }
        return;
      case 'me':
        if (message.name) member.name = message.name;
        if (message.brawler && findBrawler(message.brawler)) member.brawler = message.brawler;
        if (message.kit) member.kit = message.kit;
        if (message.team !== undefined && message.team !== member.team && message.team < (this.teams?.count ?? 2) && this.count(message.team) < (this.teams?.size ?? this.setup.size)) {
          member.team = message.team;
        }
        this.tellEveryone();
        return;
      case 'setup':
        if (id === this.host && this.kind !== 'public' && !this.match) {
          this.changeSetup(message.setup);
          this.tellEveryone();
        }
        return;
      case 'start':
        if (id === this.host && this.kind !== 'public' && !this.match) this.start();
        return;
      default:
    }
  }

  private changeSetup(change: Partial<Setup>): void {
    const next = { ...this.setup, ...change };
    const mode = findMode(next.mode) ?? MODES[0];
    next.mode = mode.id;
    // Keep the map if it works for this mode, otherwise take one that does.
    if (!findMap(next.map)?.modes.includes(mode.id)) next.map = mapsFor(mode.id)[0].id;
    next.size = Math.min(MAX_TEAM_SIZE, Math.max(1, Math.round(next.size)));
    this.setup = next;
    this.makeRoomForTeams();
  }

  /** Grows the teams when there are more people than places, and evens out a team that is too big. */
  private makeRoomForTeams(): void {
    if (findMode(this.setup.mode)?.teams) this.setup.size = Math.max(this.setup.size, Math.ceil(this.members.length / 2));
    const { teams } = this;
    if (!teams) return;
    for (const member of this.members) {
      // Whoever came first keeps their place.
      const before = this.members.slice(0, this.members.indexOf(member)).filter((m) => m.team === member.team).length;
      if (member.team < teams.count && before < teams.size) continue;
      member.team = -1;
      member.team = this.freeTeam();
    }
  }

  // ------------------------------------------------------------------ match

  private start(): void {
    const mode = findMode(this.setup.mode);
    const map = findMap(this.setup.map);
    if (!mode || !map || this.members.length === 0) return;

    // Whoever lost the connection just now also gets a place. A bot plays there until they are back.
    const seats: Seat[] = this.members.map((m, i) => {
      m.fighter = i;
      m.ready = false;
      return { name: m.name, brawler: m.brawler, kit: m.kit, team: m.team, bot: false };
    });
    const names = this.shuffle(BOT_NAMES);
    const addBot = (team: number) => {
      const taken = seats.filter((s) => s.team === team).map((s) => s.brawler);
      const fresh = BRAWLERS.filter((b) => !taken.includes(b.id));
      seats.push({
        name: names[seats.length % names.length],
        brawler: this.pick(fresh.length ? fresh : BRAWLERS).id,
        kit: randomKit(this.random),
        team,
        bot: true,
      });
    };
    const { bots } = this.setup;
    const { teams } = this;
    const count = (team: number) => seats.filter((s) => s.team === team).length;
    if (teams) {
      for (let team = 0; team < teams.count; team++) {
        // Even with bots turned off, nobody plays against an empty team.
        const wanted = bots !== 'off' ? teams.size : team < 2 ? Math.max(1, count(team)) : count(team);
        while (count(team) < wanted) addBot(team);
      }
    } else {
      const wanted = bots === 'off' ? Math.max(2, seats.length) : Math.max(SOLO_PLAYERS, seats.length);
      while (seats.length < wanted) addBot(-1);
    }

    this.match = new Match({
      mode,
      map,
      seats,
      level: bots === 'off' ? 'normal' : bots,
      seed: Math.floor(this.random() * 2 ** 31),
    });
    this.curtain = 0;
    this.lonely = 0;
    this.holdUntil = this.clock + ticks(LOADING);
    this.tellEveryone();
    for (const m of this.members) {
      if (m.online) m.send({ t: 'match', match: this.match.viewFor(m.fighter) });
      else this.match.setAway(m.fighter, true);
    }
  }

  /** Moves the room forward by one game step. */
  step(): void {
    this.clock++;
    if (!this.match) {
      if (this.startsAt >= 0) {
        if (this.clock >= this.startsAt) {
          this.startsAt = -1;
          this.start();
        } else if (this.clock % TICK_RATE === 0) this.tellEveryone();
      }
      return;
    }

    if (this.clock < this.holdUntil) {
      if (this.members.some((m) => m.online && m.fighter >= 0 && !m.ready)) return;
      this.holdUntil = 0;
    }
    const { match } = this;
    const wasOver = match.over;
    match.step();
    this.lonely = this.members.some((m) => m.fighter >= 0 && !match.isOut(m.fighter)) ? 0 : this.lonely + 1;
    if (!wasOver && this.lonely > ticks(LONELY)) {
      for (let i = 0; i < RUSH && !match.over; i++) match.step();
    } else {
      for (const m of this.members) {
        if (m.online && m.fighter >= 0) m.send(match.snapshotFor(m.fighter));
      }
    }
    if (!match.over) return;
    if (!wasOver) {
      this.curtain = this.clock + ticks(CURTAIN);
      for (const m of this.members) {
        if (m.online && m.fighter >= 0) m.send({ t: 'end', results: match.resultsFor(m.fighter) });
      }
    } else if (this.clock >= this.curtain) this.finish();
  }

  /** Back to the lobby. Public rooms are over after one match. */
  private finish(): void {
    this.match = null;
    for (const m of this.members) m.fighter = -1;
    if (this.kind === 'public') {
      const leaving = this.members;
      this.members = [];
      for (const m of leaving) if (m.online) m.send({ t: 'left' });
      return;
    }
    this.tellEveryone();
  }

  // ---------------------------------------------------------------- helpers

  private find(id: string): Member | undefined {
    return this.members.find((m) => m.id === id);
  }

  has(id: string): boolean {
    return this.find(id) !== undefined;
  }

  private count(team: number): number {
    return this.members.filter((m) => m.team === team).length;
  }

  private pick<T>(list: T[]): T {
    return list[Math.floor(this.random() * list.length)];
  }

  private shuffle<T>(list: T[]): T[] {
    return [...list]
      .map((value) => ({ value, order: this.random() }))
      .sort((a, b) => a.order - b.order)
      .map(({ value }) => value);
  }

  private tellEveryone(): void {
    for (const member of this.members) {
      if (!member.online) continue;
      const room: RoomView = {
        code: this.code,
        kind: this.kind,
        playing: this.playing,
        you: member.id,
        host: this.host,
        setup: this.setup,
        members: this.members.map(({ id, name, brawler, team, online }) => ({ id, name, brawler, team, online })),
        ...(this.startsAt >= 0 && { startsIn: Math.max(0, Math.ceil((this.startsAt - this.clock) / TICK_RATE)) }),
      };
      member.send({ t: 'room', room });
    }
  }
}
