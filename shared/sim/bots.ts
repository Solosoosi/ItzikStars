// Computer players. They see what a player would see (no peeking into bushes),
// find their way around walls, and leave the "what should I do here" question to
// the game mode's `objective`.

import type { Ability } from '../brawlers/types.ts';
import { BODY_RADIUS, ticks } from '../config.ts';
import { distance, headingTo, toRad, wrapDeg } from '../math.ts';
import type { Command, Fighter, Fire } from './fighter.ts';
import { abilityOf, canWalk, isClimbing, isHacked, walkingSpeed } from './fighter.ts';
import { blocksWalking, type Grid } from './grid.ts';
import type { Unit, World } from './world.ts';

export type BotLevel = 'easy' | 'normal' | 'hard';

interface Skill {
  /** How far off the aim can be, in degrees. */
  aimError: number;
  /** Seconds between shots, on top of what the brawler needs. */
  pause: [number, number];
  /** How much of the target's movement it predicts, 0 to 1. */
  lead: number;
  /** Seconds before it notices something new. */
  reaction: number;
}

const SKILLS: Record<BotLevel, Skill> = {
  easy: { aimError: 22, pause: [1.2, 2.6], lead: 0, reaction: 0.7 },
  normal: { aimError: 14, pause: [0.6, 1.6], lead: 0.4, reaction: 0.4 },
  hard: { aimError: 5, pause: [0.1, 0.6], lead: 0.9, reaction: 0.15 },
};

export class Bot {
  private readonly world: World;
  readonly fighter: Fighter;
  private readonly skill: Skill;
  private seq = 0;
  private nextThink = 0;
  private nextShot = 0;
  private strafe = 1;
  private nextStrafe = 0;
  private target: Unit | null = null;
  private goal: { x: number; y: number } | null = null;
  private wayTo: Float32Array | null = null;
  private wayToTile = -1;
  private retreating = false;
  private lastX = 0;
  private lastY = 0;
  private stuckFor = 0;

  constructor(world: World, fighter: Fighter, level: BotLevel) {
    this.world = world;
    this.fighter = fighter;
    this.skill = SKILLS[level];
    // Spread the thinking out, so not every bot plans in the same step.
    this.nextThink = fighter.id * 2;
  }

  /** What the bot does this step. */
  think(): Command {
    const { world, fighter: f } = this;
    const command: Command = { seq: ++this.seq, move: -1 };
    if (!f.alive || world.tick < world.frozenUntil) return command;

    if (world.tick >= this.nextThink || (this.target && !this.target.alive)) {
      this.nextThink = world.tick + ticks(this.skill.reaction) + Math.floor(world.random() * 6);
      this.plan();
    }
    command.fire = this.attack();
    command.gadget = this.gadget();
    if (canWalk(f, world.tick)) command.move = this.walk();
    return command;
  }

  // ---------------------------------------------------------------- planning

  private plan(): void {
    const { world, fighter: f } = this;
    this.target = this.pickTarget();
    const objective = world.rules.objective(f);

    const health = f.hp / f.maxHp;
    if (health < 0.35) this.retreating = true;
    if (health > 0.7) this.retreating = false;

    const enemy = this.target?.kind === 'fighter' ? this.target : null;
    const away = enemy ? distance(f.x, f.y, enemy.x, enemy.y) : Infinity;
    if (objective?.rank === 'critical') this.goal = objective;
    else if (this.retreating && enemy && away < 9) this.goal = this.awayFrom(enemy);
    else if (objective?.rank === 'important') this.goal = objective;
    else if (away < this.fightRange()) this.goal = null; // fight: `walk` keeps the right distance
    else this.goal = objective;
  }

  private fightRange(): number {
    return this.world.rules.fightRange?.() ?? 11;
  }

