import { angleDelta, toRad } from '../../../shared/math.ts';

export interface Spot {
  x: number;
  y: number;
  /** Heading in radians. */
  heading: number;
  /** Tiles per step. */
  dx: number;
  dy: number;
}

interface Sample {
  step: number;
  x: number;
  y: number;
  heading: number;
}

/** Further than this in one step is a teleport, not a walk. */
const LEAP = 2;

/** Remembers where something was, and tells where it is in between two messages. */
export class Track {
  private samples: Sample[] = [];

  push(step: number, x: number, y: number, degrees: number): void {
    const last = this.samples.at(-1);
    if (last && step <= last.step) return;
    // After a break or a teleport, start fresh instead of sliding across the map.
    if (last && (step - last.step > 4 || Math.hypot(x - last.x, y - last.y) > LEAP)) this.samples = [];
    this.samples.push({ step, x, y, heading: toRad(degrees) });
    if (this.samples.length > 12) this.samples.shift();
  }

  get newest(): Sample | undefined {
    return this.samples.at(-1);
  }

  at(step: number): Spot {
    const { samples } = this;
    if (samples.length === 0) return { x: 0, y: 0, heading: 0, dx: 0, dy: 0 };
    let i = samples.length - 1;
    while (i > 0 && samples[i].step > step) i--;
    const a = samples[i];
    const b = samples[i + 1];
    if (!b || step <= a.step) return { x: a.x, y: a.y, heading: a.heading, dx: 0, dy: 0 };
    const t = (step - a.step) / (b.step - a.step);
    const span = b.step - a.step;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      heading: a.heading + angleDelta(a.heading, b.heading) * t,
      dx: (b.x - a.x) / span,
      dy: (b.y - a.y) / span,
    };
  }
}
