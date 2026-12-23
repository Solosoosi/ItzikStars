// A room: the place where players gather, pick teams and start matches.
// It does not know how messages travel. The server gives it WebSockets, and a
// match against bots gives it a direct line to the same browser tab.
//
// A room of friends stays open until everybody has left. Its matches come and go:
// either it runs them itself, or, against other people, it sends its friends into a
// public room together (the arena) and waits here until they are back.

import { dummy } from '../brawlers/_dummy.ts';
import { BRAWLERS, findBrawler } from '../brawlers/index.ts';
import { TICK_RATE, ticks } from '../config.ts';
import { type Kit, randomKit } from '../kit.ts';
import { buildDrawing } from '../maps/drawn.ts';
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
/** Players per team in a match against other people, in most modes. */
export const TEAM_SIZE = 3;
const sizeOf = (mode: Setup['mode']): number => findMode(mode)?.size ?? TEAM_SIZE;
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
  here: boolean;
  /** Pressed Play. The match starts when everybody has. */
  eager: boolean;
  nextEmote: number;
}

export interface Newcomer {
  id: string;
  name: string;
  brawler: string;
  kit: Kit;
  send: (message: ServerMessage) => void;
  /** Friends who come together ask for the same team. */
  team?: number;
}

/** Finds a public room with places for this many friends, or opens one with the map they like. */
export type Matchmaker = (mode: Setup['mode'], people: number, map: string) => Room | null;

/** How many teams a mode has and how many fit in each, or null when everybody is alone. */
function teamsOf(setup: Setup, people: number): { count: number; size: number } | null {
  const mode = findMode(setup.mode);
  if (mode?.teams) return { count: 2, size: setup.size };
  if (!mode?.group) return null;
  // A room full of friends may need one more team.
  return { count: Math.max(mode.group.teams, Math.ceil(people / mode.group.size)), size: mode.group.size };
}

