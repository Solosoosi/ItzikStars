// Computer players. They see what a player would see (no peeking into bushes), stay
// with their team, and leave the "what should I do here" question to the game mode's
// `objective`. Numbers about fighting are in `tactics.ts`, the way around walls in `paths.ts`.

import type { Ability } from '../brawlers/types.ts';
import { BODY_RADIUS, BUSH_SIGHT, DT, MAX_AMMO, POWER_DAMAGE, ticks } from '../config.ts';
import type { Point } from '../maps/types.ts';
import { distance, distanceToSegment, headingTo, toRad, wrapDeg } from '../math.ts';
import type { Objective } from '../modes/types.ts';
import type { Command, Fighter, Fire, Slot } from './fighter.ts';
import { abilityOf, canWalk, isClimbing, isHacked, isStunned, walkingSpeed } from './fighter.ts';
import { Guide } from './paths.ts';
import { bestDistance, damageOf, danger, flightTime, healthOf, lookUp, might, type Noticed, reachOf, usefulRange, wayOut } from './tactics.ts';
import type { Unit, World } from './world.ts';

export type BotLevel = 'easy' | 'normal' | 'hard';

interface Skill {
  /** How far off the aim can be, in degrees. */
  aimError: number;
  /** Seconds between shots, on top of what the brawler needs. */
  pause: [number, number];
  /** How much of the target's movement it predicts, 0 to 1. Too much is bad: nobody runs straight on. */
  lead: number;
  /** Seconds before it notices something new. */
  reaction: number;
  /** The share of shots that it sees coming and tries to get away from, 0 to 1. */
  dodge: number;
  /** Seconds before it sees a shot coming. */
  reflex: number;
}

const SKILLS: Record<BotLevel, Skill> = {
  easy: { aimError: 22, pause: [1.2, 2.6], lead: 0, reaction: 0.7, dodge: 0, reflex: 1 },
  normal: { aimError: 12, pause: [0.4, 1.2], lead: 0.35, reaction: 0.35, dodge: 0.35, reflex: 0.25 },
  hard: { aimError: 4, pause: [0, 0.3], lead: 0.6, reaction: 0.15, dodge: 0.8, reflex: 0.12 },
};

/** The ways to go: all around, in 16 steps. */
const WAYS = Array.from({ length: 16 }, (_, i) => i * 22.5);
/** Tiles that a bot looks ahead when it chooses a way. */
const LOOK = 0.7;
/** How much a shot on the way counts when it chooses a way. */
const CAUTION = 10;
/** Whoever is this close fights together. */
const TOGETHER = 8;
/** Computer players help a teammate for this long after their last hit. */
const HELPING = 2.5;
/** Against a team that is this much stronger (0.7 is our share of theirs) it waits for the others. */
const TOO_MANY = 0.7;

/** How much rather it shoots at somebody whom a teammate shoots at, too: worth so many tiles. */
const FOCUS = 1.2;

/** What a bot is up to. */
type Mood =
  /** Walks to `goal`, and shoots at whoever is close. */
  | 'go'
  /** Keeps the best distance to the target. */
  | 'fight'
  /** Gets away and heals. */
  | 'hide';

export class Bot {
  private readonly world: World;
  readonly fighter: Fighter;
  private readonly skill: Skill;
  private readonly guide: Guide;
  private seq = 0;
  private nextThink = 0;
  private nextShot = 0;
  private strafe = 1;
  private nextStrafe = 0;
  private mood: Mood = 'go';
  private target: Unit | null = null;
  private goal: (Point & { within?: number }) | null = null;
  /** Enemies it can see, the closest one first. */
  private foes: Fighter[] = [];
  private mates: Fighter[] = [];
  /** How strong the team is here, compared to the enemies. 1 is the same, 2 is twice as strong. */
  private odds = 1;
  private retreating = false;
  /** The chosen way in degrees, or -1. */
  private way = -1;
  /** How the target moved lately, in tiles per second. */
  private eye = { unit: null as Unit | null, x: 0, y: 0, vx: 0, vy: 0, at: 0 };

  constructor(world: World, fighter: Fighter, level: BotLevel) {
    this.world = world;
    this.fighter = fighter;
    this.skill = SKILLS[level];
    this.guide = new Guide(world, fighter);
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
    this.watch();
    command.fire = this.gadget() ?? this.attack();
    if (canWalk(f, world.tick)) command.move = this.walk();
    return command;
  }

