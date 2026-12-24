// Your own brawler moves the moment you push the stick, without waiting for the
// server. When the server's answer arrives, small differences are smoothed out.

import type { GadgetAbility } from '../../../shared/brawlers/types.ts';
import { BODY_RADIUS, DT, GADGET_WAIT, ticks } from '../../../shared/config.ts';
import type { WireSelf } from '../../../shared/protocol.ts';
import { teleportSpot } from '../../../shared/sim/abilities.ts';
import type { SuperPart } from '../../../shared/sim/fighter.ts';
import { blocksClimbing, blocksWalking, type Grid, slide } from '../../../shared/sim/grid.ts';
import { pace, walk, type Walker } from '../../../shared/sim/walk.ts';
import { Track } from './track.ts';

/** The gadget, used in this direction (degrees) and so far away (tiles). */
export interface Use {
  gadget: GadgetAbility;
  angle: number;
  away: number;
}

interface Step {
  seq: number;
  move: number;
  use?: Use;
}

/** Differences smaller than this come from rounding and do not matter. */
const TINY = 0.03;
/** With a bigger difference, jump there instead of gliding. */
const TELEPORT = 2.5;

export class Self {
  /** Where the brawler is drawn. */
  x = 0;
  y = 0;
  ammo: number;
  /** How full the super is, 0 to 1. */
  charge = 0;
  /** Steps until the super and the gadget work again. */
  hacked = 0;
  /** How many times the gadget still works, and steps until it does again. */
  gadgets = 0;
  resting = 0;
  /** Steps left on top of the walls. */
  climbing = 0;
  /** The super that comes next. */
  upcoming: SuperPart = 1;
  /** Step at which you come back, or -1. */
  returnsAt = -1;
  /** False while knocked back, stunned, dashing or out: then the server decides where you are. */
  free = false;
  speed = 0;

  private readonly grid: Grid;
  private readonly track = new Track();
  /** Where the last command took you. */
  atX = 0;
  atY = 0;
  /** Where it began. */
  private fromX = 0;
  private fromY = 0;
  /** How fast, for the ice. */
  private vx = 0;
  private vy = 0;
  /** Commands the server has not answered yet. */
  private waiting: Step[] = [];
  private seq = 0;
  private gapX = 0;
  private gapY = 0;
  private placed = false;

  constructor(grid: Grid, ammo: number) {
    this.grid = grid;
    this.ammo = ammo;
  }

  /** Steps that you are ahead of what the room knows. */
  get lead(): number {
    return this.waiting.length;
  }

  /** Starts counting again after a lost connection. */
  restart(): void {
    this.waiting = [];
    this.seq = 0;
    this.placed = false;
  }

  /** Takes one step. Returns the number of the command, for the server. */
  walk(move: number, use?: Use): number {
    this.seq++;
    const command = { seq: this.seq, move, use };
    this.waiting.push(command);
    if (this.waiting.length > 90) this.waiting.shift();
    this.apply(command);
    return this.seq;
  }

  private apply({ move, use }: Step): void {
    this.hacked--;
    this.resting = Math.max(0, this.resting - 1);
    this.fromX = this.atX;
    this.fromY = this.atY;
    if (this.free) ({ x: this.atX, y: this.atY, vx: this.vx, vy: this.vy } = walk(this.grid, this.spot, move, this.speed, this.climbing > 0));
    if (this.climbing > 0 && --this.climbing === 0) this.settle(this.atX, this.atY);
    if (use && this.gadgetReady) this.useGadget(use);
  }

  /** Down to the closest free place. */
  private settle(x: number, y: number): void {
    if (this.free) ({ x: this.atX, y: this.atY } = this.grid.nearestFit(x, y, BODY_RADIUS));
  }

  get gadgetReady(): boolean {
    return this.free && this.gadgets > 0 && this.resting <= 0 && this.hacked <= 0;
  }