/** Most friends who can play this mode together against others. */
export function mostTogether(mode: Setup['mode']): number {
  const def = findMode(mode);
  return def?.teams ? sizeOf(mode) : def?.group ? Math.min(MAX_MEMBERS, def.group.size * def.group.teams) : SOLO_PLAYERS;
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
  private readonly find: Matchmaker | null;
  /** The public room where our friends play, or wait for others to play against. */
  private arena: Room | null = null;

  /** Without `find`, friends who play together meet bots. */
  constructor(options: { code: string; kind: RoomView['kind']; setup?: Partial<Setup>; random?: () => number; find?: Matchmaker }) {
    this.code = options.code;
    this.kind = options.kind;
    this.random = options.random ?? Math.random;
    this.find = options.find ?? null;
    const mode = MODES[0];
    this.setup = { mode: mode.id, map: '', size: TEAM_SIZE, bots: 'normal', against: 'others' };
    if (options.setup) this.changeSetup(options.setup);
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
    return this.match !== null || this.arena?.match != null;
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

  private get teams(): { count: number; size: number } | null {
    return teamsOf(this.setup, this.members.length);
  }

  /** The teams for friends who come together, or null when there is no room for all of them. */
  placesFor(people: number): number[] | null {
    if (this.playing || this.members.length + people > this.capacity) return null;
    const { teams } = this;
    if (!teams) return Array.from({ length: people }, () => 0);
    const free = Array.from({ length: teams.count }, (_, team) => teams.size - this.count(team));
    // Two teams: into the emptier one, so people play against people and not next to them.
    const one = teams.count === 2 ? free.indexOf(Math.max(...free)) : free.findIndex((places) => places >= people);
    if (one >= 0 && free[one] >= people) return Array.from({ length: people }, () => one);
    // Too many for one small team: they take several, side by side.
    const seats = free.flatMap((places, team) => (places === teams.size ? Array.from({ length: places }, () => team) : []));
    return findMode(this.setup.mode)?.group && seats.length >= people ? seats.slice(0, people) : null;
  }

  /** Where a new player sits: two big teams grow evenly, small teams fill up one after the other. */
  private freeTeam(): number {
    const { teams } = this;
    if (!teams || teams.count === 2) return this.count(0) <= this.count(1) ? 0 : 1;
    for (let team = 0; team < teams.count; team++) if (this.count(team) < teams.size) return team;
    return teams.count;
  }

  join(newcomer: Newcomer): void {
    this.members.push({ ...newcomer, team: newcomer.team ?? this.freeTeam(), online: true, fighter: -1, here: false, eager: false, nextEmote: 0 });
    // Whoever comes while we look for others wants to play, too.
    if (this.arena && !this.arena.playing) this.stopLooking();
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
    const member = this.member(id);
    if (!member) return;
    if (member.fighter >= 0) this.match?.setAway(member.fighter, true);
    this.arena?.leave(id);
    this.members = this.members.filter((m) => m !== member);
    if (this.host === id) this.host = (this.members.find((m) => m.online) ?? this.members[0])?.id ?? '';
    this.tellEveryone();
    this.startWhenReady();
  }

  /** Sends everybody away. */
  close(): void {
    const leaving = this.members;
    this.members = [];
    this.match = null;
    for (const m of leaving) if (m.online) m.send({ t: 'left' });
  }

  /** Someone lost their connection. Their place stays, and a bot plays for them until they are back. */
  setOffline(id: string): void {
    const member = this.member(id);
    if (!member?.online) return;
    member.online = false;
    member.eager = false;
    if (member.fighter >= 0) this.match?.setAway(member.fighter, true);
    if (this.arena?.playing) this.arena.setOffline(id);
    else this.arena?.leave(id);
    if (this.host === id) this.host = this.members.find((m) => m.online)?.id ?? id;
    this.tellEveryone();
    this.startWhenReady();
  }

  setOnline(id: string, send: Member['send']): void {
    const member = this.member(id);
    if (!member) return;
    member.online = true;
    member.send = send;
    if (this.match && member.fighter >= 0) {
      this.match.setAway(member.fighter, false);
      member.send({ t: 'match', match: this.match.viewFor(member.fighter) });
    }
    this.arena?.setOnline(id, (message) => this.hearArena(member, message));
    this.tellEveryone();
  }

  // --------------------------------------------------------------- messages

  handle(id: string, message: ClientMessage): void {
    const member = this.member(id);
    if (!member) return;
    if (this.arena?.has(id) && ['in', 'ready', 'emote', 'exit'].includes(message.t)) {
      this.arena.handle(id, message);
      if (message.t === 'exit') this.tellEveryone();
      return;
    }
    switch (message.t) {
      case 'in':
        if (this.match && member.fighter >= 0) this.match.receive(member.fighter, message.c);
        return;
      case 'ready':
        member.here = true;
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
        if (id === this.host && this.kind !== 'public' && !this.match && !this.arena) {
          this.changeSetup(message.setup);
          // Nobody ends up in another match than the one they said yes to.
          for (const m of this.members) m.eager = false;
          this.tellEveryone();
        }
        return;
      case 'play':
        // Whoever is still in the match cannot be ready for the next one.
        if (this.kind === 'public' || this.isPlaying(member)) return;
        member.eager = message.on;
        if (!message.on && this.arena && !this.arena.playing) this.stopLooking();
        this.tellEveryone();
        this.startWhenReady();
        return;
      case 'train':
        if (this.kind === 'solo') this.match?.train(message.wishes);
        return;
      case 'exit':
        this.exit(member);
        return;
      case 'kick': {
        const other = this.member(message.id);
        if (id !== this.host || this.kind !== 'friends' || !other || other === member) return;
        this.leave(other.id);
        if (other.online) other.send({ t: 'left', kicked: true });
        return;
      }
      default:
    }
  }

  private changeSetup(change: Partial<Setup>): void {
    const next = { ...this.setup, ...change };
    let mode = findMode(next.mode) ?? MODES[0];
    // The dummies have no time for guests.
    if (mode.dummies && this.kind !== 'solo') [mode] = MODES;
    next.mode = mode.id;
    // Another kind of match: as many players as it is made for, unless somebody says how many.
    if (change.size === undefined && sizeOf(mode.id) !== sizeOf(this.setup.mode)) next.size = sizeOf(mode.id);
    // Keep the map if it works for this mode. Otherwise it is a surprise.
    if (change.map !== undefined && !change.drawn) next.drawn = undefined;
    const map = next.drawn ? buildDrawing(next.drawn) : findMap(next.map);
    if (!map?.modes.includes(mode.id)) Object.assign(next, { map: '', drawn: undefined });
    next.size = Math.min(MAX_TEAM_SIZE, Math.max(1, Math.round(next.size)));
    const apart = next.against === 'friends' && this.setup.against === 'others';
    this.setup = next;
    if (apart) this.spread();
    this.makeRoomForTeams();
  }

  /** From one team to several, when friends change to playing against each other. */
  private spread(): void {
    for (const m of this.members) m.team = -1;
    for (const m of this.members) m.team = this.freeTeam();
  }

  /** Grows the teams when there are more people than places, and evens out a team that is too big. */
  private makeRoomForTeams(): void {
    if (this.kind === 'friends' && this.setup.against === 'others' && this.members.length > mostTogether(this.setup.mode)) {
      this.setup.against = 'friends';
      this.spread();
    }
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

  /** Somebody leaves the match, but not the room. */
  private exit(member: Member): void {
    const { match } = this;
    if (!match || member.fighter < 0) return;
    // Those who are out for good learn their place now. The others need not be finished for that.
    if (match.isDone(member.fighter) && !match.over) member.send({ t: 'end', results: match.resultsFor(member.fighter) });
    match.setAway(member.fighter, true);
    member.fighter = -1;
    if (this.kind === 'public') {
      this.leave(member.id);
      member.send({ t: 'left' });
    } else if (this.members.some((m) => m.fighter >= 0)) this.tellEveryone();
    // Bots need nobody to watch them.
    else this.finish();
  }

  private isPlaying(member: Member): boolean {
    return this.match ? member.fighter >= 0 : this.arena !== null && this.arena.playing && this.arena.has(member.id);
  }

  private startWhenReady(): void {
    if (this.kind === 'public' || this.match || this.arena) return;
    const here = this.members.filter((m) => m.online);
    if (here.length === 0 || here.some((m) => !m.eager)) return;
    if (this.kind === 'friends' && this.setup.against === 'others') this.playTogether();
    else this.start(this.setup);
  }

  /** All friends in one team, against whoever else wants to play right now. */
  private playTogether(): void {
    const { mode, map, drawn } = this.setup;
    const party = this.members.filter((m) => m.online);
    // Nobody else knows your own maps. There you play against bots.
    const arena = drawn ? null : (this.find?.(mode, party.length, map) ?? null);
    const places = arena?.placesFor(party.length);
    if (!arena || !places) {
      // Nobody to ask, or no place left: the bots always have time.
      for (const m of this.members) m.team = 0;
      this.setup.size = sizeOf(mode);
      this.makeRoomForTeams();
      this.start({ ...this.setup, bots: 'normal' });
      return;
    }
    this.arena = arena;
    for (const [i, m] of party.entries()) {
      const { id, name, brawler, kit } = m;
      arena.join({ id, name, brawler, kit, team: places[i], send: (message) => this.hearArena(m, message) });
    }
    this.tellEveryone();
  }

  /** The arena talks to a friend of ours. */
  private hearArena(member: Member, message: ServerMessage): void {
    // They stay in this room, whatever happens over there.
    if (message.t === 'left') return;
    if (message.t === 'room') {
      // Everybody hears the same. Once is enough.
      if (!this.playing && member === this.members.find((m) => this.arena?.has(m.id))) this.tellEveryone();
      return;
    }
    if (member.online) member.send(message);
    if (message.t !== 'match') return;
    member.eager = false;
    if (!this.members.some((m) => m.eager && this.arena?.has(m.id))) this.tellEveryone();
  }

  private stopLooking(): void {
    const { arena } = this;
    this.arena = null;
    for (const m of this.members) arena?.leave(m.id);
  }

  private start(setup: Setup): void {
    const mode = findMode(setup.mode);
    if (!mode || this.members.length === 0) return;
    const map = setup.drawn ? buildDrawing(setup.drawn) : (findMap(setup.map) ?? this.pick(mapsFor(mode.id)));

    // Whoever lost the connection just now also gets a place. A bot plays there until they are back.
    const seats: Seat[] = this.members.map((m, i) => {
      m.fighter = i;
      m.here = m.eager = false;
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
    const { bots } = setup;
    const teams = teamsOf(setup, this.members.length);
    const count = (team: number) => seats.filter((s) => s.team === team).length;
    if (mode.dummies) {
      for (const [i] of mode.dummies.entries()) seats.push({ name: `Dummy ${i + 1}`, brawler: dummy.id, team: 1, bot: true });
    } else if (teams) {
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
    if (this.arena && !this.members.some((m) => this.arena?.has(m.id))) {
      // The match over there is over, or everybody came back early.
      this.arena = null;
      this.tellEveryone();
      this.startWhenReady();
    }
    if (!this.match) {
      if (this.startsAt >= 0) {
        if (this.clock >= this.startsAt) {
          this.startsAt = -1;
          this.start(this.setup);
        } else if (this.clock % TICK_RATE === 0) this.tellEveryone();
      }
      return;
    }

    if (this.clock < this.holdUntil) {
      if (this.members.some((m) => m.online && m.fighter >= 0 && !m.here)) return;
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

  /** Back to the room. Public rooms are over after one match. */
  private finish(): void {
    this.match = null;
    for (const m of this.members) m.fighter = -1;
    if (this.kind === 'public') {
      this.close();
      return;
    }
    this.tellEveryone();
    this.startWhenReady();
  }

  // ---------------------------------------------------------------- helpers

  private member(id: string): Member | undefined {
    return this.members.find((m) => m.id === id);
  }

  has(id: string): boolean {
    return this.member(id) !== undefined;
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
    const { arena } = this;
    const looking = arena && !arena.playing ? arena : null;
    const startsAt = looking ? looking.startsAt : this.startsAt;
    const now = looking ? looking.clock : this.clock;
    for (const member of this.members) {
      if (!member.online) continue;
      const room: RoomView = {
        code: this.code,
        kind: this.kind,
        playing: this.playing,
        you: member.id,
        host: this.host,
        setup: this.setup,
        members: this.members.map((m) => ({ id: m.id, name: m.name, brawler: m.brawler, team: m.team, online: m.online, ready: m.eager, playing: this.isPlaying(m), ...(m.kit.skin > 0 && { skin: m.kit.skin }) })),
        ...(startsAt >= 0 && { startsIn: Math.max(0, Math.ceil((startsAt - now) / TICK_RATE)) }),
        ...(looking && { found: [looking.members.length, looking.capacity] as [number, number] }),
      };
      member.send({ t: 'room', room });
    }
  }
}