  private pickTarget(): Unit | null {
    const { world, fighter: f } = this;
    let best: Unit | null = null;
    let bestScore = Infinity;
    const care = this.fightRange() + 2;
    for (const unit of world.enemiesOf(f.team)) {
      if (unit.kind === 'fighter' && !world.isVisible(f.team, unit)) continue;
      const away = distance(f.x, f.y, unit.x, unit.y);
      if (away > care) continue;
      let score = away + (unit.hp / unit.maxHp) * 3;
      if (unit.kind === 'box') score += 6;
      if (unit.kind === 'helper' || unit.kind === 'house') score += 2;
      if (unit.kind === 'fighter' && unit.hasBall) score -= 5;
      if (unit === this.target) score -= 1.5; // do not keep changing your mind
      if (score < bestScore) {
        best = unit;
        bestScore = score;
      }
    }
    return best;
  }

  private awayFrom(enemy: Unit): { x: number; y: number } {
    const { world, fighter: f } = this;
    const away = toRad(headingTo(enemy.x, enemy.y, f.x, f.y));
    const x = f.x + Math.cos(away) * 5;
    const y = f.y + Math.sin(away) * 5;
    return world.grid.nearestFit(
      Math.min(world.grid.width - 1, Math.max(1, x)),
      Math.min(world.grid.height - 1, Math.max(1, y)),
      BODY_RADIUS,
    );
  }

  // ----------------------------------------------------------------- walking

  /** The direction to use the gadget in, or nothing. */
  private gadget(): number | undefined {
    const { world, fighter: f, target } = this;
    const { gadget } = f.def;
    if (!gadget || f.gadgets < 1 || f.hasBall || isHacked(f, world.tick) || isClimbing(f, world.tick) || target?.kind !== 'fighter') return undefined;
    const away = distance(f.x, f.y, target.x, target.y);
    const toward = headingTo(f.x, f.y, target.x, target.y);
    const strong = f.hp > f.maxHp * 0.5;
    if (gadget.kind === 'climb') {
      // Over the wall, straight to an enemy on the other side.
      return strong && away > 2.5 && away < 6 && !world.grid.clearShot(f.x, f.y, target.x, target.y) ? toward : undefined;
    }
    // Away from somebody who is winning, or next to somebody who is losing.
    if (f.hp < f.maxHp * 0.3 && away < 4) return wrapDeg(toward + 180);
    return strong && target.hp < target.maxHp * 0.4 && away > gadget.tiles && away < gadget.tiles + 3 ? toward : undefined;
  }

  private walk(): number {
    const { world, fighter: f } = this;
    if (f.ride && this.target) return this.headingAlongPath(this.target.x, this.target.y);
    if (isClimbing(f, world.tick) && this.target) return Math.round(headingTo(f.x, f.y, this.target.x, this.target.y)) % 360;
    this.checkStuck();
    if (this.goal) {
      if (distance(f.x, f.y, this.goal.x, this.goal.y) < 0.35) return -1;
      return this.headingAlongPath(this.goal.x, this.goal.y);
    }
    if (!this.target) return -1;

    const { target } = this;
    const away = distance(f.x, f.y, target.x, target.y);
    const attack = abilityOf(f.def, f.next);
    const reach = bestDistance(attack);
    const clear = world.grid.clearShot(f.x, f.y, target.x, target.y);
    if (away > reach || (!clear && attack.kind !== 'throw')) return this.headingAlongPath(target.x, target.y);

    // Close enough: step sideways to be hard to hit, and back off when too close.
    if (world.tick >= this.nextStrafe) {
      this.strafe = world.random() < 0.5 ? 1 : -1;
      this.nextStrafe = world.tick + ticks(0.5 + world.random() * 0.9);
    }
    const toward = headingTo(f.x, f.y, target.x, target.y);
    const turn = away < reach * 0.6 ? 135 : away > reach * 0.85 ? 50 : 90;
    const heading = wrapDeg(toward + turn * this.strafe);
    const step = 0.8;
    const x = f.x + Math.cos(toRad(heading)) * step;
    const y = f.y + Math.sin(toRad(heading)) * step;
    if (!world.grid.fits(x, y, BODY_RADIUS)) this.strafe *= -1;
    return Math.round(heading) % 360;
  }

  /** Walking against something? Then forget the shortcut and follow the path tile by tile. */
  private checkStuck(): void {
    const { fighter: f } = this;
    const moved = distance(f.x, f.y, this.lastX, this.lastY);
    this.lastX = f.x;
    this.lastY = f.y;
    this.stuckFor = moved < walkingSpeed(f, this.world.tick) / 90 ? this.stuckFor + 1 : 0;
  }