  // ---------------------------------------------------------------- planning

  private plan(): void {
    const { world, fighter: f } = this;
    const away = (o: Fighter) => distance(f.x, f.y, o.x, o.y);
    this.mates = world.fighters.filter((o) => o !== f && o.alive && o.team === f.team);
    this.foes = world.fighters.filter((o) => o.alive && o.team !== f.team && away(o) < 14 && world.isVisible(f.team, o)).sort((a, b) => away(a) - away(b));
    this.target = this.pickTarget();
    if (this.target) f.foe = { unit: this.target, at: world.tick };
    this.odds = this.compare();

    const objective = world.rules.objective(f);
    const near = this.foes.length > 0 ? away(this.foes[0]) : Infinity;
    const health = f.hp / f.maxHp;
    if (health < this.limit()) this.retreating = true;
    else if (health > 0.75) this.retreating = false;

    if (objective?.rank === 'critical') this.go(objective);
    else if (this.retreating && (near < 10 || health < 0.6)) this.hide();
    else if (objective?.rank === 'important') this.go(objective);
    // Too many of them: wait for the others instead of walking into it alone.
    else if (this.odds < TOO_MANY && (this.mates.length > 0 || !world.mode.teams) && near > 3) this.hide();
    else if (this.target?.kind === 'fighter' && away(this.target) < this.fightRange()) {
      if (this.shouldWait(this.target, away(this.target))) this.hide();
      else this.mood = 'fight';
    }
    else this.go(objective);
  }

  /** Now is not the moment: nothing to shoot with, or a long way to go under fire. */
  private shouldWait(target: Fighter, away: number): boolean {
    const { fighter: f } = this;
    const [reach, theirs] = [usefulRange(abilityOf(f.def, f.next)), reachOf(target)];
    if (this.loaded < 0.6 && reach > 3.5 && away < theirs + 1 && this.odds < 1.5) return true;
    const busy = this.mates.some((m) => distance(m.x, m.y, target.x, target.y) < 4.5);
    return theirs > reach + 1.5 && away > reach + 1.5 && this.odds < 1.3 && !busy;
  }

  private go(to: Objective | null): void {
    this.goal = to;
    this.mood = to ? 'go' : 'fight';
  }

  private hide(): void {
    this.goal = this.shelter();
    this.mood = 'hide';
  }

  /** With less health than this share it is time to get away. */
  private limit(): number {
    const { fighter: f, target } = this;
    // One more hit and they are out: worth the risk.
    if (target?.kind === 'fighter' && f.ammo >= 1 && healthOf(target) < this.damage() && this.foes.length < 2) return 0.15;
    const brave = this.odds > 1.8 ? 0.3 : this.odds < 0.8 ? 0.5 : 0.4;
    return brave + Math.min(0.2, f.carry * 0.03);
  }

  /** How many attacks are ready, counted as if everybody had a magazine of 3. */
  private get loaded(): number {
    return (this.fighter.ammo * MAX_AMMO) / this.fighter.magazine;
  }

  /** What a third of the magazine does: for most brawlers that is one normal attack. */
  private damage(): number {
    const { fighter: f } = this;
    return ((damageOf(abilityOf(f.def, f.next)) * f.magazine) / MAX_AMMO) * (1 + f.power * POWER_DAMAGE);
  }

  private fightRange(): number {
    return this.world.rules.fightRange?.() ?? 11;
  }

  /** Our strength around here against theirs. Less when there is a lot to lose. */
  private compare(): number {
    const { fighter: f, foes } = this;
    if (foes.length === 0) return Infinity;
    const there = this.target?.kind === 'fighter' ? this.target : foes[0];
    let theirs = 0;
    for (const foe of foes) if (distance(foe.x, foe.y, there.x, there.y) < TOGETHER) theirs += might(foe);
    let ours = might(f);
    for (const mate of this.mates) {
      if (Math.min(distance(mate.x, mate.y, f.x, f.y), distance(mate.x, mate.y, there.x, there.y)) < TOGETHER) ours += might(mate);
    }
    return theirs > 0 ? (ours / theirs) * (this.world.rules.nerve?.(f) ?? 1) : Infinity;
  }

