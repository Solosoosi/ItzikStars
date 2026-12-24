import type { Ability, BrawlerDef, DashAbility, HitEffects, Perk } from '../brawlers/types.ts';
import { GADGET_USES, HIT_RADIUS, MAX_AMMO, SPEEDS } from '../config.ts';
import { type Kit, perksOf, withKit } from '../kit.ts';
import type { Unit } from './world.ts';

/** 0 is the normal attack, 1 is the super, 4 is the gadget. */
export type Slot = 0 | 1 | 4;

/** The super, or 6 and 7 for the other supers of somebody who never knows which one comes. */
export type SuperPart = 1 | 6 | 7;

/** An ability of a brawler: attack, one of the supers, gadget, or 3 for the attack that takes turns with the first one. */
export type Part = Slot | SuperPart | 3;

export const isSuper = (part: number): part is SuperPart => part === 1 || part === 6 || part === 7;

export function abilityOf(def: BrawlerDef, part: Part | 2): Ability {
  if (part === 0) return def.attack;
  if (part === 3) return def.secondAttack ?? def.attack;
  if (part === 4) return def.gadget ?? def.attack;
  return (part >= 6 && def.otherSupers?.[part - 6]) || def.super;
}

/** Everything a brawler can do. */
export const abilitiesOf = (def: BrawlerDef): Ability[] =>
  [def.attack, def.secondAttack, def.super, ...(def.otherSupers ?? []), def.gadget].filter((ability) => ability !== undefined);

export const gadgetUses = (def: BrawlerDef): number => (def.gadget ? (def.gadget.uses ?? GADGET_USES) : 0);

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
      /** null: a jump pad threw them. */
      ability: DashAbility | null;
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

/** What the perks add up to right now, as shares: 0.2 is 20% more. */
export interface Edge {
  damage: number;
  speed: number;
  reload: number;
  charge: number;
  healing: number;
  /** Shares that do NOT get through: 0.2 is 20% less damage, or 20% less slowing and pushing. */
  armor: number;
  tough: number;
}

const NO_EDGE: Edge = { damage: 0, speed: 0, reload: 0, charge: 0, healing: 0, armor: 0, tough: 0 };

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
  /** How many attacks there can be. */
  readonly magazine: number;
  /** How full the super is, 0 to 1. */
  charge: number;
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
  /** Hidden everywhere until then, not only in bushes. */
  unseenUntil: number;
  immuneUntil: number;
  stunUntil: number;
  slow: { share: number; until: number } | null;
  haste: { share: number; until: number } | null;
  guard: { share: number; until: number } | null;
  /** Hits harder and attacks faster. Both are shares: 0.3 is 30% more. */
  pump: { damage: number; rate: number; until: number } | null;
  burn: { perHit: number; next: number; hits: number; by: Fighter | null; poison?: boolean; smoke?: boolean } | null;
  /** The attack that comes next, for those who have two. */
  next: 0 | 3;
  /** The super that comes next, for those who have more than one. */
  upcoming: SuperPart;
  /** No super and no gadget until then. */
  hackedUntil: number;
  /** How many times the gadget still works in this match, how many times it did, and the step from which it works again. */
  gadgets: number;
  gadgetsUsed: number;
  gadgetAt: number;
  /** Walks on top of walls until then. */
  climbUntil: number;
  /** Keeps a last bit of health until then, whatever happens. */
  standsUntil: number;
  /** Where they were a moment ago, the oldest first. Only for those who can go back there. */
  past: { x: number; y: number; hp: number }[];
  /** Shoots twice as many bullets until then. */
  doubleUntil: number;
  /** On a scooter or a snowboard. `hit` says when each enemy can be run over again. */
  ride: { damage?: number; effects?: HitEffects; as?: 'cargo ship' | 'snowboard' | 'dribble' | 'tractor'; slot: Part; until: number; hit: Map<number, number> } | null;
  /** `next` is the step of the next beat. */
  dance: { every: number; damage: number; radius: number; effects?: HitEffects; slot: Part; until: number; next: number } | null;
  motion: Motion | null;
  /** Speed in tiles per second. Only ice remembers it. */
  vx: number;
  vy: number;
  /** Came out of a teleporter and still stands on it. */
  ported: boolean;
  /** A train cannot hit them again before this step. */
  runOver: number;
  /** Who they are after, and since when. Computer players help their team with that. */
  foe: { unit: Unit; at: number } | null;
  lastHurt: number;
  lastAttack: number;
  nextRegen: number;

  /** From the star power and the blue add-ons. */
  readonly perks: Perk[];
  edge: Edge;
  /** The blue health, and how much of it there can be. */
  shield: number;
  maxShield: number;
  /** From this step on, the next hit misses again. */
  nextDodge: number;
  /** Already had the sandwich in this life. */
  snacked: boolean;

  stats: FighterStats;
}