  /** What the gadget does to where you are happens on your screen at once. */
  private useGadget({ gadget, angle, away }: Use): void {
    this.gadgets--;
    this.resting = ticks(GADGET_WAIT);
    if (gadget.kind === 'buff' && gadget.climbs) this.climbing = ticks(gadget.climbs.seconds) - 1;
    if (gadget.kind !== 'dash' || !gadget.teleport) return;
    ({ x: this.atX, y: this.atY } = teleportSpot(this.grid, { x: this.atX, y: this.atY }, gadget, angle, away));
    this.vx = this.vy = 0;
    // No gliding: there at once.
    this.fromX = this.atX;
    this.fromY = this.atY;
    this.lastGoal = { x: this.atX, y: this.atY };
    this.gapX = this.gapY = 0;
  }

  private ahead(move: number, seconds: number): { x: number; y: number } {
    if (seconds < 0) {
      // The last step was taken early, so you are still on the way.
      const missing = Math.min(1, -seconds / DT);
      return { x: this.atX + (this.fromX - this.atX) * missing, y: this.atY + (this.fromY - this.atY) * missing };
    }
    const { vx, vy } = pace(this.grid, this.spot, move, this.speed);
    if (vx === 0 && vy === 0) return { x: this.atX, y: this.atY };
    return slide(this.grid, this.atX, this.atY, vx * seconds, vy * seconds, BODY_RADIUS, this.climbing > 0 ? blocksClimbing : blocksWalking);
  }

  private get spot(): Walker {
    return { x: this.atX, y: this.atY, vx: this.vx, vy: this.vy };
  }

  /** The server says where you were after command number `ack`. */
  update(step: number, x: number, y: number, facing: number, ack: number, facts: WireSelf): void {
    const [ammo, charge, speed, free, returnsAt, hacked, vx, vy, gadgets, resting, climbing, upcoming] = facts;
    Object.assign(this, { hacked, gadgets, resting, climbing, upcoming });
    this.ammo = ammo / 100;
    this.charge = charge / 100;
    this.speed = speed / 1000;
    this.returnsAt = returnsAt;
    this.track.push(step, x, y, facing);
    this.waiting = this.waiting.filter((c) => c.seq > ack);

    const wasFree = this.free;
    this.free = free === 1;
    if (!this.free) {
      this.climbing = Math.max(0, climbing - this.waiting.length);
      return;
    }

    // Go back to what the server knows, and walk the newer commands again from there.
    const { atX, atY } = this;
    this.atX = this.fromX = x;
    this.atY = this.fromY = y;
    this.vx = vx / 1000;
    this.vy = vy / 1000;
    for (const c of this.waiting) this.apply(c);
    if (!this.placed || !wasFree) return;
    const offX = atX - this.atX;
    const offY = atY - this.atY;
    if (Math.hypot(offX, offY) < TINY) {
      this.atX = atX;
      this.atY = atY;
    } else {
      this.gapX += offX;
      this.gapY += offY;
    }
  }

  private lastFree = false;
  private lastMove = -1;
  private lastGoal = { x: 0, y: 0 };

  /** Works out where to draw you. `rest` is the time since the last step, or below zero when it was taken early. */
  place(dt: number, move: number, rest: number, step: number): void {
    const goal = this.free ? this.ahead(move, rest) : this.track.at(step);
    if (this.placed && this.free !== this.lastFree) {
      // The server took over or gave back control: glide over instead of jumping.
      this.gapX = this.x - goal.x;
      this.gapY = this.y - goal.y;
    } else if (this.free && move !== this.lastMove) {
      // You turned in the middle of a step. Go on from where you were drawn, not from where the step began.
      const { vx, vy } = pace(this.grid, this.spot, move, this.speed);
      this.gapX += this.lastGoal.x + vx * dt - goal.x;
      this.gapY += this.lastGoal.y + vy * dt - goal.y;
    }
    this.lastFree = this.free;
    this.lastMove = move;
    this.lastGoal = goal;
    if (!this.placed || Math.hypot(this.gapX, this.gapY) > TELEPORT) this.gapX = this.gapY = 0;
    this.placed = true;
    const keep = Math.exp(-dt * 13);
    this.gapX *= keep;
    this.gapY *= keep;
    this.x = goal.x + this.gapX;
    this.y = goal.y + this.gapY;
  }
}