  private pickTarget(): Unit | null {
    const { world, fighter: f } = this;
    const attack = abilityOf(f.def, f.next);
    const [reach, damage] = [usefulRange(attack), Math.max(300, this.damage())];
    const care = this.fightRange() + 2;
    let best: Unit | null = null;
    let bestScore = Infinity;
    for (const unit of world.enemiesOf(f.team)) {
      if (unit.kind === 'fighter' && !world.isVisible(f.team, unit)) continue;
      const away = distance(f.x, f.y, unit.x, unit.y);
      if (away > care) continue;
      // Close by, nearly out, and in the open.
      let score = away * 0.6 + Math.max(0, away - reach) * 0.6 + Math.min(8, healthOf(unit) / damage) * 0.7;
      if (attack.kind !== 'throw' && !world.grid.clearShot(f.x, f.y, unit.x, unit.y)) score += 1.5;
      const helpers = this.mates.filter((m) => m.foe?.unit === unit && world.tick - m.foe.at < ticks(HELPING)).length;
      // Every box counts for the whole team, so everybody takes another one.
      if (unit.kind === 'box') score += 6 + helpers * 3;
      // Only when it is in the way.
      else if (unit.kind === 'wall') score += 5;
      // It does not run away, so people come first.
      else if (unit.kind === 'safe') score = away * 0.6 + Math.max(0, away - reach) * 0.6 + 3.5;
      else if (unit.kind !== 'fighter') score += 2;
      else {
        if (unit.hasBall) score -= 5;
        if (unit.immuneUntil > world.tick + 10) score += 6;
        score -= unit.carry * 0.3;
        // Two against one is better than one against one, twice.
        score -= helpers * FOCUS;
      }
      if (unit === this.target) score -= 1.2; // do not keep changing your mind
      if (score < bestScore) {
        best = unit;
        bestScore = score;
      }
    }
    return best;
  }

  /** A place close by where the enemies do not see us, on the side of our team. */
  private shelter(): Point {
    const { world, fighter: f, foes } = this;
    const { grid, rules } = world;
    const home = world.mode.teams ? world.map.teamSpawns[f.team][0] : null;
    let best: Point | null = null;
    let bestScore = -Infinity;
    const judge = (x: number, y: number, bonus: number) => {
      if (!grid.fits(x, y, BODY_RADIUS) || rules.isSafe?.(x, y, 1.5) === false) return;
      let score = bonus - 0.3 * distance(f.x, f.y, x, y);
      if (!grid.clearWalk(f.x, f.y, x, y, BODY_RADIUS)) score -= 1;
      if (grid.inBush(x, y)) score += 1;
      for (const foe of foes) {
        const [away, reach] = [distance(x, y, foe.x, foe.y), reachOf(foe)];
        score += Math.min(away, reach + 3) * 0.4;
        if (away < reach + 1.5 && grid.clearShot(foe.x, foe.y, x, y)) score -= 2.5;
        // Not right past them.
        if (distanceToSegment(foe.x, foe.y, f.x, f.y, x, y) < 2) score -= 3;
      }
      if (this.mates.length > 0) score -= 0.25 * Math.min(12, ...this.mates.map((m) => distance(x, y, m.x, m.y)));
      if (home) score -= 0.12 * distance(x, y, home.x, home.y);
      if (score <= bestScore) return;
      bestScore = score;
      best = { x, y };
    };
    judge(f.x, f.y, 0);
    // Where the team gets better.
    for (const s of world.structures) {
      if (s.alive && s.team === f.team && s.spec?.heals && distance(s.x, s.y, f.x, f.y) < 10) judge(s.x, s.y + (home && home.y < s.y ? -0.9 : 0.9), 5);
    }
    if (this.mood === 'hide' && this.goal) judge(this.goal.x, this.goal.y, 0.8);
    for (const reach of [2.5, 4.5, 6.5]) {
      for (let i = 0; i < 8; i++) {
        const turn = (i / 8) * Math.PI * 2;
        judge(Math.floor(f.x + Math.cos(turn) * reach) + 0.5, Math.floor(f.y + Math.sin(turn) * reach) + 0.5, 0);
      }
    }
    return best ?? { x: f.x, y: f.y };
  }

  // ----------------------------------------------------------------- walking