  private headingAlongPath(goalX: number, goalY: number): number {
    const { fighter: f, world } = this;
    const { grid } = world;
    // The goal can be inside something, like a crate. Then go right next to it.
    const { x, y } = blocksWalking(grid.tileAt(goalX, goalY)) ? grid.nearestFit(goalX, goalY, BODY_RADIUS) : { x: goalX, y: goalY };
    if (this.stuckFor < 6 && grid.clearWalk(f.x, f.y, x, y, BODY_RADIUS)) {
      return Math.round(headingTo(f.x, f.y, x, y)) % 360;
    }
    const goalTile = Math.floor(y) * grid.width + Math.floor(x);
    if (!this.wayTo || this.wayToTile !== goalTile || world.tick % 45 === f.id) {
      this.wayTo = distancesTo(grid, goalTile);
      this.wayToTile = goalTile;
    }
    // Follow the falling numbers for a few tiles, then walk to the farthest one in a straight line.
    let column = Math.floor(f.x);
    let row = Math.floor(f.y);
    let aim = { x: column + 0.5, y: row + 0.5 };
    for (let i = 0; i < 6; i++) {
      const next = downhill(grid, this.wayTo, column, row);
      if (!next) break;
      column = next.column;
      row = next.row;
      const spot = { x: column + 0.5, y: row + 0.5 };
      if (i > 0 && !grid.clearWalk(f.x, f.y, spot.x, spot.y, BODY_RADIUS)) break;
      aim = spot;
      if (this.stuckFor >= 6) break;
    }
    return Math.round(headingTo(f.x, f.y, aim.x, aim.y)) % 360;
  }

  // --------------------------------------------------------------- attacking

  private attack(): Fire | undefined {
    const { world, fighter: f, target } = this;
    if (world.tick < this.nextShot || f.busyUntil > world.tick || f.motion) return undefined;
    if (f.hasBall) return this.kick();
    if (!target?.alive) return undefined;
    if (target.kind === 'fighter' && !world.isVisible(f.team, target)) return undefined;

    if (f.charge >= 1 && target.kind === 'fighter' && !isHacked(f, world.tick)) {
      const fire = this.aimAt(target, f.def.super, 1);
      if (fire) return this.shootNow(fire);
    }
    // Keep one shot for emergencies, unless the enemy is close.
    const away = distance(f.x, f.y, target.x, target.y);
    if (f.ammo < 1 || (f.ammo < 2 && away > 4 && target.hp > 1500 && world.random() < 0.9)) return undefined;
    const fire = this.aimAt(target, abilityOf(f.def, f.next), 0);
    return fire && this.shootNow(fire);
  }

  private shootNow(fire: Fire): Fire {
    const [min, max] = this.skill.pause;
    this.nextShot = this.world.tick + ticks(min + this.world.random() * (max - min));
    return fire;
  }

  private aimAt(target: Unit, ability: Ability, slot: 0 | 1): Fire | undefined {
    const { world, fighter: f } = this;
    const away = distance(f.x, f.y, target.x, target.y);
    const reach = usefulRange(ability);
    if (away > reach) return undefined;
    if (ability.kind === 'buff') {
      if (ability.ride) return away < 6 ? { slot, angle: f.facing, distance: 0 } : undefined;
      // Save heals for when somebody needs them.
      const hurt = world.fighters.some(
        (o) => o.alive && o.team === f.team && o.hp < o.maxHp * 0.6 && distance(f.x, f.y, o.x, o.y) <= (ability.radius ?? 1),
      );
      return hurt || !ability.heal ? { slot, angle: f.facing, distance: 0 } : undefined;
    }
    const flies = ability.kind === 'throw' || ability.kind === 'summon' || (ability.kind === 'dash' && ability.jump);
    const breaks = 'breaksWalls' in ability && ability.breaksWalls;
    if (!flies && !breaks && !world.grid.clearShot(f.x, f.y, target.x, target.y)) return undefined;

    // Aim a little ahead of somebody who is running.
    let { x, y } = target;
    if (target.kind === 'fighter' && this.skill.lead > 0) {
      const speed = 'speed' in ability && typeof ability.speed === 'number' ? ability.speed : 10;
      const waits = ability.kind === 'throw' ? (ability.shake ?? 0) : 0;
      const seconds = (away / speed + waits) * this.skill.lead;
      const heading = toRad(target.facing);
      const pace = canWalk(target, world.tick) && target.lastAttack < world.tick - 12 ? walkingSpeed(target, world.tick) : 0;
      x += Math.cos(heading) * pace * seconds * 0.7;
      y += Math.sin(heading) * pace * seconds * 0.7;
    }
    const error = (world.random() - 0.5) * 2 * this.skill.aimError;
    return { slot, angle: wrapDeg(headingTo(f.x, f.y, x, y) + error), distance: distance(f.x, f.y, x, y) };
  }

