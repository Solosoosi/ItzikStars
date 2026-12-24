// Runs one match: takes what players press, moves the world, and tells every
// player what they can see.

import { findFighter } from '../brawlers/_dummy.ts';
import { INTRO_SECONDS, ticks } from '../config.ts';
import type { Kit } from '../kit.ts';
import type { GameMap } from '../maps/types.ts';
import type { ModeDef, Practice } from '../modes/types.ts';
import {
  Flag,
  type MatchResults,
  type MatchView,
  type Snapshot,
  type WireCommand,
  type WireFighter,
  type WireStructure,
} from '../protocol.ts';
import { Bot, type BotLevel } from '../sim/bots.ts';
import { DummyBot } from '../sim/dummies.ts';
import { canWalk, type Command, createFighter, type Fighter, isStunned, walkingSpeed } from '../sim/fighter.ts';
import { type Structure, World } from '../sim/world.ts';

export interface Seat {
  name: string;
  brawler: string;
  /** Leave it out to play without a star power and add-ons. */
  kit?: Kit;
  team: number;
  bot: boolean;
}

interface Player {
  fighter: Fighter;
  /** Set while the computer plays: for bots, and for people who lost their connection. */
  bot: Bot | DummyBot | null;
  commands: Command[];
  /** Steps this player may still use up. Stops anyone from moving faster than time. */
  budget: number;
  /** The fewest commands that were left over lately, and steps until we look at that number. */
  fewest: number;
  watch: number;
  /** What everybody has to know about their choice. */
  chosen: Pick<Kit, 'star' | 'gadget'>;
  /** Only there for somebody who dressed up. */
  outfit: { skin?: number };
  lastSeq: number;
  sent: Sent;
}

/** What a player already has on screen, so only changes are sent. */
interface Sent {
  structures: number;
  pools: number;
  pickups: number;
  mode: string;
  ball: string;
}

/** What the numbers in the news mean: 0 is a box, 1 a helper, 2 a house, 3 a safe. */
const KINDS: Structure['kind'][] = ['box', 'helper', 'house', 'safe', 'wall'];

const NOTHING_SENT: Sent = { structures: 0, pools: 0, pickups: 0, mode: '', ball: '' };

/** Commands that may be used at once after a network hiccup. */
const MAX_SAVED_STEPS = 8;
/** With more than this many waiting, use two per step to catch up. */
const COMFORTABLE_QUEUE = 2;
/** Commands that were left over during all of this time (in steps) only make everything late. Then one more is used. */
const WATCH = 20;
const MAX_QUEUE = 30;
/** Nobody waits for others on the training ground. */
const QUICK_INTRO = 0.5;

export class Match {
  readonly world: World;
  private readonly players: Player[];
  private readonly level: BotLevel;

  constructor(options: { mode: ModeDef; map: GameMap; seats: Seat[]; level: BotLevel; seed: number }) {
    this.level = options.level;
    const fighters = options.seats.map((seat, id) => {
      const def = findFighter(seat.brawler);
      if (!def) throw new Error(`Unknown brawler "${seat.brawler}"`);
      // Without teams everyone is their own team.
      return createFighter(id, seat.name, def, options.mode.teams || options.mode.group ? seat.team : id, seat.bot, seat.kit);
    });
    this.world = new World(options.map, options.mode, fighters, options.seed);
    const { dummies } = options.mode;
    this.world.frozenUntil = ticks(dummies ? QUICK_INTRO : INTRO_SECONDS);
    this.players = fighters.map((fighter, i) => ({
      fighter,
      bot: !fighter.bot ? null : dummies ? new DummyBot(this.world, fighter, dummies[i - 1] ?? 'stand') : new Bot(this.world, fighter, options.level),
      commands: [],
      budget: 0,
      fewest: MAX_QUEUE,
      watch: WATCH,
      chosen: { star: options.seats[i].kit?.star ?? 0, gadget: options.seats[i].kit?.gadget ?? 0 },
      outfit: options.seats[i].kit?.skin ? { skin: options.seats[i].kit?.skin } : {},
      lastSeq: 0,
      sent: { ...NOTHING_SENT },
    }));
  }

  get over(): boolean {
    return this.world.rules.result !== null;
  }