export function createFighter(id: number, name: string, plain: BrawlerDef, team: number, bot: boolean, kit?: Kit): Fighter {
  const def = kit ? withKit(plain, kit) : plain;
  const perks = kit ? perksOf(plain, kit) : [];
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
    ammo: def.ammo ?? MAX_AMMO,
    magazine: def.ammo ?? MAX_AMMO,
    charge: 0,
    power: 0,
    carry: 0,
    hasBall: false,
    busyUntil: 0,
    queued: null,
    revealedUntil: 0,
    unseenUntil: 0,
    immuneUntil: 0,
    stunUntil: 0,
    slow: null,
    haste: null,
    guard: null,
    pump: null,
    burn: null,
    next: 0,
    upcoming: 1,
    hackedUntil: 0,
    gadgets: gadgetUses(def),
    gadgetsUsed: 0,
    gadgetAt: 0,
    climbUntil: 0,
    standsUntil: 0,
    past: [],
    doubleUntil: 0,
    ride: null,
    dance: null,
    motion: null,
    vx: 0,
    vy: 0,
    ported: false,
    runOver: 0,
    foe: null,
    lastHurt: -9999,
    lastAttack: -9999,
    nextRegen: 0,
    perks,
    edge: { ...NO_EDGE },
    shield: 0,
    maxShield: perks.reduce((sum, { shield }) => sum + (shield?.hp ?? 0), 0),
    nextDodge: 0,
    snacked: false,
    stats: { knockouts: 0, deaths: 0, damage: 0, healing: 0 },
  };
}

/** Works out what the perks do in this step. */
export function sharpen(f: Fighter, inBush: boolean, guarded: boolean): void {
  if (f.perks.length === 0) return;
  const { edge } = f;
  Object.assign(edge, NO_EDGE);
  const health = f.hp / f.maxHp;
  /** Two of these together never add up to everything. */
  const shelter = (percent: number) => {
    edge.armor = 1 - (1 - edge.armor) * (1 - percent / 100);
  };
  for (const { healing, reload, charge, armor, tough, bush, low, guards } of f.perks) {
    edge.healing += (healing ?? 0) / 100;
    edge.reload += (reload ?? 0) / 100;
    edge.charge += (charge ?? 0) / 100;
    edge.tough = Math.max(edge.tough, (tough ?? 0) / 100);
    if (armor) shelter(armor);
    if (guards && guarded) shelter(guards.armor);
    if (bush?.speed && inBush) edge.speed += bush.speed / 100;
    if (low && health * 100 < low.below) {
      edge.damage += (low.damage ?? 0) / 100;
      edge.reload += (low.reload ?? 0) / 100;
      edge.speed += (low.speed ?? 0) / 100;
      if (low.armor) shelter(low.armor);
    }
  }
}

/** Walking speed right now, in tiles per second. */
export function walkingSpeed(f: Fighter, tick: number): number {
  let speed: number = SPEEDS[f.def.speed] * (1 + f.edge.speed);
  if (f.haste && f.haste.until > tick) speed *= 1 + f.haste.share;
  if (f.slow && f.slow.until > tick) speed *= 1 - f.slow.share;
  return speed;
}

export const isStunned = (f: Fighter, tick: number): boolean => f.stunUntil > tick;

/** False while something else is moving or holding the fighter. */
export const canWalk = (f: Fighter, tick: number): boolean => f.alive && !f.motion && !isStunned(f, tick);

/** On top of the walls instead of between them. */
export const isClimbing = (f: Fighter, tick: number): boolean => f.climbUntil > tick;

/** The super and the gadget do not work right now. */
export const isHacked = (f: Fighter, tick: number): boolean => f.hackedUntil > tick;

/** Nobody can hit a fighter who is in the air. */
export const isAirborne = (f: Fighter): boolean => f.motion?.kind === 'jump';
