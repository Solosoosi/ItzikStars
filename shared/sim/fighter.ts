import type { Ability, BrawlerDef, DashAbility, HitEffects } from '../brawlers/types.ts';
import { HIT_RADIUS, MAX_AMMO, SPEEDS } from '../config.ts';

/** 0 is the normal attack, 1 is the super. */
export type Slot = 0 | 1;

/** An ability of a brawler: attack, super, or 3 for the attack that takes turns with the first one. */
export type Part = Slot | 3;

export const abilityOf = (def: BrawlerDef, part: Part | 2): Ability => (part === 0 ? def.attack : part === 3 ? (def.secondAttack ?? def.attack) : def.super);

export interface Fire {
  slot: Slot;
  /** Heading in degrees. */
  angle: number;
  /** How far away the aimed spot is, in tiles. Only throws, jumps and summons use it. */
  distance: number;
}

/** What a player does during one game step. */
export interface Command {
  /** Counts up, so the player's screen knows which commands the server has seen. */
  seq: number;
  /** Walking direction in whole degrees, or -1 to stand still. */
  move: number;
  fire?: Fire;
  /** Uses the gadget in this direction, in degrees. */
  gadget?: number;
}

/** Movement that the player does not control. */
export type Motion =
  | { kind: 'push'; dx: number; dy: number; until: number }
  | { kind: 'dash'; dx: number; dy: number; until: number; ability: DashAbility; slot: Part; hit: Set<number> }
  | { kind: 'hug'; target: Fighter; until: number; next: number; left: number; ability: DashAbility; slot: Part }
  | {
      kind: 'jump';
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      start: number;
      until: number;
      ability: DashAbility;
      slot: Part;
      /** Whoever this jump follows until shortly before it comes down. */
      prey: Fighter | null;
      /** How many more jumps come after this one, and where the player steers them (-1: nowhere). */
      hops: number;
      steer: number;
    };

export interface FighterStats {
  knockouts: number;
  deaths: number;
  damage: number;
  healing: number;
}

/** One brawler in a match, played by a person or by the computer. */
export interface Fighter {
  kind: 'fighter';
  id: number;
  name: string;
  def: BrawlerDef;
  team: number;
  bot: boolean;

  x: number;
  y: number;
  radius: number;
  /** Looking direction in degrees. */
  facing: number;

  hp: number;
  maxHp: number;
  alive: boolean;
  /** Step at which this fighter comes back, or -1. */
  respawnAt: number;

  /** 0 to 3. Fills up slowly, so it is not a whole number. */
  ammo: number;
  /** How full the super is, 0 to 1. */
  charge: number;
  /** How many times the gadget still works. */
  gadgets: number;
  /** Power-ups collected. Each one adds health and damage. */
  power: number;
  /** Stars carried. */
  carry: number;
  /** True while running with the football. */
  hasBall: boolean;

  /** Everything below is a game step number unless it says otherwise. */
  busyUntil: number;
  queued: (Fire & { until: number }) | null;
  revealedUntil: number;
  immuneUntil: number;
  stunUntil: number;
  slow: { share: number; until: number } | null;
  haste: { share: number; until: number } | null;
  guard: { share: number; until: number } | null;
  /** Hits harder and attacks faster. Both are shares: 0.3 is 30% more. */
  pump: { damage: number; rate: number; until: number } | null;
  burn: { perHit: number; next: number; hits: number; by: Fighter | null } | null;
  /** The attack that comes next, for those who have two. */
  next: 0 | 3;
  /** No super and no gadget until then. */
  hackedUntil: number;
  /** Walks on top of walls until then. */
  climbUntil: number;
  /** On a scooter. `hit` says when each enemy can be run over again. */
  ride: { damage: number; effects?: HitEffects; slot: Part; until: number; hit: Map<number, number> } | null;
  motion: Motion | null;
  lastHurt: number;
  lastAttack: number;
  nextRegen: number;

  stats: FighterStats;
}

export function createFighter(id: number, name: string, def: BrawlerDef, team: number, bot: boolean): Fighter {
  return {
    kind: 'fighter',
    id,
    name,
    def,
    team,
    bot,
    x: 0,
    y: 0,
    radius: HIT_RADIUS * (def.size ?? 1),
    facing: 0,
    hp: def.hp,
    maxHp: def.hp,
    alive: false,
    respawnAt: -1,
    ammo: MAX_AMMO,
    charge: 0,
    gadgets: def.gadget?.uses ?? 0,
    power: 0,
    carry: 0,
    hasBall: false,
    busyUntil: 0,
    queued: null,
    revealedUntil: 0,
    immuneUntil: 0,
    stunUntil: 0,
    slow: null,
    haste: null,
    guard: null,
    pump: null,
    burn: null,
    next: 0,
    hackedUntil: 0,
    climbUntil: 0,
    ride: null,
    motion: null,
    lastHurt: -9999,
    lastAttack: -9999,
    nextRegen: 0,
    stats: { knockouts: 0, deaths: 0, damage: 0, healing: 0 },
  };
}

/** Walking speed right now, in tiles per second. */
export function walkingSpeed(f: Fighter, tick: number): number {
  let speed: number = SPEEDS[f.def.speed];
  if (f.haste && f.haste.until > tick) speed *= 1 + f.haste.share;
  if (f.slow && f.slow.until > tick) speed *= 1 - f.slow.share;
  return speed;
}

export const isStunned = (f: Fighter, tick: number): boolean => f.stunUntil > tick;

export const isClimbing = (f: Fighter, tick: number): boolean => f.climbUntil > tick;

/** False while something else is moving or holding the fighter. */
export const canWalk = (f: Fighter, tick: number): boolean => f.alive && !f.motion && !isStunned(f, tick);

/** Supers and gadgets do not work right now. */
export const isHacked = (f: Fighter, tick: number): boolean => f.hackedUntil > tick;

/** Nobody can hit a fighter who is in the air. */
export const isAirborne = (f: Fighter): boolean => f.motion?.kind === 'jump';