  private walk(): number {
    const { world, fighter: f, target } = this;
    this.guide.checkStuck();
    // Up here no wall is in the way.
    if (isClimbing(f, world.tick)) {
      const to = this.mood === 'fight' ? target : this.goal;
      if (to) return Math.round(headingTo(f.x, f.y, to.x, to.y)) % 360;
    }
    // On wheels or dancing: right at them.
    if ((f.ride?.damage || f.dance) && target && this.mood !== 'hide') return this.guide.headingTo(target.x, target.y);
    // Every second step is enough.
    if ((world.tick + f.id) % 2 === 0) return this.way;
    if (this.mood === 'fight' && target) {
      const attack = abilityOf(f.def, f.next);
      const want = this.wantedDistance(target, attack);
      const away = distance(f.x, f.y, target.x, target.y);
      const clear = attack.kind === 'throw' || world.grid.clearShot(f.x, f.y, target.x, target.y);
      if (clear && away < want + 1) this.way = this.stepAround(target, want, attack.kind === 'throw');
      else this.way = this.stepTo(this.guide.headingTo(target.x, target.y));
    } else {
      const { goal } = this;
      const there = !goal || distance(f.x, f.y, goal.x, goal.y) < (goal.within ?? 0.35);
      this.way = this.stepTo(there ? -1 : this.guide.headingTo(goal.x, goal.y));
    }
    return this.way;
  }

  /** How far away from the target it is good to be right now. */
  private wantedDistance(target: Unit, attack: Ability): number {
    const best = bestDistance(attack);
    if (target.kind !== 'fighter') return best;
    const reach = usefulRange(attack);
    const theirs = reachOf(target) + 0.7;
    // Out of their reach, but not out of ours.
    if (theirs < reach * 0.95) return Math.max(best, theirs);
    // Nothing to shoot with: a step back until there is.
    if (this.loaded < 0.8 && best > 3 && this.odds < 1.5) return Math.min(theirs, best + 1.5);
    return best;
  }

  private stepTo(heading: number): number {
    const { fighter: f } = this;
    const careful = this.mood === 'hide' ? 0.5 : 0.2;
    return this.choose(heading, (x, y, way) => {
      let score = heading < 0 ? (way < 0 ? 0.6 : 0) : way < 0 ? -0.6 : 2 * Math.cos(toRad(way - heading));
      for (const foe of this.foes) {
        const reach = reachOf(foe) + 0.4;
        score += careful * (Math.min(reach, distance(x, y, foe.x, foe.y)) - Math.min(reach, distance(f.x, f.y, foe.x, foe.y)));
      }
      return score;
    });
  }

  /** Close enough: sideways to be hard to hit, and back off when too close. */
  private stepAround(target: Unit, want: number, lobs: boolean): number {
    const { world, fighter: f } = this;
    if (world.tick >= this.nextStrafe) {
      this.strafe = world.random() < 0.5 ? 1 : -1;
      this.nextStrafe = world.tick + ticks(0.5 + world.random() * 0.9);
    }
    const side = headingTo(f.x, f.y, target.x, target.y) + 90 * this.strafe;
    const way = this.choose(-1, (x, y, at) => {
      let score = -1.5 * Math.max(0, Math.abs(distance(x, y, target.x, target.y) - want) - 0.3);
      score += at < 0 ? -0.4 : 0.6 * Math.cos(toRad(at - side));
      if (!lobs && !world.grid.clearShot(x, y, target.x, target.y)) score -= 1.2;
      return score;
    });
    if (way < 0 || Math.cos(toRad(way - side)) < -0.5) this.strafe *= -1;
    return way;
  }

  /** Looks at every way to go and takes the best one: `like` says how good a spot is, and nobody walks into shots. */
  private choose(exact: number, like: (x: number, y: number, way: number) => number): number {
    const { world, fighter: f } = this;
    const pace = walkingSpeed(f, world.tick);
    const seen = this.notice();
    let best = -1;
    let bestScore = -Infinity;
    const judge = (way: number) => {
      const [dx, dy] = way < 0 ? [0, 0] : [Math.cos(toRad(way)), Math.sin(toRad(way))];
      // Along the path there is always room. Any other way could end at a wall.
      if (way >= 0 && way !== exact && !world.grid.fits(f.x + dx * 0.4, f.y + dy * 0.4, BODY_RADIUS)) return;
      const [x, y] = [f.x + dx * LOOK, f.y + dy * LOOK];
      let score = like(x, y, way) - CAUTION * danger(world, f, seen, dx * pace, dy * pace);
      for (const mate of this.mates) score -= 0.8 * Math.max(0, 1.3 - distance(x, y, mate.x, mate.y));
      if (world.rules.isSafe?.(x, y, 0.8) === false && way !== exact) score -= 3;
      if (way === this.way) score += 0.15;
      if (score <= bestScore) return;
      bestScore = score;
      best = way;
    };
    if (exact >= 0) judge(exact);
    judge(-1);
    for (const way of WAYS) judge(way);
    return Math.round(best) % 360;
  }

