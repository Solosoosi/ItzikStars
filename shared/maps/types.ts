// Maps are drawn with letters, so anyone can make one in a text editor.
//
//   .  floor                     1  blue team starts here
//   #  stone wall                2  red team starts here
//   =  wooden crate              P  someone starts here (every-player-for-themselves maps)
//   X  wall that never breaks    S  star fountain
//   *  bush                      O  power box
//   ~  water                     B  the football starts here
//                                G  goal that the red team defends (put it at the top)
//                                K  the safe of the red team (put it at the top)
//   _  ice
//   ^ v < >  jump pads that throw you up, down, left and right
//   T U W    teleporters. Each one leads to the farthest one with the same letter
//   -  rails for a train that drives across. Only whole rows
//   |  rails for a train that drives up and down. Only whole columns
//
// You only draw part of the map. The game copies the rest, so both sides are fair:
//   mirror: 'turn'     draw the top half including the middle row. The bottom is the
//                      same thing turned around (and 2 becomes 1).
//   mirror: 'quarter'  draw the top-left quarter. It is copied to all four corners.
//   mirror: 'none'     draw everything yourself.

import type { ModeId } from '../modes/types.ts';
import type { Drawing } from './drawn.ts';

export type ThemeId = 'desert' | 'park' | 'night' | 'snow' | 'beach' | 'mall';

export interface MapSource {
  id: string;
  name: string;
  hebrew?: string;
  theme: ThemeId;
  /** Which game modes can be played here. */
  modes: ModeId[];
  mirror: 'turn' | 'quarter' | 'none';
  rows: string[];
}

export interface Point {
  x: number;
  y: number;
}

/** Throws whoever steps on it in one direction. */
export interface Pad extends Point {
  dx: number;
  dy: number;
}

/** `to` is the place of the other end in the list, `pair` the number of the pair (they have the same color). */
export interface Portal extends Point {
  to: number;
  pair: number;
}

/** Rails from one side of the map to the other. */
export interface Rail {
  /** From left to right, and not from top to bottom. */
  across: boolean;
  /** The middle of the rails: y when they go across, otherwise x. */
  at: number;
  /** 1 drives right or down, -1 left or up. 0: another way every time. */
  way: 1 | -1 | 0;
}

/** A map after it has been read and mirrored, ready to play on. */
export interface GameMap {
  id: string;
  name: string;
  hebrew?: string;
  theme: ThemeId;
  modes: ModeId[];
  width: number;
  height: number;
  tiles: number[];
  /** Starting places per team: [blue, red]. */
  teamSpawns: [Point[], Point[]];
  /** Starting places on maps without teams. */
  soloSpawns: Point[];
  boxes: Point[];
  center: Point;
  /** Goal tiles per team that defends them: [blue, red]. */
  goals: [Point[], Point[]];
  /** The safe of each team, where there is one: [blue, red]. */
  safes: [Point | null, Point | null];
  pads: Pad[];
  portals: Portal[];
  rails: Rail[];
  /** Only on maps that a player drew. */
  drawn?: Drawing;
}
