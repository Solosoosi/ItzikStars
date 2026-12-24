import { TICK_RATE } from '../../../shared/config.ts';
import { clamp } from '../../../shared/math.ts';

/**
 * Works out which game step it is right now. Messages arrive a little early or
 * late, so this keeps a calm average instead of jumping with every one of them.
 */
export class Clock {
  private offset = 0;
  private jitter = 0.3;
  private delay = 1.8;
  /** False until the first message from the match. */
  started = false;

  /** Call when the picture of a game step arrives. `now` is in seconds. `exact`: it comes from this very device, at this very moment. */
  push(step: number, now: number, exact = false): void {
    const sample = step - now * TICK_RATE;
    if (exact) {
      this.started = true;
      this.offset = sample;
      this.delay = 1;
      return;
    }
    if (!this.started || Math.abs(sample - this.offset) > TICK_RATE / 2) {
      this.started = true;
      this.offset = sample;
      return;
    }
    const off = sample - this.offset;
    this.offset += off * 0.08;
    this.jitter += (Math.abs(off) - this.jitter) * 0.06;
    // A shaky connection needs a bigger safety margin, and right away. On a calm one it gets smaller bit by bit.
    const wanted = clamp(1.05 + this.jitter * 2.6, 1.15, 8);
    this.delay += (wanted - this.delay) * (wanted > this.delay ? 0.12 : 0.04);
  }

  /** The step everybody else is shown at: slightly in the past, so there is always a next position to move to. */
  view(now: number): number {
    return now * TICK_RATE + this.offset - this.delay;
  }

  /** The newest step. */
  latest(now: number): number {
    return now * TICK_RATE + this.offset;
  }
}