  /** Shots that this bot sees coming. Which ones it misses is decided once for each of them. */
  private notice(): Noticed {
    const { world, fighter: f, skill } = this;
    const late = world.tick - ticks(skill.reflex);
    return lookUp(world, f, (id, born) => born <= late && ((id * 7919 + f.id * 104729) % 997) / 997 < skill.dodge);
  }

  // --------------------------------------------------------------- attacking

  /** Remembers how the target moves. */
  private watch(): void {
    const { eye, target, world } = this;
    if (!target || (target.kind === 'fighter' && !world.isVisible(this.fighter.team, target))) return;
    eye.at = world.tick;
    if (eye.unit === target) {
      eye.vx += ((target.x - eye.x) / DT - eye.vx) * 0.12;
      eye.vy += ((target.y - eye.y) / DT - eye.vy) * 0.12;
    } else {
      eye.unit = target;
      eye.vx = eye.vy = 0;
    }
    eye.x = target.x;
    eye.y = target.y;
  }

  private attack(): Fire | undefined {
    const { world, fighter: f, target } = this;
    if (world.tick < this.nextShot || f.busyUntil > world.tick || f.motion) return undefined;
    if (f.hasBall) return this.kick();
    if (f.charge >= 1 && !isHacked(f, world.tick)) {
      const fire = this.superAttack();
      if (fire) return this.shootNow(fire);
    }
    if (f.ammo < 1) return undefined;
    const attack = abilityOf(f.def, f.next);
    const fire = (target && this.aimAt(target, attack, 0)) ?? this.shootOther(attack) ?? this.healMate(attack) ?? this.shootBush(attack);
    return fire && this.shootNow(fire);
  }

  /** Some attacks are good for friends. */
  private healMate(attack: Ability): Fire | undefined {
    const { world, fighter: f } = this;
    if (attack.kind !== 'shoot' || !attack.heal || this.loaded < 2) return undefined;
    const mate = this.mates.find((m) => m.hp < m.maxHp * 0.8 && distance(f.x, f.y, m.x, m.y) < attack.range && world.grid.clearShot(f.x, f.y, m.x, m.y));
    return mate && { slot: 0, angle: headingTo(f.x, f.y, mate.x, mate.y), distance: distance(f.x, f.y, mate.x, mate.y) };
  }

  /** Somebody just disappeared in a bush: they cannot be far. */
  private shootBush(attack: Ability): Fire | undefined {
    const { world, fighter: f, eye } = this;
    if (this.loaded < 2 || eye.unit?.kind !== 'fighter' || !eye.unit.alive || world.tick - eye.at > ticks(1.5)) return undefined;
    const away = distance(f.x, f.y, eye.x, eye.y);
    if (away > usefulRange(attack) || !world.grid.inBush(eye.x, eye.y) || (attack.kind !== 'throw' && !world.grid.clearShot(f.x, f.y, eye.x, eye.y))) return undefined;
    const error = (world.random() - 0.5) * 2 * (this.skill.aimError + 6);
    return { slot: 0, angle: wrapDeg(headingTo(f.x, f.y, eye.x, eye.y) + error), distance: away };
  }

  /** The target is behind a wall or too far away, but somebody else is not. */
  private shootOther(attack: Ability): Fire | undefined {
    for (const foe of this.foes) {
      if (foe === this.target) continue;
      const fire = this.aimAt(foe, attack, 0);
      if (fire) return fire;
    }
    return undefined;
  }