  /** With the ball: shoot at the goal when it is close and nothing is in the way. */
  private kick(): Fire | undefined {
    const { world, fighter: f } = this;
    const goal = this.goal;
    if (!goal) return undefined;
    const away = distance(f.x, f.y, goal.x, goal.y);
    const power = f.charge >= 1 ? 1 : 0;
    if (away > (power ? 9.5 : 6.5) || !world.grid.clearShot(f.x, f.y, goal.x, goal.y)) return undefined;
    const error = (world.random() - 0.5) * this.skill.aimError;
    return this.shootNow({ slot: power, angle: wrapDeg(headingTo(f.x, f.y, goal.x, goal.y) + error), distance: away });
  }
}

/** The distance a bot likes to keep from its target. */
function bestDistance(attack: Ability): number {
  switch (attack.kind) {
    case 'punch':
      return attack.range * 0.55;
    case 'shoot':
      // A wide fan is only good up close.
      return (attack.spread ?? 0) > 15 ? attack.range * 0.5 : attack.range * 0.85;
    case 'throw':
      return attack.range * 0.85;
    case 'dash':
      return Math.min(4, attack.range * 0.8);
    default:
      return 4;
  }
}

/** From how far away it makes sense to use an ability. */
function usefulRange(ability: Ability): number {
  switch (ability.kind) {
    case 'punch':
      return ability.range + 0.2;
    case 'buff':
      return 20;
    case 'summon':
      return ability.weapon.range;
    case 'shoot':
      return (ability.spread ?? 0) > 15 ? ability.range * 0.75 : ability.range * 0.95;
    default:
      return ability.range;
  }
}

const AROUND = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/** For every tile: how many steps it is away from the goal. Tiles that cannot get there stay at Infinity. */
export function distancesTo(grid: Grid, goalTile: number): Float32Array {
  const { width, height } = grid;
  const steps = new Float32Array(width * height).fill(Infinity);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  steps[goalTile] = 0;
  queue[tail++] = goalTile;
  while (head < tail) {
    const tile = queue[head++];
    const column = tile % width;
    const row = (tile - column) / width;
    // Straight steps only: the diagonal shortcuts are taken when following the path.
    for (let i = 0; i < 4; i++) {
      const c = column + AROUND[i][0];
      const r = row + AROUND[i][1];
      if (blocksWalking(grid.tile(c, r))) continue;
      const next = r * width + c;
      if (steps[next] !== Infinity) continue;
      steps[next] = steps[tile] + 1;
      queue[tail++] = next;
    }
  }
  return steps;
}

function downhill(grid: Grid, steps: Float32Array, column: number, row: number): { column: number; row: number } | null {
  let best = steps[row * grid.width + column];
  let found: { column: number; row: number } | null = null;
  for (const [dc, dr] of AROUND) {
    const c = column + dc;
    const r = row + dr;
    if (blocksWalking(grid.tile(c, r))) continue;
    // Do not squeeze diagonally between two walls.
    if (dc !== 0 && dr !== 0 && (blocksWalking(grid.tile(c, row)) || blocksWalking(grid.tile(column, r)))) continue;
    const value = steps[r * grid.width + c];
    if (value < best) {
      best = value;
      found = { column: c, row: r };
    }
  }
  return found;
}
