// The messages between the game on your screen and the server.
// Matches against bots use the same messages, only without a network in between.

import type { ModeId, ModeState, Practice } from './modes/types.ts';
import type { Kit } from './kit.ts';
import type { Drawing } from './maps/drawn.ts';
import type { BotLevel } from './sim/bots.ts';
import type { GameEvent, PickupKind, Source } from './sim/events.ts';
import type { Part, Slot, SuperPart } from './sim/fighter.ts';

// ------------------------------------------------------------ player → server

/** [seq, move], or [seq, move, slot, angle × 10, distance × 100] */
export type WireCommand = [number, number] | [number, number, Slot, number, number];

export type BotSetting = BotLevel | 'off';

export interface Setup {
  mode: ModeId;
  /** Empty: another one every time. */
  map: string;
  /** The map itself, when somebody in the room drew it. */
  drawn?: Drawing;
  /** Players per team. */
  size: number;
  /** Computer players for the empty places. */
  bots: BotSetting;
  /** Friends play together against other people, or against each other. */
  against: 'others' | 'friends';
}

export type ClientMessage =
  /** First message on every connection. The token is a secret that lets you come back after losing signal. */
  | { t: 'hello'; v: number; token: string; name: string; brawler: string; kit: Kit }
  /** `map` counts when nobody waits yet. */
  | { t: 'quick'; mode: ModeId; map?: string }
  | { t: 'create'; setup?: Partial<Setup> }
  | { t: 'join'; code: string }
  | { t: 'leave' }
  | { t: 'me'; name?: string; brawler?: string; kit?: Kit; team?: number }
  | { t: 'setup'; setup: Partial<Setup> }
  /** Ready for a match, or not any more. It starts when everybody in the room is. */
  | { t: 'play'; on: boolean }
  /** Out of the match and back to the room, which stays open. */
  | { t: 'exit' }
  /** The leader of the room sends somebody away. */
  | { t: 'kick'; id: string }
  /** The arena is on the screen, so the countdown may begin. */
  | { t: 'ready' }
  | { t: 'in'; c: WireCommand[] }
  | { t: 'emote'; e: number }
  /** Something else about the training ground, which never needs a network. */
  | { t: 'train'; wishes: Partial<Practice> }
  | { t: 'ping'; at: number };

// ------------------------------------------------------------ server → player

export interface MemberView {
  id: string;
  name: string;
  brawler: string;
  team: number;
  online: boolean;
  /** Pressed Play and waits for the others. */
  ready: boolean;
  /** Is in the match that runs right now. */
  playing: boolean;
  /** Which outfit they wear. Missing is the normal one. */
  skin?: number;
}

export interface RoomView {
  code: string;
  /** Friends join with a code, public rooms fill up with anyone, solo is just you. */
  kind: 'friends' | 'public' | 'solo';
  playing: boolean;
  you: string;
  host: string;
  setup: Setup;
  members: MemberView[];
  /** Public rooms start by themselves after this many seconds. */
  startsIn?: number;
  /** A room of friends is looking for others to play against. So many are there already, out of so many. */
  found?: [people: number, places: number];
}

export interface PlayerView {
  id: number;
  name: string;
  brawler: string;
  /** Which star power they chose. It changes what you see, such as the number of bullets. */
  star: 0 | 1;
  /** Which of the two gadgets they chose. */
  gadget: 0 | 1;
  /** Which outfit they wear. Missing is the normal one. */
  skin?: number;
  team: number;
  bot: boolean;
}

export interface MatchView {
  mode: ModeId;
  map: string;
  /** The map itself, when somebody in the room drew it. */
  drawn?: Drawing;
  /** Your fighter. */
  you: number;
  tick: number;
  /** The step at which everyone may move. */
  begins: number;
  players: PlayerView[];
  /** Tiles that are already destroyed. */
  broken: number[];
}