  private superAttack(): Fire | undefined {
    const { world, fighter: f, foes, target } = this;
    const ability = abilityOf(f.def, f.upcoming);
    if (ability.kind === 'summon' && ability.heals) return this.camp(ability.heals.radius);
    if (ability.kind === 'summon' && ability.wall) return this.wallOff();
    if (foes.length === 0) {
      if (ability.kind === 'dash' && ability.drops) return undefined;
      const helps = ability.kind !== 'buff' || ability.pump || ability.double;
      return target?.kind === 'safe' && helps && this.mood !== 'hide' ? this.aimAt(target, ability, 1) : undefined;
    }
    const near = distance(f.x, f.y, foes[0].x, foes[0].y);
    const now: Fire = { slot: 1, angle: f.facing, distance: 0 };

    if (this.mood === 'hide' && this.retreating) {
      // Some supers are a good way out. The others that bring you closer have to wait.
      if (ability.kind === 'buff') return (ability.speed || ability.hides) && near < 7 ? now : undefined;
      if (ability.kind === 'dash') {
        if (ability.hugs || ability.hunts || near > 4.5 || !this.goal) return undefined;
        return { slot: 1, angle: headingTo(f.x, f.y, this.goal.x, this.goal.y), distance: ability.range };
      }
    }
    const reach = usefulRange(f.def.attack);
    if (ability.kind === 'buff') {
      // Taking away supers is only worth it when somebody has one.
      if (ability.hack) return foes.length > 1 || foes[0].charge > 0.7 ? now : undefined;
      // Gone before they are in range, and then right next to them.
      if (ability.hides) return near > BUSH_SIGHT && near < reach + 4 ? now : undefined;
      if (ability.pump || ability.double) return near < reach + 1.5 && f.hp > f.maxHp * 0.4 ? now : undefined;
    }
    // One normal attack is enough for this one.
    if (target?.kind === 'fighter' && foes.length === 1 && f.ammo >= 1 && near < reach && healthOf(target) < this.damage() * 0.8) return undefined;
    // Bombs for whoever comes too close, and away.
    if (ability.kind === 'dash' && ability.drops) {
      if (near > ability.drops.scatter + ability.drops.radius) return undefined;
      return { slot: 1, angle: wayOut(f, foes, ability, world.grid), distance: ability.range };
    }
    for (const foe of target?.kind === 'fighter' ? [target, ...foes] : foes) {
      const fire = this.aimAt(foe, ability, 1);
      if (fire) return fire;
    }
    return undefined;
  }

  /** The green button. It works only a few times, so not for everybody who walks by. */
  private gadget(): Fire | undefined {
    const { world, fighter: f, foes, target } = this;
    const ability = f.def.gadget;
    if (!ability || f.gadgets < 1 || world.tick < f.gadgetAt || (world.tick + f.id) % 5 > 0 || f.hasBall || f.motion || f.ride || f.dance) return undefined;
    if (isHacked(f, world.tick) || isStunned(f, world.tick)) return undefined;
    // Somebody who is new at this forgets that it is there.
    if (this.skill.dodge === 0 && world.random() < 0.9) return undefined;
    const near = foes.length > 0 ? distance(f.x, f.y, foes[0].x, foes[0].y) : Infinity;
    const [health, reach] = [f.hp / f.maxHp, usefulRange(f.def.attack)];
    const now: Fire = { slot: 4, angle: f.facing, distance: 0 };
    const fleeing = this.mood === 'hide' && this.retreating && near < 5;
    const hidden = target?.kind === 'fighter' && !world.grid.clearShot(f.x, f.y, target.x, target.y);

    if (ability.kind === 'buff') {
      if (ability.rewinds) return f.past.length > 0 && f.past[0].hp - f.hp > f.maxHp * 0.35 ? now : undefined;
      if (ability.reloads) return this.mood === 'fight' && f.ammo < 0.9 && near < reach ? now : undefined;
      // Almost out, and somebody is about to finish it.
      if (ability.stands) return near < 6 && health < 0.3 ? now : undefined;
      // Good for everything a bit, so it is for when things look bad.
      if (ability.oneOf) return near < 7 && health < 0.55 ? now : undefined;
      // Gone before they see it coming, or right when it gets dangerous.
      if (ability.hides) return fleeing || (near < 5 && health < 0.45) || (this.mood === 'fight' && near > BUSH_SIGHT && near < reach + 3 && health > 0.6) ? now : undefined;
      // Over them, when they are close enough to get there in time.
      if (ability.ride) return fleeing || (this.mood === 'fight' && near > 1.2 && near < 4.5 && health > 0.35) ? now : undefined;
      if (ability.climbs) return near < 7 && (fleeing || (hidden && this.mood === 'fight' && this.odds > 0.9)) ? now : undefined;
      if (ability.heal) {
        const hurt = [f, ...this.mates].filter((o) => distance(o.x, o.y, f.x, f.y) <= (ability.radius ?? 0));
        const missing = hurt.reduce((sum, o) => sum + Math.min(ability.heal ?? 0, o.maxHp - o.hp), 0);
        return missing > ability.heal * 0.9 && health < 0.7 ? now : undefined;
      }
      if (ability.pump) return this.mood === 'fight' && near < reach && health > 0.35 && f.ammo >= 1 ? now : undefined;
      if (ability.shield) return near < 6 && health < 0.6 ? now : undefined;
      return undefined;
    }
    if (ability.kind === 'summon' && ability.wall) {
      const wall = near > 1.8 && near < 7 && (health < 0.55 || this.notice().bullets.length > 1);
      return wall ? { slot: 4, angle: wrapDeg(headingTo(f.x, f.y, foes[0].x, foes[0].y)), distance: 1.5 } : undefined;
    }
    if (ability.kind === 'summon' && ability.decoy) return near < 6 && health < 0.65 ? { slot: 4, angle: wrapDeg(headingTo(f.x, f.y, foes[0].x, foes[0].y)), distance: 1 } : undefined;
    // Runs off, and leaves something bad for whoever comes after.
    if (ability.kind === 'dash' && ability.damage === 0 && ability.drops) return near < 2.4 && (fleeing || health < 0.6) ? { slot: 4, angle: wayOut(f, foes, ability, world.grid), distance: ability.range } : undefined;
    // A helper stands in front of us.
    if (ability.kind === 'summon' && ability.weapon) return near < ability.weapon.range + 3 && this.mood !== 'hide' ? { slot: 4, angle: wrapDeg(headingTo(f.x, f.y, foes[0].x, foes[0].y)), distance: Math.min(ability.range, near * 0.6) } : undefined;
    // Only a way to get somewhere: out of trouble, or over the wall to somebody who hides there.
    if (ability.kind === 'dash' && ability.damage === 0) {
      if (fleeing) return { slot: 4, angle: wayOut(f, foes, ability, world.grid), distance: ability.range };
      return hidden && target && near < ability.range + 1 && this.mood === 'fight' && this.odds > 1 && target.hp < target.maxHp * 0.5 ? this.aimAt(target, ability, 4) : undefined;
    }
    if (this.mood === 'hide' && !(near < 3 && ability.kind !== 'dash')) return undefined;
    // One of these is worth it for somebody who is in the way, or nearly out.
    if (target?.kind !== 'fighter' || (f.ammo >= 1 && world.random() < 0.6)) return undefined;
    return this.aimAt(target, ability, 4);
  }

