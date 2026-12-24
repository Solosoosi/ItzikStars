// Shows on the ground what an attack will hit, before you let go.

import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, GreaterDepth, Mesh, MeshBasicMaterial } from 'three';
import type { Ability, ShootAbility } from '../../../shared/brawlers/types.ts';
import { WALL_AWAY } from '../../../shared/config.ts';
import { toRad } from '../../../shared/math.ts';
import { inRow } from '../../../shared/sim/abilities.ts';
import { blocksShots, blocksWalking, type Grid, isBreakable } from '../../../shared/sim/grid.ts';
import { bounce, glide, sizeOf, splashOf, wallTiles } from '../../../shared/sim/world.ts';
import { type Particles, Shape } from './particles.ts';

const TRIANGLES = 96;
const FLOOR = 0.045;

export interface AimedShot {
  /** null while running with the football: then it is a kick. */
  ability: Ability | null;
  x: number;
  y: number;
  /** Heading in radians. */
  heading: number;
  /** How far away the aimed spot is, in tiles. */
  distance: number;
  color: string;
  strength: number;
}

export class AimView {
  readonly mesh: Mesh;
  private readonly grid: Grid;
  private readonly particles: Particles;
  private readonly geometry = new BufferGeometry();
  private readonly places = new BufferAttribute(new Float32Array(TRIANGLES * 9), 3);
  private readonly colors = new BufferAttribute(new Float32Array(TRIANGLES * 12), 4);
  private readonly material = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: 2 });
  /** The same, but only where a bush or a wall is in front of it. */
  private readonly behind = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: 2, opacity: 0.85, depthFunc: GreaterDepth });
  private readonly color = new Color();
  private corners = 0;

  constructor(grid: Grid, particles: Particles) {
    this.grid = grid;
    this.particles = particles;
    this.places.setUsage(DynamicDrawUsage);
    this.colors.setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('position', this.places);
    this.geometry.setAttribute('color', this.colors);
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    const through = new Mesh(this.geometry, this.behind);
    through.frustumCulled = false;
    through.renderOrder = 8;
    this.mesh.add(through);
    this.mesh.visible = false;
  }

  hide(): void {
    this.mesh.visible = false;
  }

  show(shot: AimedShot): void {
    const { ability, x, y, heading, distance, color, strength } = shot;
    this.corners = 0;
    this.color.set(color);
    const near = 0.2 * strength;
    const far = 0.62 * strength;
    if (!ability) this.lane(x, y, heading, 6, 0.3, near, far);
    else {
      switch (ability.kind) {
        case 'shoot': {
          const wide = ability.spread ?? 0;
          if (ability.meets) this.meeting(x, y, heading, distance, ability, near, far, strength);
          else if ((ability.bullets ?? 1) > 1 && wide >= 8) {
            this.fan(x, y, heading, toRad(wide >= 300 ? 360 : wide + 5), ability.range + (ability.size ?? 0.18), ability.breaksWalls ?? false, near, far);
          } else {
            // As wide as the shot itself, and until where its tip gets.
            const size = ability.size ?? 0.18;
            const end = this.path(x, y, heading, ability.range + size, (at) => (ability.farDamage ? sizeOf(ability, ability.range - at) : size), ability, near, far);
            const { splits, skips } = ability;
            for (let n = 0; skips && n < skips.times; n++) {
              const away = (ability.range * (n + 1)) / skips.times;
              if (away > Math.hypot(end.x - x, end.y - y) + 0.3) break;
              this.particles.draw({ shape: Shape.Area, flat: true, param: 0.05, x: x + Math.cos(heading) * away, y: y + Math.sin(heading) * away, z: FLOOR, size: splashOf(ability, n), color, alpha: strength * 0.8 });
            }
            if (splits?.count === 2) {
              // Two pieces roll off to the sides.
              for (const side of [-1, 1]) this.path(end.x, end.y, end.heading + (side * Math.PI) / 2, splits.range, () => splits.size ?? 0.18, splits, far * 0.6, near);
            } else if (splits) this.particles.draw({ shape: Shape.Area, flat: true, param: 0.05, x: end.x, y: end.y, z: FLOOR, size: splits.range, color, alpha: strength * 0.8 });
          }
          break;
        }
        case 'punch':
          this.fan(x, y, heading, toRad(Math.min(360, ability.angle)), ability.range, false, near, far);
          break;
        case 'dash':
          if (ability.teleport) this.target(x, y, heading, distance, ability.range, ability.radius || 0.6, color, strength, false);
          else if (ability.jump) {
            this.target(x, y, heading, distance, ability.range, ability.radius || (ability.damage ? 1.5 : 0.6), color, strength);
            const { drops } = ability;
            if (drops) this.particles.draw({ shape: Shape.Area, flat: true, param: 0.05, x, y, z: FLOOR, size: drops.scatter + drops.radius, color, alpha: strength });
          } else {
            const end = this.grid.cast(x, y, x + Math.cos(heading) * ability.range, y + Math.sin(heading) * ability.range, (t) =>
              blocksWalking(t) && !(ability.breaksWalls && isBreakable(t)),
            );
            this.lane(x, y, heading, end ? Math.hypot(end.x - x, end.y - y) : ability.range, 0.5, near, far);
            const { drops } = ability;
            if (drops) this.particles.draw({ shape: Shape.Area, flat: true, param: 0.05, x, y, z: FLOOR, size: drops.scatter + drops.radius, color, alpha: strength });
          }
          break;
        case 'throw':
          if (ability.row) {
            const away = Math.min(distance, ability.range);
            const middle = { x: x + Math.cos(heading) * away, y: y + Math.sin(heading) * away };
            this.particles.draw({ shape: Shape.Ring, flat: true, param: 0.012, x, y, z: FLOOR, size: ability.range, color, alpha: 0.4 * strength });
            for (let n = 0; n < (ability.count ?? 1); n++) {
              const spot = n ? inRow(middle, (heading * 180) / Math.PI, ability, n) : middle;
              this.particles.draw({ shape: Shape.Area, flat: true, param: 0.05, ...spot, z: FLOOR, size: ability.radius, color, alpha: strength });
            }
            break;
          }
          this.target(x, y, heading, distance, ability.range, ability.radius + ((ability.count ?? 1) > 1 ? (ability.scatter ?? 1.5) : 0), color, strength);
          break;
        case 'summon':
          if (ability.wall) {
            const away = Math.min(Math.max(distance, WALL_AWAY), ability.range);
            this.particles.draw({ shape: Shape.Ring, flat: true, param: 0.012, x, y, z: FLOOR, size: ability.range, color, alpha: 0.4 * strength });
            for (const { column, row } of wallTiles(x + Math.cos(heading) * away, y + Math.sin(heading) * away, heading, ability.count)) {
              if (!blocksWalking(this.grid.tile(column, row))) this.lane(column + 0.05, row + 0.5, 0, 0.9, 0.45, far, far);
            }
            break;
          }
          this.target(x, y, heading, distance, ability.range, ability.heals?.radius ?? 0.6, color, strength);
          break;
        case 'buff':
          this.particles.draw({ shape: Shape.Area, flat: true, param: 0.06, x, y, z: FLOOR, size: Math.max(0.9, ability.radius ?? 0, ability.dance?.radius ?? 0), color, alpha: strength });
          break;
      }
    }
    this.geometry.setDrawRange(0, this.corners);
    this.places.needsUpdate = true;
    this.colors.needsUpdate = true;
    this.mesh.visible = this.corners > 0;
  }

  private corner(x: number, y: number, alpha: number): void {
    if (this.corners >= TRIANGLES * 3) return;
    this.places.setXYZ(this.corners, x, FLOOR, y);
    this.colors.setXYZW(this.corners, this.color.r, this.color.g, this.color.b, alpha);
    this.corners++;
  }

  /** `half` is how far it goes to both sides, and `end` the same at the other end. */
  private lane(x: number, y: number, heading: number, length: number, half: number, near: number, far: number, end = half): void {
    const [cx, cy] = [Math.cos(heading), Math.sin(heading)];
    const [sx, sy] = [-cy * half, cx * half];
    const [fx, fy] = [-cy * end, cx * end];
    const [ex, ey] = [x + cx * length, y + cy * length];
    this.corner(x + sx, y + sy, near);
    this.corner(ex + fx, ey + fy, far);
    this.corner(ex - fx, ey - fy, far);
    this.corner(x + sx, y + sy, near);
    this.corner(ex - fx, ey - fy, far);
    this.corner(x - sx, y - sy, near);
  }

  /** Follows a bullet until it stops, including bounces. Returns where that is. */
  private path(
    x: number,
    y: number,
    heading: number,
    range: number,
    half: (at: number) => number,
    bullet: { bounces?: number; breaksWalls?: boolean },
    near: number,
    far: number,
  ): { x: number; y: number; heading: number } {
    const b = { x, y, dx: Math.cos(heading), dy: Math.sin(heading) };
    let bounces = bullet.bounces ?? 0;
    let start = { x, y, at: 0 };
    const alpha = (at: number) => near + (far - near) * (at / range);
    const finish = (at: number) => {
      const length = Math.hypot(b.x - start.x, b.y - start.y);
      if (length > 0.05) this.lane(start.x, start.y, Math.atan2(b.y - start.y, b.x - start.x), length, half(start.at), alpha(start.at), alpha(at), half(at));
      start = { x: b.x, y: b.y, at };
    };
    // From the top of a wall it flies over that wall.
    let high = blocksShots(this.grid.tileAt(x, y));
    for (let at = 0.1; at <= range; at += 0.1) {
      const [fromX, fromY] = [b.x, b.y];
      b.x += b.dx * 0.1;
      b.y += b.dy * 0.1;
      high &&= blocksShots(this.grid.tileAt(b.x, b.y));
      if (high || !this.grid.stopsShot(b.x, b.y, b.dx, b.dy, (t) => blocksShots(t) && !(bullet.breaksWalls && isBreakable(t)))) continue;
      if (bounces-- <= 0) {
        [b.x, b.y] = [fromX, fromY];
        break;
      }
      bounce(this.grid, b, fromX, fromY);
      finish(at);
    }
    finish(range);
    return { x: b.x, y: b.y, heading: Math.atan2(b.dy, b.dx) };
  }

  /** Curves that open wide and close again at the aimed spot. */
  private meeting(x: number, y: number, heading: number, distance: number, ability: ShootAbility, near: number, far: number, strength: number): void {
    const reach = Math.min(ability.range + 0.4, Math.max(2.6, distance));
    const count = ability.bullets ?? 1;
    const pieces = Math.floor(TRIANGLES / 2 / count);
    for (let i = 0; i < count; i++) {
      const bend = toRad((count === 1 ? 0 : i / (count - 1) - 0.5) * (ability.spread ?? 0));
      const b = { x, y, dx: Math.cos(heading + bend), dy: Math.sin(heading + bend), bend, reach };
      for (let n = 0; n < pieces; n++) {
        const [fromX, fromY] = [b.x, b.y];
        glide(b, reach / pieces);
        if (this.grid.cast(fromX, fromY, b.x, b.y, blocksShots)) break;
        const alpha = near + (far - near) * (n / pieces);
        this.lane(fromX, fromY, Math.atan2(b.y - fromY, b.x - fromX), Math.hypot(b.x - fromX, b.y - fromY), ability.size ?? 0.18, alpha, alpha);
      }
    }
    this.particles.draw({ shape: Shape.Area, flat: true, param: 0.08, x: x + Math.cos(heading) * reach, y: y + Math.sin(heading) * reach, z: FLOOR, size: 0.6, color: this.color, alpha: strength });
  }

  private fan(x: number, y: number, heading: number, wide: number, range: number, through: boolean, near: number, far: number): void {
    const rays = Math.max(8, Math.min(48, Math.round(wide * 16)));
    const reach = (turn: number): [number, number, number] => {
      const [ex, ey] = [x + Math.cos(turn) * range, y + Math.sin(turn) * range];
      const wall = this.grid.cast(x, y, ex, ey, (t) => blocksShots(t) && !(through && isBreakable(t)));
      if (!wall) return [ex, ey, far];
      return [wall.x, wall.y, near + (far - near) * (Math.hypot(wall.x - x, wall.y - y) / range)];
    };
    let last = reach(heading - wide / 2);
    for (let i = 1; i <= rays; i++) {
      const next = reach(heading - wide / 2 + (wide * i) / rays);
      this.corner(x, y, near);
      this.corner(...last);
      this.corner(...next);
      last = next;
    }
  }

  private target(x: number, y: number, heading: number, distance: number, range: number, radius: number, color: string, strength: number, flies = true): void {
    const reach = Math.min(distance, range);
    const tx = x + Math.cos(heading) * reach;
    const ty = y + Math.sin(heading) * reach;
    this.particles.draw({ shape: Shape.Ring, flat: true, param: 0.012, x, y, z: FLOOR, size: range, color, alpha: 0.4 * strength });
    this.particles.draw({ shape: Shape.Area, flat: true, param: 0.07, x: tx, y: ty, z: FLOOR, size: radius, color, alpha: strength });
    if (!flies) return;
    // Dots along the way show that it flies over walls.
    const dots = Math.floor(reach / 0.7);
    for (let i = 1; i < dots; i++) {
      const t = i / dots;
      this.particles.draw({
        shape: Shape.Glow,
        x: x + (tx - x) * t,
        y: y + (ty - y) * t,
        z: 0.5 + Math.sin(t * Math.PI) * (1.3 + reach * 0.24),
        size: 0.13,
        color,
        alpha: strength,
      });
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.behind.dispose();
  }
}
