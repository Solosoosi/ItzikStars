// Ready-made effects: muzzle flashes, explosions, sparkles, confetti...

import type { ColorRepresentation } from 'three';
import { type Flying, type Particles, Shape } from './particles.ts';

const PARTY = ['#ffc93c', '#ff5d5d', '#2f9bff', '#4ade5b', '#c77dff', '#ffffff'];
const any = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
const between = (min: number, max: number): number => min + Math.random() * (max - min);

const CODE = '#4dff9a';
/** How far a hack runs, and how long it takes. */
const HACK_REACH = 17;
const HACK_SECONDS = 0.8;
/** Seconds until a hack gets this many tiles far. The wave is fast at first, like everything that grows here. */
export const hackDelay = (tiles: number): number => HACK_SECONDS * 1.15 * (1 - Math.max(0, 1 - tiles / HACK_REACH) ** (1 / 2.2));
/** The screens around somebody who types. */
const SCREENS = [
  { x: -0.95, z: 1.25, size: 0.36, turn: 0.1 },
  { x: 0.95, z: 1.2, size: 0.36, turn: -0.1 },
  { x: -0.62, z: 0.55, size: 0.24, turn: -0.06 },
  { x: 0.66, z: 0.5, size: 0.26, turn: 0.06 },
];

export class Effects {
  private readonly particles: Particles;

  constructor(particles: Particles) {
    this.particles = particles;
  }

  muzzle(x: number, y: number, heading: number, color: ColorRepresentation): void {
    const fx = x + Math.cos(heading) * 0.55;
    const fy = y + Math.sin(heading) * 0.55;
    this.particles.emit({ shape: Shape.Burst, param: 8, x: fx, y: fy, z: 0.6, size: 0.16, grow: 0.36, color, life: 0.09, turn: Math.random() * 6 });
    for (let i = 0; i < 3; i++) {
      this.particles.emit({
        shape: Shape.Puff,
        x: fx,
        y: fy,
        z: 0.6,
        size: 0.1,
        grow: 0.02,
        color: '#ffffff',
        alpha: 0.8,
        life: between(0.18, 0.3),
        dx: Math.cos(heading) * between(1, 2.5) + between(-0.8, 0.8),
        dy: Math.sin(heading) * between(1, 2.5) + between(-0.8, 0.8),
        dz: between(0.2, 1),
        drag: 5,
      });
    }
  }

  /** A bullet hit something. */
  splash(x: number, y: number, size: number, color: ColorRepresentation): void {
    this.particles.emit({ shape: Shape.Burst, param: 9, x, y, z: 0.55, size: size, grow: 0.22 + size * 1.5, color, life: 0.12, turn: Math.random() * 6 });
    this.scatter(5, x, y, 0.55, color, 3.2, 0.055);
  }

  /** A shot meets a body: a white flash, and sparks that fly on in the direction of the shot. `hard` from 0 to 1. */
  impact(x: number, y: number, heading: number, color: ColorRepresentation, hard: number): void {
    const big = 0.7 + hard * 0.6;
    this.particles.emit({ shape: Shape.Burst, param: 8, x, y, z: 0.62, size: 0.22 * big, grow: 0.72 * big, color: '#ffffff', life: 0.11, turn: Math.random() * 6 });
    this.particles.emit({ shape: Shape.Ring, param: 0.12, x, y, z: 0.62, size: 0.18 * big, grow: 0.62 * big, color, alpha: 0.9, life: 0.17 });
    for (let i = 0; i < 4 + hard * 5; i++) {
      const turn = heading + between(-0.75, 0.75);
      const pace = between(3, 6.5) * big;
      this.particles.emit({ shape: Shape.Puff, x, y, z: 0.62, size: between(0.045, 0.085) * big, grow: 0.01, color: i % 2 ? color : '#ffffff', life: between(0.18, 0.32), dx: Math.cos(turn) * pace, dy: Math.sin(turn) * pace, dz: between(0.5, 2.6), gravity: 9 });
    }
  }

  /** Small pieces of a wall jump off where a shot hits it. */
  chips(x: number, y: number, heading: number, colors: ColorRepresentation[]): void {
    this.smoke(2, x, y, 0.35, '#ffffff', 0.12, 0.35);
    for (let i = 0; i < 5; i++) {
      const turn = heading + Math.PI + between(-1.1, 1.1);
      const pace = between(1.2, 3);
      this.particles.emit({ shape: Shape.Puff, x, y, z: 0.55, size: between(0.05, 0.1), grow: 0.02, color: any(colors), life: between(0.3, 0.5), dx: Math.cos(turn) * pace, dy: Math.sin(turn) * pace, dz: between(1.4, 3), gravity: 11 });
    }
  }

  /** Leaves fly up when somebody runs into a bush. */
  leaves(x: number, y: number, colors: ColorRepresentation[]): void {
    for (let i = 0; i < 5; i++) {
      const turn = Math.random() * Math.PI * 2;
      this.particles.emit({ shape: Shape.Puff, x: x + Math.cos(turn) * 0.3, y: y + Math.sin(turn) * 0.3, z: between(0.4, 0.8), size: between(0.06, 0.1), grow: 0.03, color: any(colors), life: between(0.35, 0.6), dx: Math.cos(turn) * between(0.5, 1.6), dy: Math.sin(turn) * between(0.5, 1.6), dz: between(0.8, 2), gravity: 6 });
    }
  }

