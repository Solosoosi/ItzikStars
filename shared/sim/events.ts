import type { Part } from './fighter.ts';

/** Which part of a brawler something belongs to: one of their abilities (see `Part`), or 2 for the super's helper. */
export type Source = Part | 2;

/**
 * Things that happened during a game step. Players' screens turn them into
 * animations, sounds and numbers.
 */
export type GameEvent =
  /** A fighter used an ability. */
  | { t: 'fire'; id: number; slot: Part; a: number }
  /** A punch landed or missed. One per hit of a combo. */
  | { t: 'swing'; id: number; slot: Part; a: number }
  /** A bullet started flying. `by` is the fighter whose ability it is. `bit`: a piece of a bigger one that broke.
   * `c` and `r`: it flies in a curve of `c` degrees and lands `r` tiles away. */
  | { t: 'shot'; id: number; by: number; src: Source; x: number; y: number; a: number; bit?: 1; c?: number; r?: number }
  /** A bullet turned around here and flies back to whoever shot it. */
  | { t: 'back'; id: number; x: number; y: number }
  /** Something bouncy splashed on somebody here and flies on. */
  | { t: 'splat'; id: number; x: number; y: number }
  /** A bullet stopped before the end of its range. */
  | { t: 'gone'; id: number; x: number; y: number }
  /** Something was thrown and lands after `n` steps. */
  | { t: 'lob'; id: number; by: number; src: Source; x: number; y: number; tx: number; ty: number; n: number }
  | { t: 'boom'; by: number; src: Source; x: number; y: number; r: number }
  /** A fighter jumps and lands after `n` steps. `pad`: a jump pad threw them. */
  | { t: 'jump'; id: number; tx: number; ty: number; n: number; pad?: 1 }
  /** A fighter went into a teleporter at one place and came out at the other. `own`: no teleporter, but their gadget. */
  | { t: 'port'; id: number; x: number; y: number; tx: number; ty: number; own?: 1 }
  /** Somebody who jumped after an enemy made up their mind: they come down here after `n` steps. */
  | { t: 'land'; id: number; x: number; y: number; n: number }
  | { t: 'buff'; id: number; slot: Part; n?: number }
  /** Nobody in the other teams can use a super or a gadget for a while. */
  | { t: 'hack'; id: number }
  /** `struck`: something really hit them. Without it, it is fire, poison, a puddle or the storm. */
  | { t: 'hit'; id: number; n: number; by: number; struck?: 1 }
  | { t: 'heal'; id: number; n: number }
  /** `train`: it was the train. */
  | { t: 'ko'; id: number; by: number; train?: 1 }
  | { t: 'spawn'; id: number }
  | { t: 'pick'; id: number; k: PickupKind }
  /** A wall, crate or bush was destroyed. `i` is its place in the tile list. */
  | { t: 'break'; i: number }
  | { t: 'kick'; id: number }
  | { t: 'goal'; team: number; by: number }
  | { t: 'emote'; id: number; e: number }
  /** A star power or an add-on did something: a hit missed, a snack was eaten, or the blue shield broke or came back. */
  | { t: 'perk'; id: number; k: 'dodge' | 'snack' | 'crack' | 'shield' };

export type PickupKind = 'star' | 'power';
