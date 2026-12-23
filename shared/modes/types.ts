import type { Fighter, Fire } from '../sim/fighter.ts';
import type { Point } from '../maps/types.ts';
import type { World } from '../sim/world.ts';

export type ModeId = 'starGrab' | 'football' | 'knockout' | 'starGrab5' | 'football5' | 'knockout5' | 'safe' | 'hill' | 'showdown' | 'duos' | 'trios' | 'training';

/** What a wooden person on the training ground does all day. */
export type DummyKind = 'stand' | 'walk';

/** What you want on the training ground. */
export interface Practice {
  /** The super is always ready. */
  super: boolean;
  /** The dummies shoot back. */
  fight: boolean;
}

/** What the scoreboard at the top of the screen shows. Sent to players when it changes. */
export interface ModeState {
  /** Seconds left, or -1 when there is no clock. */
  time: number;
  /** Points of [blue, red]. In a match without two sides: [players or small teams still in, how many there were at the start]. */
  score: [number, number];
  /** The score that wins, for the scoreboard. */
  target?: number;
  /** Seconds left on a winning countdown, and which team it belongs to. */
  countdown?: { team: number; seconds: number };
  /** The scores are percent: what is left of the safes, or how much of the time is done. */
  percent?: true;
  /** The circle in the middle that somebody has to hold. `team`: who has it, -1 for nobody, 2 when they fight for it. */
  zone?: { radius: number; team: number };
  /** The area that is still safe: left, top, right, bottom. */
  safe?: [number, number, number, number];
}

export interface ModeResult {
  /** The winning team, or -1 for a draw. Without teams every player is their own team. */
  winner: number;
  /** Final place of every fighter id (1 is best), for modes without teams. */
  places?: Record<number, number>;
}

/** The rules of one running match. */
export interface ModeRules {
  /** Runs once per game step. */
  step(): void;
  onKnockout?(victim: Fighter, by: Fighter | null): void;
  state(): ModeState;
  /** Set as soon as the match is decided. */
  result: ModeResult | null;
  /** The final places of those who are already out, while the others go on. */
  places?: Record<number, number>;
  /** Where a computer player should go. */
  objective(fighter: Fighter): Objective | null;
  /** How close an enemy has to be before computer players go after them. Default 11 tiles. */
  fightRange?(): number;
  /** How brave computer players are right now: 1 is normal, 0.5 only fights when twice as strong. */
  nerve?(fighter: Fighter): number;
  /** False where the storm is, or will be soon. `margin` keeps some more tiles away from it. */
  isSafe?(x: number, y: number, margin: number): boolean;

  /** Only on the training ground. */
  wishes?: Practice;

  // Only for modes with a ball:
  ball?: Ball;
  /** The fighter with the ball pressed attack or super. */
  kick?(fighter: Fighter, fire: Fire): void;
  /** Something made the fighter lose the ball. */
  dropBall?(fighter: Fighter): void;
}

export interface Objective extends Point {
  /**
   * How much it matters to a computer player:
   *   'idle'       go there when there is nobody to fight
   *   'important'  do this instead of chasing enemies
   *   'critical'   do this even when almost knocked out
   */
  rank: 'idle' | 'important' | 'critical';
  /** Being this close is enough, in tiles. Leave out to go to the very spot. */
  within?: number;
}

export interface Ball {
  x: number;
  y: number;
  /** The fighter running with it, or -1. */
  holder: number;
}

export interface ModeDef {
  id: ModeId;
  name: string;
  /** One line that tells a new player how to win. */
  goal: string;
  hebrew: { name: string; goal: string };
  /** Two teams, or everyone for themselves. */
  teams: boolean;
  /** Players in each of the two teams. Default 3. */
  size?: number;
  /**
   * Many small teams instead of everyone for themselves: how many play in each, how many teams there
   * are, and after how many seconds you are `back` while somebody of your team is still in.
   */
  group?: { size: number; teams: number; back: number };
  /** Seconds until a knocked out player is back. `null` means they are out. */
  respawn: number | null;
  /** The training ground: you against wooden people, in the order in which they stand on the map. */
  dummies?: DummyKind[];
  create(world: World): ModeRules;
}