  /** Something soft and wet hits the floor and spreads over a circle. */
  splat(x: number, y: number, radius: number, color: ColorRepresentation): void {
    this.particles.emit({ shape: Shape.Area, flat: true, param: 0.09, x, y, z: 0.05, size: radius * 0.45, grow: radius, color, alpha: 0.95, life: 0.32 });
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.12, x, y, z: 0.055, size: radius * 0.4, grow: radius * 1.02, color: '#ffffff', alpha: 0.8, life: 0.24 });
    for (let i = 0; i < 4 + radius * 6; i++) {
      const turn = Math.random() * Math.PI * 2;
      const pace = radius * between(1.6, 3.4);
      const [cx, cy] = [Math.cos(turn), Math.sin(turn)];
      this.particles.emit({ shape: Shape.Puff, x, y, z: 0.12, size: between(0.07, 0.15), grow: 0.03, color, life: between(0.3, 0.5), dx: cx * pace, dy: cy * pace, dz: between(1.6, 3.2), gravity: 11 });
      const reach = radius * Math.sqrt(Math.random()) * 0.9;
      this.particles.emit({ shape: Shape.Puff, flat: true, x: x + cx * reach, y: y + cy * reach, z: 0.025, size: between(0.08, 0.16) * (0.6 + radius * 0.5), color, alpha: 0.6, life: between(0.7, 1.3), delay: 0.08 });
    }
  }

  private scatter(count: number, x: number, y: number, z: number, color: ColorRepresentation, speed: number, size: number): void {
    for (let i = 0; i < count; i++) {
      const turn = Math.random() * Math.PI * 2;
      const pace = speed * between(0.4, 1);
      this.particles.emit({
        shape: Shape.Chip,
        x,
        y,
        z,
        size: size * between(0.7, 1.5),
        color,
        life: between(0.25, 0.5),
        dx: Math.cos(turn) * pace,
        dy: Math.sin(turn) * pace,
        dz: between(0.8, 1.2) * speed * 0.7,
        gravity: 13,
        spin: between(-14, 14),
        solid: true,
        grow: 0,
      });
    }
  }

  private smoke(count: number, x: number, y: number, reach: number, color: ColorRepresentation, size: number, seconds: number): void {
    for (let i = 0; i < count; i++) {
      const turn = (i / count) * Math.PI * 2 + Math.random();
      const pace = between(0.5, 1) * reach * 4;
      this.particles.emit({
        shape: Shape.Puff,
        x: x + Math.cos(turn) * 0.1,
        y: y + Math.sin(turn) * 0.1,
        z: between(0.15, 0.5),
        size: size * between(0.7, 1.2),
        grow: 0,
        color,
        life: seconds * between(0.7, 1.2),
        dx: Math.cos(turn) * pace,
        dy: Math.sin(turn) * pace,
        dz: between(0.5, 1.6),
        drag: 5.5,
        solid: true,
      });
    }
  }

  /** An explosion that covers a circle. */
  boom(x: number, y: number, radius: number, color: ColorRepresentation): void {
    this.particles.emit({ shape: Shape.Area, flat: true, param: 0.1, x, y, z: 0.05, size: radius * 0.4, grow: radius, color, life: 0.4 });
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.16, x, y, z: 0.06, size: radius * 0.3, grow: radius * 1.08, color: '#ffffff', life: 0.3 });
    this.particles.emit({ shape: Shape.Burst, param: 13, x, y, z: 0.6, size: radius * 0.3, grow: radius * 0.72, color, life: 0.17, turn: Math.random() * 6 });
    this.smoke(Math.round(6 + radius * 4), x, y, radius, '#fff3df', 0.2 + radius * 0.07, 0.5);
    this.scatter(Math.round(5 + radius * 3), x, y, 0.4, color, 4.5, 0.08);
  }

  /** A fist, bat or guitar swings through the air. */
  swing(x: number, y: number, heading: number, range: number, width: number, color: ColorRepresentation): void {
    this.particles.emit({ shape: Shape.Slice, flat: true, param: width, x, y, z: 0.5, size: range * 0.7, grow: range, color, alpha: 0.85, life: 0.17, turn: heading });
  }

  knockout(x: number, y: number, color: ColorRepresentation): void {
    this.particles.emit({ shape: Shape.Burst, param: 11, x, y, z: 0.7, size: 0.35, grow: 1.05, color, life: 0.24, turn: Math.random() * 6 });
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.14, x, y, z: 0.05, size: 0.3, grow: 1.6, color: '#ffffff', life: 0.35 });
    this.smoke(11, x, y, 1, '#ffffff', 0.27, 0.6);
    this.stars(7, x, y, '#ffd84a');
  }

  /** Little stars that fly up and fall down. */
  stars(count: number, x: number, y: number, color: ColorRepresentation): void {
    for (let i = 0; i < count; i++) {
      const turn = (i / count) * Math.PI * 2 + Math.random();
      this.particles.emit({
        shape: Shape.Twinkle,
        x,
        y,
        z: 0.7,
        size: between(0.12, 0.22),
        color,
        life: between(0.5, 0.8),
        dx: Math.cos(turn) * between(1, 2.4),
        dy: Math.sin(turn) * between(1, 2.4),
        dz: between(2.5, 4.2),
        gravity: 9,
        spin: between(-6, 6),
      });
    }
  }

  /** Something good happened to a brawler: healing, a pick-up, coming back. */
  sparkle(x: number, y: number, color: ColorRepresentation, count = 6): void {
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.12, x, y, z: 0.06, size: 0.35, grow: 0.95, color, life: 0.35 });
    for (let i = 0; i < count; i++) {
      this.particles.emit({
        shape: Shape.Twinkle,
        x: x + between(-0.45, 0.45),
        y: y + between(-0.35, 0.35),
        z: between(0.1, 0.9),
        size: between(0.09, 0.17),
        color,
        life: between(0.4, 0.75),
        delay: Math.random() * 0.15,
        dz: between(0.9, 1.7),
      });
    }
  }

  /** A help ability reaches everyone in a circle. */
  wave(x: number, y: number, radius: number, color: ColorRepresentation): void {
    this.particles.emit({ shape: Shape.Area, flat: true, param: 0.08, x, y, z: 0.05, size: 0.3, grow: radius, color, life: 0.55 });
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.1, x, y, z: 0.06, size: 0.3, grow: radius, color: '#ffffff', life: 0.45 });
    this.stars(5, x, y, color);
  }

  arrive(x: number, y: number, color: ColorRepresentation): void {
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.2, x, y, z: 0.05, size: 1.2, grow: 0.4, color, life: 0.35 });
    this.particles.emit({ shape: Shape.Glow, x, y, z: 0.7, size: 1.3, grow: 0.5, color, life: 0.4 });
    this.sparkle(x, y, '#ffffff', 5);
  }

  /** A wall, crate or bush falls apart. */
  crumble(x: number, y: number, colors: ColorRepresentation[]): void {
    for (const color of colors) this.scatter(5, x, y, 0.6, color, 3.4, 0.12);
    this.smoke(4, x, y, 0.5, '#fff3df', 0.22, 0.4);
  }

  dust(x: number, y: number, color: ColorRepresentation): void {
    this.particles.emit({
      shape: Shape.Puff,
      x: x + between(-0.12, 0.12),
      y: y + between(-0.08, 0.08),
      z: 0.1,
      size: between(0.09, 0.14),
      grow: 0,
      color,
      alpha: 0.75,
      life: 0.35,
      dz: 0.5,
      solid: true,
    });
  }

  private digit(x: number, y: number, z: number, rest: Partial<Flying>): void {
    this.particles.emit({ shape: Shape.Digit, param: Math.random() < 0.5 ? 0 : 1, x, y, z, size: between(0.1, 0.17), color: any([CODE, CODE, '#c8ffdf', '#ffd23f']), life: 0.8, ...rest });
  }

  /** Somebody types code: screens pop up around them and zeros and ones rise. `done` runs from 0 to 1. */
  coding(x: number, y: number, side: number, done: number, seconds: number, dt: number, reach: number): void {
    const { particles } = this;
    if (reach) {
      // So far it will stun: the circle fills up while the code is typed.
      particles.draw({ shape: Shape.Area, flat: true, param: 0.02, x, y, z: 0.026, size: reach * done, color: CODE, alpha: 0.5 });
      particles.draw({ shape: Shape.Dashes, flat: true, param: 0.03, x, y, z: 0.038, size: reach, color: CODE, alpha: 0.9 });
    }
    particles.draw({ shape: Shape.Glow, flat: true, x, y, z: 0.028, size: 1.2 + done * 1.1, color: CODE, alpha: 0.35 + done * 0.5 });
    particles.draw({ shape: Shape.Loading, flat: true, param: done, x, y, z: 0.045, size: 1.05, color: CODE });
    particles.draw({ shape: Shape.Dashes, flat: true, param: 0.07, x, y, z: 0.04, size: 1.22, color: CODE, alpha: 0.7 });
    for (const [i, spot] of SCREENS.entries()) {
      // One after the other, each a bit too big at first. All of them fold up in the end.
      const t = Math.min(1, Math.max(0, (done * seconds - i * 0.1) / 0.18));
      const size = (t + Math.sin(t * Math.PI) * 0.35) * Math.min(1, (1 - done) * 12);
      if (size <= 0.01) continue;
      const float = Math.sin(done * 9 + i * 2) * 0.05;
      particles.draw({ shape: Shape.Code, param: i / SCREENS.length + 0.1, x: x + spot.x, y: y - side * 0.25, z: spot.z + float, size: spot.size * size, stretch: 1.35, turn: spot.turn * side, color: CODE, alpha: 0.95 });
    }
    for (let n = dt * 42; n > Math.random(); n--) {
      const turn = Math.random() * Math.PI * 2;
      const reach = between(0.55, 1.05);
      this.digit(x + Math.cos(turn) * reach, y + Math.sin(turn) * reach * 0.8, between(0.05, 0.4), { dz: between(1.4, 2.8) });
    }
  }

  /** The code runs: a green wave of zeros and ones over the whole map. */
  hack(x: number, y: number, close: number): void {
    const { particles } = this;
    if (close) particles.emit({ shape: Shape.Area, flat: true, param: 0.06, x, y, z: 0.052, size: close * 0.6, grow: close, color: '#eafff2', alpha: 0.9, life: 0.35 });
    particles.emit({ shape: Shape.Area, flat: true, param: 0.02, x, y, z: 0.05, size: 0.5, grow: HACK_REACH, color: CODE, alpha: 0.6, life: HACK_SECONDS * 1.15 });
    for (const [i, param] of [0.035, 0.02, 0.012].entries()) {
      particles.emit({ shape: Shape.Ring, flat: true, param, x, y, z: 0.06, size: 0.5, grow: HACK_REACH, color: i ? CODE : '#ffffff', life: HACK_SECONDS * 1.15, delay: i * 0.09 });
    }
    particles.emit({ shape: Shape.Glow, x, y, z: 0.9, size: 2.6, grow: 0.4, color: CODE, life: 0.45 });
    for (let i = 0; i < 46; i++) {
      const turn = (i / 46) * Math.PI * 2 + between(-0.1, 0.1);
      const pace = between(5, 13);
      this.digit(x + Math.cos(turn) * 0.4, y + Math.sin(turn) * 0.4, between(0.3, 1.1), { dx: Math.cos(turn) * pace, dy: Math.sin(turn) * pace, drag: 1.4, size: between(0.13, 0.24), life: between(0.6, 1) });
    }
  }

  /** The wave reached somebody. */
  hacked(x: number, y: number): void {
    this.wave(x, y, 1.1, CODE);
    for (let i = 0; i < 16; i++) {
      this.digit(x + between(-0.5, 0.5), y + between(-0.3, 0.3), between(1.4, 2.6), { dz: between(-3.4, -1.4), life: between(0.45, 0.8), size: between(0.12, 0.2) });
    }
  }

  /** A scream: rings of sound that run to the edge of a circle. */
  scream(x: number, y: number, radius: number, color: ColorRepresentation): void {
    this.particles.emit({ shape: Shape.Area, flat: true, param: 0.06, x, y, z: 0.05, size: 0.4, grow: radius, color, alpha: 0.8, life: 0.45 });
    for (let i = 0; i < 4; i++) this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.07, x, y, z: 0.5, size: 0.4, grow: radius, color: i % 2 ? '#ffffff' : color, life: 0.42, delay: i * 0.08 });
    this.particles.emit({ shape: Shape.Burst, param: 15, x, y, z: 0.9, size: 0.4, grow: 1.7, color, life: 0.2 });
    // Lines that show which way everybody flies.
    for (let i = 0; i < 18; i++) {
      const turn = (i / 18) * Math.PI * 2 + between(-0.08, 0.08);
      const pace = between(radius * 2.2, radius * 3);
      this.particles.emit({ shape: Shape.Trail, flat: true, x: x + Math.cos(turn) * 0.6, y: y + Math.sin(turn) * 0.6, z: 0.45, size: 0.09, stretch: 5, turn, color: any(['#ffffff', color]), life: between(0.25, 0.38), dx: Math.cos(turn) * pace, dy: Math.sin(turn) * pace });
    }
  }

  /** Two hands meet. */
  clap(x: number, y: number): void {
    this.particles.emit({ shape: Shape.Burst, param: 10, x, y, z: 0.9, size: 0.3, grow: 1, color: '#ffe45c', life: 0.16, turn: Math.random() * 6 });
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.12, x, y, z: 0.6, size: 0.3, grow: 1.1, color: '#ffffff', life: 0.25 });
    this.stars(5, x, y, '#ffd84a');
  }

  /** The ground breaks open. */
  crack(x: number, y: number): void {
    this.scatter(14, x, y, 0.1, '#7a5230', 4, 0.1);
    this.scatter(6, x, y, 0.1, '#a9764a', 3.4, 0.08);
    this.smoke(7, x, y, 0.7, '#cda77c', 0.2, 0.45);
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.2, x, y, z: 0.05, size: 0.2, grow: 0.95, color: '#7a5230', life: 0.35 });
  }

  /** An angry foot: cracks in the floor in every direction, and rings that run outwards. */
  stomp(x: number, y: number, radius: number, color: ColorRepresentation): void {
    const start = Math.random() * 6;
    for (let i = 0; i < 9; i++) {
      // Each crack is made of three pieces that change their direction a little.
      let turn = start + (i / 9) * Math.PI * 2 + between(-0.15, 0.15);
      let [cx, cy] = [x + Math.cos(turn) * 0.25, y + Math.sin(turn) * 0.25];
      for (let n = 0; n < 3; n++) {
        const half = (radius - 0.35) / 6;
        this.particles.emit({ shape: Shape.Trail, flat: true, x: cx + Math.cos(turn) * half, y: cy + Math.sin(turn) * half, z: 0.026, size: 0.085 - n * 0.022, stretch: half / (0.085 - n * 0.022), turn: turn + Math.PI, color: '#3b2a22', alpha: 0.85, life: 1.1, delay: n * 0.03 });
        cx += Math.cos(turn) * half * 2;
        cy += Math.sin(turn) * half * 2;
        turn += between(-0.5, 0.5);
      }
    }
    for (let i = 0; i < 2; i++) this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.12, x, y, z: 0.05, size: 0.3, grow: radius, color: i ? '#ffffff' : color, life: 0.34, delay: i * 0.09 });
    this.scatter(16, x, y, 0.1, '#8d7a68', 4.6, 0.09);
    this.smoke(12, x, y, radius * 0.75, '#e2d3bd', 0.22, 0.45);
  }

  /** Earth that flies while somebody digs themselves out. */
  dig(x: number, y: number, dt: number): void {
    for (let n = dt * 34; n > Math.random(); n--) this.scatter(1, x + between(-0.28, 0.28), y + between(-0.2, 0.2), 0.06, any(['#7a5230', '#8f6238', '#a9764a', '#5b3b20']), 2.6, 0.085);
  }

  /** The line that a board leaves in the snow. */
  groove(x: number, y: number, turn: number): void {
    this.particles.emit({ shape: Shape.Trail, flat: true, x, y, z: 0.024, size: 0.13, grow: 0.1, stretch: 4.5, turn, color: '#ffffff', alpha: 0.5, life: 1.2 });
  }

  /** Snow that a board throws up. `turn` is where it goes. */
  powder(x: number, y: number, turn: number, dt: number): void {
    const [cx, cy] = [Math.cos(turn), Math.sin(turn)];
    for (let n = dt * 46; n > Math.random(); n--) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.particles.emit({ shape: Shape.Puff, x: x - cx * 0.65 - cy * side * 0.12, y: y - cy * 0.65 + cx * side * 0.12, z: 0.08, size: between(0.07, 0.15), grow: 0, color: any(['#ffffff', '#ffffff', '#dff1ff']), life: between(0.25, 0.5), dx: -cx * between(0.5, 2) - cy * side * between(0.8, 2.4), dy: -cy * between(0.5, 2) + cx * side * between(0.8, 2.4), dz: between(1, 2.8), gravity: 8, solid: true });
    }
  }

  /** A few flakes fall around somebody. */
  flake(x: number, y: number): void {
    this.particles.emit({ shape: Shape.Twinkle, x: x + between(-0.9, 0.9), y: y + between(-0.6, 0.6), z: between(1.2, 2), size: between(0.06, 0.11), grow: 0.04, color: any(['#ffffff', '#cfeaff']), life: between(0.6, 1), dz: between(-1.6, -0.9), dx: between(-0.4, 0.4), spin: between(-3, 3) });
  }

  /** Somebody turns into something else, or back. */
  poof(x: number, y: number): void {
    this.smoke(16, x, y, 1.25, '#ffffff', 0.34, 0.55);
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.16, x, y, z: 0.06, size: 0.3, grow: 1.5, color: '#ffd84a', life: 0.35 });
    this.stars(6, x, y, '#ffd84a');
  }

  /** Somebody lets one go, and is gone when the cloud is. */
  vanish(x: number, y: number, color: ColorRepresentation): void {
    this.smoke(18, x, y, 1.15, color, 0.36, 0.7);
    this.smoke(8, x, y, 0.6, '#ffffff', 0.26, 0.5);
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.14, x, y, z: 0.06, size: 1.3, grow: 0.2, color, life: 0.35 });
    this.stars(5, x, y, '#f4ffd8');
  }

  /** A little cloud in a happy color, that rises and falls apart. */
  mist(x: number, y: number, radius: number, color: ColorRepresentation): void {
    this.particles.emit({ shape: Shape.Area, flat: true, param: 0.1, x, y, z: 0.05, size: radius * 0.4, grow: radius, color, life: 0.35 });
    this.smoke(9, x, y, radius * 0.95, color, 0.3, 0.6);
    this.smoke(4, x, y, radius * 0.5, '#ffffff', 0.2, 0.5);
    this.scatter(5, x, y, 0.4, color, 3.4, 0.07);
  }

  /** A giant balloon goes off: rags and paper everywhere. */
  bang(x: number, y: number, radius: number, color: ColorRepresentation): void {
    this.boom(x, y, radius, color);
    this.particles.emit({ shape: Shape.Burst, param: 15, x, y, z: 0.9, size: radius * 0.35, grow: radius * 0.8, color: '#ffffff', life: 0.12, turn: Math.random() * 6 });
    this.scatter(16, x, y, 1, color, 7, 0.17);
    this.confetti(x, y, 34);
  }

  /** The end of a somersault. Lighter than an explosion. */
  touchdown(x: number, y: number, radius: number, color: ColorRepresentation): void {
    this.wave(x, y, radius, color);
    this.smoke(7, x, y, radius * 0.8, '#fff3df', 0.2, 0.4);
  }

  /** The thread of a screw, behind somebody who turns around and around. */
  thread(x: number, y: number, heading: number, turn: number, z: number): void {
    for (const [i, color] of ['#8fc4ff', '#ffffff', '#ffd84a'].entries()) {
      const at = turn + (i / 3) * Math.PI * 2;
      this.particles.emit({ shape: Shape.Puff, x: x - Math.sin(heading) * Math.cos(at) * 0.46, y: y + Math.cos(heading) * Math.cos(at) * 0.46, z: z + Math.sin(at) * 0.46, size: 0.13, grow: 0.01, color, life: 0.32, solid: true });
    }
  }

  /** The blue shield breaks into pieces, or closes around somebody again. */
  shield(x: number, y: number, broken: boolean): void {
    if (broken) {
      this.particles.emit({ shape: Shape.Bubble, x, y, z: 0.75, size: 0.95, grow: 1.35, color: '#7fdcff', life: 0.2 });
      this.scatter(9, x, y, 0.8, '#9be6ff', 4.2, 0.1);
      this.scatter(4, x, y, 0.8, '#ffffff', 3.2, 0.07);
    } else {
      this.particles.emit({ shape: Shape.Bubble, x, y, z: 0.75, size: 1.5, grow: 0.95, color: '#7fdcff', life: 0.35 });
      this.sparkle(x, y, '#7fdcff', 5);
    }
  }

  /** The air around somebody who smells. */
  whiff(x: number, y: number, radius: number, color: ColorRepresentation): void {
    const turn = Math.random() * Math.PI * 2;
    const reach = Math.sqrt(Math.random()) * radius * 0.92;
    this.particles.emit({ shape: Shape.Puff, x: x + Math.cos(turn) * reach, y: y + Math.sin(turn) * reach, z: 0.1, size: 0.08, grow: between(0.16, 0.3), color, alpha: 0.55, life: between(0.6, 1), dz: between(0.5, 1.1) });
  }

  /** Somebody loses it: the ground shakes and steam flies off. */
  rage(x: number, y: number): void {
    this.wave(x, y, 1.5, '#ff3b30');
    this.particles.emit({ shape: Shape.Burst, param: 13, x, y, z: 0.8, size: 0.5, grow: 1.5, color: '#ff5a2a', life: 0.28 });
    for (let i = 0; i < 6; i++) this.steam(x, y, 1.1, i % 2 ? 1 : -1);
  }

  /** Steam out of an ear. `side` is 1 or -1. */
  steam(x: number, y: number, z: number, side: number): void {
    this.particles.emit({ shape: Shape.Puff, x: x + side * 0.3, y, z, size: 0.07, grow: between(0.17, 0.26), color: any(['#ffffff', '#ffe3dd']), alpha: 0.9, life: between(0.35, 0.55), dx: side * between(1.6, 2.6), dz: between(0.7, 1.5), drag: 2.5 });
  }

  /** Something twinkles where nobody is. */
  glimmer(x: number, y: number): void {
    this.particles.emit({ shape: Shape.Twinkle, x: x + between(-0.38, 0.38), y: y + between(-0.2, 0.2), z: between(0.2, 1.2), size: between(0.07, 0.13), color: any(['#ffffff', '#d9ff9a']), life: between(0.3, 0.5), dz: between(0.2, 0.6), spin: between(-3, 3) });
  }

  /** A small light that rises around somebody very strong. */
  spark(x: number, y: number, floor = 0): void {
    const turn = Math.random() * Math.PI * 2;
    this.particles.emit({
      shape: Shape.Twinkle,
      x: x + Math.cos(turn) * 0.45,
      y: y + Math.sin(turn) * 0.32,
      z: floor + between(0.1, 0.5),
      size: between(0.12, 0.2),
      grow: 0.02,
      color: any(['#c06bff', '#ffd23f', '#ffffff']),
      life: between(0.35, 0.6),
      dz: between(1.6, 2.6),
    });
  }

  flame(x: number, y: number): void {
    this.particles.emit({
      shape: Shape.Puff,
      x: x + between(-0.25, 0.25),
      y: y + between(-0.15, 0.15),
      z: between(0.2, 0.9),
      size: between(0.09, 0.16),
      grow: 0,
      color: any(['#ff8a1f', '#ffc93c', '#ff5a36']),
      life: between(0.25, 0.45),
      dz: between(1, 2),
      solid: true,
    });
  }

  /** One beat of a dance: a ring that runs outwards, and notes that fly up. */
  beat(x: number, y: number, radius: number): void {
    const color = any(['#ff4f9a', '#ffd23f', '#3fd0ff', '#8f5bff']);
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.13, x, y, z: 0.06, size: 0.5, grow: radius, color, life: 0.32 });
    for (let i = 0; i < 7; i++) {
      const turn = (i / 7) * Math.PI * 2 + Math.random();
      this.particles.emit({ shape: Shape.Twinkle, x: x + Math.cos(turn) * 0.5, y: y + Math.sin(turn) * 0.5, z: between(0.4, 1), size: between(0.12, 0.22), grow: 0.03, color: any(['#ffffff', color]), life: between(0.3, 0.5), dx: Math.cos(turn) * radius * 2, dy: Math.sin(turn) * radius * 2, dz: between(0.5, 1.6), drag: 2, spin: between(-5, 5) });
    }
  }

  /** The water around a ship: waves at the bow, foam behind it, and smoke from the chimney. */
  sail(x: number, y: number, turn: number, moving: boolean, dt: number): void {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    /** A spot seen from the ship: so far ahead, so far to the side. */
    const at = (ahead: number, side: number) => ({ x: x + c * ahead - s * side, y: y + s * ahead + c * side });
    this.particles.draw({ shape: Shape.Puff, flat: true, x, y, z: 0.027, size: 1.5, color: '#3fb4e8', alpha: 0.6 });
    this.particles.draw({ shape: Shape.Ring, flat: true, param: 0.05, x, y, z: 0.028, size: 1.5, color: '#d8f3ff', alpha: 0.9 });
    for (let n = dt * (moving ? 30 : 9); n > Math.random(); n--) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.particles.emit({ shape: Shape.Puff, ...at(between(0.1, 1.15), side * between(0.45, 0.75)), z: 0.08, size: between(0.08, 0.15), grow: 0.1, color: any(['#ffffff', '#d8f3ff', '#8fd8f7']), life: between(0.3, 0.55), dx: -s * side * 1.1 - c * 0.5, dy: c * side * 1.1 - s * 0.5, dz: between(0.7, 1.6), gravity: 5 });
    }
    if (moving) for (let n = dt * 22; n > Math.random(); n--) this.particles.emit({ shape: Shape.Puff, flat: true, ...at(between(-1.5, -0.9), between(-0.5, 0.5)), z: 0.026, size: between(0.16, 0.3), grow: 0.25, color: any(['#7fd0f5', '#bfeaff', '#ffffff']), alpha: 0.75, life: between(0.6, 1.1) });
    for (let n = dt * 11; n > Math.random(); n--) this.particles.emit({ shape: Shape.Fume, param: Math.random(), ...at(-1.1, 0.27), z: 2.1, size: 0.12, grow: 0.32, color: '#6d7480', alpha: 0.6, life: between(0.6, 0.9), dx: -c * 0.6, dy: -s * 0.6, dz: 0.8 });
  }

  /** Thick smoke all around somebody, and a long trail of it behind them. `turn` is where they go. */
  fumes(x: number, y: number, turn: number, moving: boolean, color: string, dt: number): void {
    for (let n = dt * (moving ? 34 : 16); n > Math.random(); n--) {
      const back = moving ? between(0.1, 0.75) : between(-0.5, 0.5);
      const side = between(-0.42, 0.42);
      this.particles.emit({
        shape: Shape.Fume,
        param: Math.random(),
        x: x - Math.cos(turn) * back - Math.sin(turn) * side,
        y: y - Math.sin(turn) * back + Math.cos(turn) * side,
        z: between(0.16, 0.6),
        size: between(0.16, 0.28),
        grow: between(0.42, 0.72),
        color,
        alpha: 0.62,
        life: between(0.6, 1.05),
        dx: -Math.cos(turn) * 0.7,
        dy: -Math.sin(turn) * 0.7,
        dz: between(0.15, 0.6),
        drag: 1.5,
      });
    }
  }

  /** Green bubbles that come out of somebody who feels sick. */
  fizz(x: number, y: number): void {
    this.particles.emit({ shape: Shape.Bubble, x: x + between(-0.32, 0.32), y: y + between(-0.15, 0.15), z: between(0.3, 0.9), size: between(0.07, 0.15), color: any(['#8fe03a', '#c4f06a', '#5fb82a']), life: between(0.4, 0.7), dz: between(0.8, 1.6), dx: between(-0.3, 0.3) });
  }

  /** Small grey puffs that come out of somebody who stood in smoke. */
  cough(x: number, y: number): void {
    this.particles.emit({ shape: Shape.Puff, x: x + between(-0.3, 0.3), y: y + between(-0.15, 0.15), z: between(0.4, 0.95), size: between(0.09, 0.15), grow: 0.26, color: any(['#a7adb7', '#c3c8cf', '#8b919c']), alpha: 0.75, life: between(0.4, 0.7), dz: between(0.7, 1.3), dx: between(-0.3, 0.3) });
  }

  /** A party that hurts: paper in every color, up to the edge of a circle. */
  party(x: number, y: number, radius: number): void {
    for (const [i, color] of ['#ff5da2', '#ffd23f', '#3fd0ff'].entries()) this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.09, x, y, z: 0.06, size: 0.3, grow: radius * (1 - i * 0.14), color, life: 0.36, delay: i * 0.05 });
    this.particles.emit({ shape: Shape.Area, flat: true, param: 0.06, x, y, z: 0.05, size: 0.4, grow: radius, color: '#ff9ccb', alpha: 0.8, life: 0.4 });
    this.particles.emit({ shape: Shape.Burst, param: 14, x, y, z: 0.8, size: 0.5, grow: 1.7, color: '#ffffff', life: 0.16 });
    for (let i = 0; i < 54; i++) {
      const turn = Math.random() * Math.PI * 2;
      const pace = radius * between(1.2, 3.4);
      this.particles.emit({ shape: Shape.Chip, x, y, z: 0.7, size: between(0.07, 0.14), color: any(PARTY), life: between(0.6, 1.2), dx: Math.cos(turn) * pace, dy: Math.sin(turn) * pace, dz: between(2, 6), gravity: 9, drag: 1.6, spin: between(-12, 12) });
    }
  }

  /** A dark sky over a circle, and lightning in the middle of it. `side` is 1 or -1, for the camera. */
  storm(x: number, y: number, radius: number, side: number): void {
    this.particles.emit({ shape: Shape.Area, flat: true, param: 0.05, x, y, z: 0.05, size: radius * 0.8, grow: radius, color: '#6fc8ff', alpha: 0.9, life: 0.5 });
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.05, x, y, z: 0.06, size: 0.4, grow: radius, color: '#ffffff', life: 0.3 });
    // Small, high up and quickly gone, so it does not hide anybody.
    for (let i = 0; i < 5; i++) {
      this.particles.emit({ shape: Shape.Fume, param: i / 5, x: x + (i - 2) * 0.42, y, z: 3 + (i % 2) * 0.2, size: 0.4, grow: 0.55, color: '#66758f', alpha: 0.7, life: 0.4 });
    }
    for (let i = 0; i < 4; i++) {
      const turn = ((i + Math.random()) / 4) * Math.PI * 2;
      const reach = radius * between(0.45, 0.95);
      this.bolt(x + Math.cos(turn) * reach, y + Math.sin(turn) * reach, side, i * 0.07);
    }
  }

  /** Lightning strikes here. */
  bolt(x: number, y: number, side: number, delay = 0): void {
    let [at, z] = [between(-0.5, 0.5), 3.4];
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      const [to, below] = [i === steps ? 0 : between(-0.38, 0.38), 3.4 * (1 - i / steps) + 0.05];
      const [dx, dz] = [to - at, below - z];
      const length = Math.hypot(dx, dz);
      for (const [color, size, alpha] of [['#58b8ff', 0.15, 0.7], ['#ffffff', 0.07, 1]] as const) {
        this.particles.emit({ shape: Shape.Puff, x: x + side * (at + dx / 2), y, z: z + dz / 2, size, stretch: length / 2 / size + 0.6, turn: Math.atan2(dz, dx), color, alpha, life: 0.24, delay });
      }
      [at, z] = [to, below];
    }
    this.particles.emit({ shape: Shape.Burst, param: 9, x, y, z: 0.35, size: 0.3, grow: 0.95, color: '#bfe8ff', life: 0.18, delay, turn: Math.random() * 6 });
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.15, x, y, z: 0.05, size: 0.2, grow: 0.9, color: '#ffffff', life: 0.25, delay });
    for (let i = 0; i < 5; i++) {
      const turn = Math.random() * Math.PI * 2;
      this.particles.emit({ shape: Shape.Twinkle, x, y, z: 0.3, size: between(0.1, 0.18), color: any(['#ffffff', '#ffe45c', '#7fd4ff']), life: between(0.25, 0.45), delay, dx: Math.cos(turn) * between(1.5, 3.5), dy: Math.sin(turn) * between(1.5, 3.5), dz: between(1, 3), gravity: 8 });
    }
  }

  /** Golden light runs over the floor, and everything in it gets slow. */
  shine(x: number, y: number, radius: number, color: ColorRepresentation): void {
    this.particles.emit({ shape: Shape.Area, flat: true, param: 0.05, x, y, z: 0.05, size: 0.3, grow: radius, color, alpha: 0.9, life: 0.9 });
    this.particles.emit({ shape: Shape.Glow, flat: true, x, y, z: 0.045, size: 0.6, grow: radius * 1.25, color: '#fff2b0', alpha: 0.8, life: 0.8 });
    this.particles.emit({ shape: Shape.Glow, x, y, z: 0.9, size: 2, grow: 1.2, color, life: 0.6 });
    for (let i = 0; i < 14; i++) {
      const turn = (i / 14) * Math.PI * 2;
      this.particles.emit({ shape: Shape.Slice, flat: true, param: 0.12, turn, x, y, z: 0.055, size: radius * 0.4, grow: radius * between(0.8, 1), color: i % 2 ? '#ffffff' : color, alpha: 0.6, life: 0.7 });
    }
    for (let i = 0; i < 22; i++) {
      const turn = Math.random() * Math.PI * 2;
      const reach = Math.sqrt(Math.random()) * radius * 0.95;
      this.particles.emit({ shape: Shape.Twinkle, x: x + Math.cos(turn) * reach, y: y + Math.sin(turn) * reach, z: between(0.1, 0.5), size: between(0.1, 0.2), color: any([color, '#ffffff']), life: between(0.6, 1.1), delay: Math.random() * 0.3, dz: between(0.5, 1.2) });
    }
  }

  /** Everything around is pulled to the middle. */
  pull(x: number, y: number, radius: number, color: ColorRepresentation): void {
    this.particles.emit({ shape: Shape.Area, flat: true, param: 0.05, x, y, z: 0.05, size: radius, grow: radius, color, alpha: 0.55, life: 0.3 });
    for (let i = 0; i < 3; i++) this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.08, x, y, z: 0.06 + i * 0.2, size: radius, grow: 0.3, color: i % 2 ? '#ffffff' : color, life: 0.36, delay: i * 0.06 });
    for (let i = 0; i < 16; i++) {
      const turn = (i / 16) * Math.PI * 2 + between(-0.1, 0.1);
      const [cx, cy] = [Math.cos(turn), Math.sin(turn)];
      const pace = -radius * between(2, 2.8);
      this.particles.emit({ shape: Shape.Trail, flat: true, x: x + cx * radius * 0.95, y: y + cy * radius * 0.95, z: 0.4, size: 0.08, stretch: 5, turn: turn + Math.PI, color: any(['#ffffff', color]), life: between(0.24, 0.34), dx: cx * pace, dy: cy * pace });
    }
  }

  /** Two arms that go around like the blades of a propeller. */
  whirl(x: number, y: number, radius: number, color: ColorRepresentation, turn: number): void {
    for (const half of [0, Math.PI]) this.particles.emit({ shape: Shape.Slice, flat: true, param: 1.5, x, y, z: 0.5, size: radius * 0.92, grow: radius, color, alpha: 0.75, life: 0.2, turn: turn + half, spin: 15 });
    this.particles.emit({ shape: Shape.Ring, flat: true, param: 0.05, x, y, z: 0.07, size: radius * 0.75, grow: radius, color: '#ffffff', alpha: 0.9, life: 0.24 });
    this.smoke(3, x, y, radius * 0.55, '#fff3df', 0.16, 0.35);
  }

  /** Time runs backwards from one place to another: a line of zeros and ones. */
  undo(fromX: number, fromY: number, x: number, y: number): void {
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      this.digit(fromX + (x - fromX) * t + between(-0.15, 0.15), fromY + (y - fromY) * t + between(-0.15, 0.15), between(0.3, 1.1), { delay: t * 0.12, life: 0.55, dz: between(0.2, 0.8) });
    }
    this.wave(x, y, 1.2, CODE);
  }

  /** A pile of snow flies up. */
  snowfall(x: number, y: number, radius: number): void {
    this.splat(x, y, radius, '#eaf6ff');
    this.smoke(14, x, y, radius * 0.9, '#ffffff', 0.32, 0.7);
    for (let i = 0; i < 16; i++) this.flake(x + between(-radius, radius) * 0.6, y + between(-radius, radius) * 0.5);
  }

  confetti(x: number, y: number, count = 46): void {
    for (let i = 0; i < count; i++) {
      const turn = Math.random() * Math.PI * 2;
      const pace = between(0.5, 5);
      this.particles.emit({
        shape: Shape.Chip,
        x,
        y,
        z: 0.6,
        size: between(0.07, 0.13),
        color: any(PARTY),
        life: between(1.1, 2),
        dx: Math.cos(turn) * pace,
        dy: Math.sin(turn) * pace,
        dz: between(4, 9),
        gravity: 8,
        drag: 1.4,
        spin: between(-12, 12),
      });
    }
  }
}
