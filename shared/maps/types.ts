// Maps are drawn with letters, so anyone can make one in a text editor.
//
//   .  floor                     1  blue team starts here
//   #  stone wall                2  red team starts here
//   =  wooden crate              P  someone starts here (every-player-for-themselves maps)
//   X  wall that never breaks    S  star fountain
//   *  bush                      O  power box
//   ~  water                     B  the football starts here
//                                G  goal that the red team defends (put it at the top)
//                                V  the safe of the red team (put it at the top)
//
// You only draw part of the map. The game copies the rest, so both sides are fair:
//   mirror: 'turn'     draw the top half including the middle row. The bottom is the
//                      same thing turned around (and 2 becomes 1).
//   mirror: 'quarter'  draw the top-left quarter. It is copied to all four corners.
//   mirror: 'none'     draw everything yourself.

import type { ModeId } from '../modes/types.ts';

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
}