  /** Knocked out in a mode where nobody comes back. */
  isOut(id: number): boolean {
    const { alive, respawnAt } = this.world.fighters[id];
    return this.world.mode.respawn === null && !alive && respawnAt < 0;
  }

  /** Out for good, so nothing is left to do but watch. In modes with rounds the next one is still to come. */
  isDone(id: number): boolean {
    return !this.world.mode.teams && this.isOut(id);
  }

  /** Queues what a player pressed. Called whenever their messages arrive. */
  receive(id: number, commands: WireCommand[]): void {
    const player = this.players[id];
    for (const [seq, move, slot, angle, distance] of commands) {
      if (seq <= player.lastSeq || (player.commands.at(-1)?.seq ?? 0) >= seq) continue;
      const command: Command = { seq, move };
      if (slot !== undefined) command.fire = { slot, angle: (angle ?? 0) / 10, distance: (distance ?? 0) / 100 };
      player.commands.push(command);
    }
    // Somebody who falls this far behind skips ahead instead of replaying old moves.
    if (player.commands.length > MAX_QUEUE) player.commands.splice(0, player.commands.length - COMFORTABLE_QUEUE);
  }

  /** Lets the computer play for someone who lost their connection, or gives the controls back. */
  setAway(id: number, away: boolean): void {
    const player = this.players[id];
    if (player.fighter.bot) return;
    player.bot = away ? new Bot(this.world, player.fighter, this.level) : null;
    if (!away) {
      // A returning player starts counting from one again and needs everything resent.
      player.commands = [];
      player.lastSeq = 0;
      player.sent = { ...NOTHING_SENT };
    }
  }

  step(): void {
    this.world.events = [];
    for (const player of this.players) {
      if (player.bot) {
        this.world.command(player.fighter, player.bot.think());
        continue;
      }
      player.budget = Math.min(player.budget + 1, MAX_SAVED_STEPS);
      let more = 0;
      if (--player.watch <= 0) {
        more = Math.min(player.fewest, 1);
        player.fewest = MAX_QUEUE;
        player.watch = WATCH;
      }
      while (player.budget > 0) {
        const command = player.commands.shift();
        if (!command) break;
        player.budget--;
        player.lastSeq = command.seq;
        this.world.command(player.fighter, command);
        if (player.commands.length <= COMFORTABLE_QUEUE && more-- <= 0) break;
      }
      player.fewest = Math.min(player.fewest, player.commands.length);
    }
    this.world.step();
  }

  /** Changes something about the training ground. */
  train(wishes: Partial<Practice>): void {
    if (this.world.rules.wishes) Object.assign(this.world.rules.wishes, wishes);
  }

  emote(id: number, e: number): void {
    if (this.players[id].fighter.alive) this.world.events.push({ t: 'emote', id, e });
  }

  viewFor(id: number): MatchView {
    const { world } = this;
    return {
      mode: world.mode.id,
      map: world.map.id,
      ...(world.map.drawn && { drawn: world.map.drawn }),
      you: id,
      tick: world.tick,
      begins: world.frozenUntil,
      players: world.fighters.map((f) => ({ id: f.id, name: f.name, brawler: f.def.id, ...this.players[f.id].chosen, ...this.players[f.id].outfit, team: f.team, bot: f.bot })),
      broken: [...world.broken],
    };
  }