/** Short on/off facts about a fighter, packed into one number. */
export const Flag = {
  Alive: 1,
  Immune: 2,
  Stunned: 4,
  Slowed: 8,
  Hasted: 16,
  Guarded: 32,
  Burning: 64,
  /** Standing in a bush where enemies cannot see them. */
  Hidden: 128,
  SuperReady: 256,
  HasBall: 512,
  /** On a scooter. */
  Riding: 1024,
  /** Hits harder and attacks faster. */
  Pumped: 2048,
  /** Has somebody in their arms. */
  Hugging: 4096,
  /** Cannot use a super or a gadget right now. */
  Hacked: 8192,
  /** The next attack is the second one. */
  Second: 16384,
  /** Green and bubbling, instead of burning. */
  Poisoned: 32768,
  Dancing: 65536,
  /** Grey and full of smoke, instead of burning. */
  Smoked: 131072,
  /** Nobody on the other team sees them, thanks to a super. */
  Unseen: 262144,
  /** Walks on top of the walls. */
  Climbing: 524288,
  /** Cannot be knocked out right now. */
  Standing: 1048576,
} as const;

/** [id, x × 100, y × 100, facing, health, full health, flags, stars, power-ups, blue shield] */
export type WireFighter = [number, number, number, number, number, number, number, number, number, number];
/** [id, kind (0 box, 1 helper, 2 house, 3 safe, 4 a block of a wall), team, x × 100, y × 100, health, full health, facing, owner, which ability of the owner] */
export type WireStructure = [number, 0 | 1 | 2 | 3 | 4, number, number, number, number, number, number, number, Part];
/** [id, kind, x × 100, y × 100, from x × 100, from y × 100] */
export type WirePickup = [number, PickupKind, number, number, number, number];
/** [id, owner, source, x × 100, y × 100, step at which it is gone] */
export type WirePool = [number, number, Source, number, number, number];
/** [ammo × 100, super × 100, speed × 1000, can walk, step of return or -1, steps without super and gadget, on ice the speed × 1000 to the right and down,
 * gadgets left, steps until the gadget works again, steps left on top of the walls, the super that comes next] */
export type WireSelf = [number, number, number, 0 | 1, number, number, number, number, number, number, number, SuperPart];

export interface Snapshot {
  t: 's';
  /** Step number. */
  k: number;
  /** The last of your commands that is already part of this. */
  a: number;
  /** The fighters you can see. */
  f: WireFighter[];
  me: WireSelf;
  e?: GameEvent[];
  // These are only sent when they changed.
  s?: WireStructure[];
  p?: WirePickup[];
  z?: WirePool[];
  b?: [number, number, number];
  m?: ModeState;
}

export interface ResultRow extends PlayerView {
  /** Final place in modes without teams. 0 while they are still playing. */
  place: number;
  knockouts: number;
  deaths: number;
  damage: number;
  healing: number;
}

export interface MatchResults {
  mode: ModeId;
  /** The winning team, or -1 for a draw. */
  winner: number;
  you: number;
  rows: ResultRow[];
  /** The fighter who did the most. */
  best: number;
}

export type ErrorCode = 'old-version' | 'no-room' | 'room-full' | 'server-full' | 'bad-message';

export type ServerMessage =
  /** `build` changes with every new version of the website, so old pages know they should reload. */
  | { t: 'welcome'; v: number; build?: string }
  | { t: 'room'; room: RoomView }
  /** You are not in a room any more. */
  | { t: 'left'; kicked?: true }
  | { t: 'match'; match: MatchView }
  | Snapshot
  | { t: 'end'; results: MatchResults }
  | { t: 'error'; code: ErrorCode }
  | { t: 'pong'; at: number };

export const EMOTES = ['😂', '😎', '😡', '😭', '👍', '🔥'];

/** Room codes are only digits. Easy to say out loud and to type, whatever keyboard you have. */
export const CODE_LENGTH = 4;