  /** Puts down a place to heal when somebody needs it, on the side that is away from the enemies. */
  private camp(radius: number): Fire | undefined {
    const { world, fighter: f, foes, mates } = this;
    const near = foes.length > 0 ? distance(f.x, f.y, foes[0].x, foes[0].y) : Infinity;
    // One that still stands close by is good enough.
    if (world.structures.some((s) => s.alive && s.owner === f && s.hp > s.maxHp * 0.35 && distance(s.x, s.y, f.x, f.y) < radius * 2.5)) return undefined;
    const here = [f, ...mates.filter((m) => distance(m.x, m.y, f.x, f.y) < radius + 1.5)];
    const hurt = here.filter((o) => o.hp < o.maxHp * 0.65).length;
    if (hurt === 0 && !(near < 8 && here.length > 1)) return undefined;
    const angle = foes.length > 0 ? wrapDeg(headingTo(foes[0].x, foes[0].y, f.x, f.y)) : f.facing;
    return { slot: 1, angle, distance: near < 6 ? 1.6 : 0.8 };
  }

  /** Puts a wall between us and whoever comes closer, when they are stronger or shoot at us. */
  private wallOff(): Fire | undefined {
    const { fighter: f, foes } = this;
    if (foes.length === 0) return undefined;
    const near = distance(f.x, f.y, foes[0].x, foes[0].y);
    if (near < 3 || near > 8) return undefined;
    const pressed = f.hp < f.maxHp * 0.6 || foes.length > 1 || this.odds < 0.9 || this.notice().bullets.length > 0;
    return pressed ? { slot: 1, angle: wrapDeg(headingTo(f.x, f.y, foes[0].x, foes[0].y)), distance: 2 } : undefined;
  }

  private shootNow(fire: Fire): Fire {
    const [min, max] = this.skill.pause;
    // Many small attacks come faster, one after the other.
    const rest = Math.min(1, MAX_AMMO / this.fighter.magazine);
    this.nextShot = this.world.tick + ticks((min + this.world.random() * (max - min)) * rest);
    return fire;
  }