  /** What one player sees right now. Hidden enemies are left out, so nobody can cheat them onto the screen. */
  snapshotFor(id: number): Snapshot {
    const { world } = this;
    const { fighter: self, sent, lastSeq } = this.players[id];
    const snapshot: Snapshot = {
      t: 's',
      k: world.tick,
      a: lastSeq,
      f: world.fighters.filter((f) => world.isVisible(self.team, f)).map((f) => packFighter(world, f)),
      me: [
        Math.floor(self.ammo * 100),
        Math.floor(self.charge * 100),
        Math.round(walkingSpeed(self, world.tick) * 1000),
        canWalk(self, world.tick) && world.tick >= world.frozenUntil ? 1 : 0,
        self.respawnAt,
        Math.max(0, self.hackedUntil - world.tick),
        Math.round(self.vx * 1000),
        Math.round(self.vy * 1000),
        self.gadgets,
        Math.max(0, self.gadgetAt - world.tick),
        Math.max(0, self.climbUntil - world.tick),
        self.upcoming,
      ],
    };
    if (world.events.length > 0) snapshot.e = world.events;

    if (sent.structures !== world.version.structures) {
      sent.structures = world.version.structures;
      snapshot.s = world.structures.map((s) => [
        s.id,
        KINDS.indexOf(s.kind) as WireStructure[1],
        s.team,
        cents(s.x),
        cents(s.y),
        s.hp,
        s.maxHp,
        Math.round(s.facing),
        s.owner?.id ?? -1,
        s.src,
      ]);
    }
    if (sent.pickups !== world.version.pickups) {
      sent.pickups = world.version.pickups;
      snapshot.p = world.pickups.map((p) => [p.id, p.kind, cents(p.x), cents(p.y), cents(p.fromX), cents(p.fromY)]);
    }
    if (sent.pools !== world.version.pools) {
      sent.pools = world.version.pools;
      snapshot.z = world.pools.map((p) => [p.id, p.owner.id, p.src, cents(p.x), cents(p.y), p.until]);
    }
    const { ball } = world.rules;
    if (ball) {
      const packed: [number, number, number] = [cents(ball.x), cents(ball.y), ball.holder];
      const key = packed.join();
      if (sent.ball !== key) {
        sent.ball = key;
        snapshot.b = packed;
      }
    }
    const state = world.rules.state();
    const key = JSON.stringify(state);
    if (sent.mode !== key) {
      sent.mode = key;
      snapshot.m = state;
    }
    return snapshot;
  }

  resultsFor(id: number): MatchResults {
    const { world } = this;
    const result = world.rules.result ?? { winner: -1 };
    const score = (f: Fighter) => f.stats.damage + f.stats.healing + f.stats.knockouts * 1500;
    const winners = world.fighters.filter((f) => result.winner < 0 || f.team === result.winner);
    const best = winners.reduce((a, b) => (score(b) > score(a) ? b : a), winners[0]);
    return {
      mode: world.mode.id,
      winner: result.winner,
      you: id,
      best: best?.id ?? 0,
      rows: world.fighters.map((f) => ({
        id: f.id,
        name: f.name,
        brawler: f.def.id,
        ...this.players[f.id].chosen,
        ...this.players[f.id].outfit,
        team: f.team,
        bot: f.bot,
        place: result.places?.[f.id] ?? world.rules.places?.[f.id] ?? 0,
        ...f.stats,
      })),
    };
  }
}

const cents = (v: number): number => Math.round(v * 100);

function packFighter(world: World, f: Fighter): WireFighter {
  const { tick } = world;
  let flags = 0;
  if (f.alive) flags |= Flag.Alive;
  if (f.immuneUntil > tick) flags |= Flag.Immune;
  if (isStunned(f, tick)) flags |= Flag.Stunned;
  if (f.slow && f.slow.until > tick) flags |= Flag.Slowed;
  if (f.haste && f.haste.until > tick) flags |= Flag.Hasted;
  if (f.guard && f.guard.until > tick) flags |= Flag.Guarded;
  if (f.burn) flags |= f.burn.poison ? Flag.Poisoned : f.burn.smoke ? Flag.Smoked : Flag.Burning;
  const unseen = f.unseenUntil > tick;
  if (unseen) flags |= Flag.Unseen;
  if (f.alive && f.revealedUntil <= tick && ((unseen && !f.hasBall) || world.grid.inBush(f.x, f.y))) flags |= Flag.Hidden;
  if (f.charge >= 1) flags |= Flag.SuperReady;
  if (f.hasBall) flags |= Flag.HasBall;
  if (f.ride) flags |= Flag.Riding;
  if (f.dance) flags |= Flag.Dancing;
  if (f.pump && f.pump.until > tick) flags |= Flag.Pumped;
  if (f.motion?.kind === 'hug') flags |= Flag.Hugging;
  if (f.hackedUntil > tick) flags |= Flag.Hacked;
  if (f.next) flags |= Flag.Second;
  if (f.climbUntil > tick) flags |= Flag.Climbing;
  if (f.standsUntil > tick) flags |= Flag.Standing;
  return [f.id, cents(f.x), cents(f.y), Math.round(f.facing), Math.ceil(f.hp), f.maxHp, flags, f.carry, f.power, Math.ceil(f.shield)];
}
