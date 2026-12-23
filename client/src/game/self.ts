// Your own brawler moves the moment you push the stick, without waiting for the
// server. When the server's answer arrives, small differences are smoothed out.

import type { Gadget } from '../../../shared/brawlers/types.ts';
import { BODY_RADIUS, DT, MAX_AMMO, ticks } from '../../../shared/config.ts';
import { toRad } from '../../../shared/math.ts';
import type { WireSelf } from '../../../shared/protocol.ts';
import { blocksClimbing, blocksWalking, type Grid, slide, teleportSpot } from '../../../shared/sim/grid.ts';
import { Track } from './track.ts';

interface Step {
  seq: number;
  move: number;
  /** The gadget was used, in this direction in degrees. */
  use?: { gadget: Gadget; angle: number };
}

/** Differences smaller than this come from rounding and do not matter. */
const TINY = 0.03;
/** With a bigger difference, jump there instead of gliding. */
const TELEPORT = 2.5;

export class Self {
  /** Where the brawler is drawn. */
  x = 0;
  y = 0;
  ammo = MAX_AMMO;
  /** How full the super is, 0 to 1. */
  charge = 0;
  /** Steps until supers and gadgets work again. */
  hacked = 0;
  /** Step at which you come back, or -1. */
  returnsAt = -1;
  /** False while knocked back, stunned, dashing or out: then the server decides where you are. */
  free = false;
  speed = 0;
  /** How many times the gadget still works, and for how many more steps you walk on walls. */
  gadgets = 0;
  climbing = 0;

  private readonly grid: Grid;
  private readonly track = new Track();
  /** Where the last command took you. */
  atX = 0;
  atY = 0;
  /** Commands the server has not answered yet. */
  private waiting: Step[] = [];
  private seq = 0;
  private gapX = 0;
  private gapY = 0;
  private placed = false;

  constructor(grid: Grid) {
    this.grid = grid;
  }

  /** Starts counting again after a lost connection. */
  restart(): void {
    this.waiting = [];
    this.seq = 0;
    this.placed = false;
  }

  /** Takes one step. Returns the number of the command, for the server. */
  walk(move: number, use?: Step['use']): number {
    this.seq++;
    const command = { seq: this.seq, move, use };
    this.waiting.push(command);
    if (this.waiting.length > 90) this.waiting.shift();
    this.apply(command);
    return this.seq;
  }

  private apply({ move, use }: Step): void {
    this.hacked--;
    if (this.free) ({ x: this.atX, y: this.atY } = this.ahead(move, DT));
    if (this.climbing > 0) {
      this.climbing--;
      // Time is over: down to the closest free spot.
      if (this.climbing === 0 && this.free) ({ x: this.atX, y: this.atY } = this.grid.nearestFit(this.atX, this.atY, BODY_RADIUS));
    } else if (use && this.gadgets > 0 && this.free && this.hacked <= 0) {
      this.gadgets--;
      if (use.gadget.kind === 'climb') this.climbing = ticks(use.gadget.seconds);
      else ({ x: this.atX, y: this.atY } = teleportSpot(this.grid, this.atX, this.atY, use.angle, use.gadget.tiles, BODY_RADIUS));
    }
  }

  private ahead(move: number, seconds: number): { x: number; y: number } {
    if (move < 0) return { x: this.atX, y: this.atY };
    const reach = this.speed * seconds;
    const heading = toRad(move);
    return slide(this.grid, this.atX, this.atY, Math.cos(heading) * reach, Math.sin(heading) * reach, BODY_RADIUS, this.climbing > 0 ? blocksClimbing : blocksWalking);
  }

  /** The server says where you were after command number `ack`. */
  update(step: number, x: number, y: number, facing: number, ack: number, facts: WireSelf): void {
    const [ammo, charge, speed, free, returnsAt, gadgets, climbing, hacked] = facts;
    this.gadgets = gadgets;
    this.climbing = climbing;
    this.hacked = hacked;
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
    this.atX = x;
    this.atY = y;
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

  /** Works out where to draw you. `rest` is the time since the last step. */
  place(dt: number, move: number, rest: number, step: number): void {
    const goal = this.free ? this.ahead(move, rest) : this.track.at(step);
    if (this.placed && this.free !== this.lastFree) {
      // The server took over or gave back control: glide over instead of jumping.
      this.gapX = this.x - goal.x;
      this.gapY = this.y - goal.y;
    } else if (this.free && move !== this.lastMove) {
      // You turned in the middle of a step. Go on from where you were drawn, not from where the step began.
      const reach = move < 0 ? 0 : this.speed * dt;
      this.gapX += this.lastGoal.x + Math.cos(toRad(move)) * reach - goal.x;
      this.gapY += this.lastGoal.y + Math.sin(toRad(move)) * reach - goal.y;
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
