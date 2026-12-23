// Ready-made effects: muzzle flashes, explosions, sparkles, confetti...

import type { ColorRepresentation } from 'three';
import { type Particles, Shape } from './particles.ts';

const PARTY = ['#ffc93c', '#ff5d5d', '#2f9bff', '#4ade5b', '#c77dff', '#ffffff'];
const any = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
const between = (min: number, max: number): number => min + Math.random() * (max - min);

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