  private aimAt(target: Unit, ability: Ability, slot: Slot): Fire | undefined {
    const { world, fighter: f } = this;
    if (!target.alive || (target.kind === 'fighter' && !world.isVisible(f.team, target))) return undefined;
    const away = distance(f.x, f.y, target.x, target.y);
    if (away > usefulRange(ability)) return undefined;
    if (target.kind === 'fighter' && target.immuneUntil > world.tick + ticks(flightTime(ability, away))) return undefined;
    if (ability.kind === 'buff') {
      if (ability.dance) return { slot, angle: f.facing, distance: 0 };
      if (ability.ride) return away < (ability.ride.damage ? 6 : 8) ? { slot, angle: f.facing, distance: 0 } : undefined;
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
    const { eye } = this;
    if (target.kind === 'fighter' && eye.unit === target && this.skill.lead > 0) {
      for (let i = 0; i < 2; i++) {
        const seconds = flightTime(ability, distance(f.x, f.y, x, y)) * this.skill.lead;
        x = target.x + eye.vx * seconds;
        y = target.y + eye.vy * seconds;
      }
    }
    const error = (world.random() - 0.5) * 2 * this.skill.aimError;
    return { slot, angle: wrapDeg(headingTo(f.x, f.y, x, y) + error), distance: distance(f.x, f.y, x, y) };
  }

  /** With the ball: shoot at the goal, or pass it to somebody who stands better. */
  private kick(): Fire | undefined {
    const { world, fighter: f } = this;
    const power = f.charge >= 1 && !isHacked(f, world.tick) ? 1 : 0;
    const goal = this.opening(world.map.goals[1 - f.team], 0, power ? 9.5 : 6.5);
    const near = this.foes.length > 0 ? distance(f.x, f.y, this.foes[0].x, this.foes[0].y) : Infinity;
    const pressed = near < 4.5 && (this.odds < 0.8 || f.hp < f.maxHp * 0.5);
    // Right in front of it, or about to lose the ball, there is no time to wait for a better moment.
    if (goal && (goal.room > (pressed ? 0.5 : 1) || goal.away < 3)) return this.kickTo(goal, power);

    if (near > 4.5) return undefined;
    const target = world.map.goals[1 - f.team][0];
    const ahead = distance(f.x, f.y, target.x, target.y);
    const free = this.mates.filter((m) => {
      const closer = ahead - distance(m.x, m.y, target.x, target.y);
      return closer > (pressed ? -1.5 : 1.5) && this.foes.every((foe) => distance(foe.x, foe.y, m.x, m.y) > 2.2);
    });
    const mate = this.opening(free, 2.2, 7);
    if (mate && mate.room > 1.3) return this.kickTo(mate, 0);
    // About to lose it, and nobody is free: far ahead, through the biggest gap between the enemies.
    if (!pressed || near > 3.5 || ahead < 9) return undefined;
    const middle = headingTo(f.x, f.y, target.x, target.y);
    const gap = this.opening(
      [0, 20, -20, 40, -40].map((turn) => {
        const way = toRad(middle + turn);
        return { x: f.x + Math.cos(way) * 6, y: f.y + Math.sin(way) * 6 };
      }),
      0,
      7,
    );
    return gap && gap.room > 1 ? this.kickTo(gap, 0) : undefined;
  }

  /** The spot with the most room between the enemies and the way of the ball. */
  private opening(spots: readonly Point[], from: number, to: number): (Point & { away: number; room: number }) | null {
    const { world, fighter: f, foes } = this;
    let best: (Point & { away: number; room: number }) | null = null;
    for (const { x, y } of spots) {
      const away = distance(f.x, f.y, x, y);
      if (away < from || away > to || !world.grid.clearShot(f.x, f.y, x, y)) continue;
      const room = Math.min(5, ...foes.map((foe) => distanceToSegment(foe.x, foe.y, f.x, f.y, x, y)));
      if (!best || room > best.room) best = { x, y, away, room };
    }
    return best;
  }

  private kickTo(spot: Point & { away: number }, slot: 0 | 1): Fire {
    const { world, fighter: f } = this;
    const error = (world.random() - 0.5) * this.skill.aimError;
    return this.shootNow({ slot, angle: wrapDeg(headingTo(f.x, f.y, spot.x, spot.y) + error), distance: spot.away });
  }
}
