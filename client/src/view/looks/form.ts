// Arms, legs and the upper body are soft tubes around a line. Clothes are layers on top of
// them, with thick edges, folds, seams and pockets. That is where all the details come from.

import { BufferAttribute, type BufferGeometry, Color, type ColorRepresentation, Vector3 } from 'three';
import { type Bind, close, ease, flip, paint, type Rib, ribbon, type Sculpture, sheet, steps } from '../sculpt.ts';

const { abs, cos, max, min, PI, sin } = Math;

/** One slice of a tube at a height: its middle, and how far it goes to the side, to the front and to the back. */
export interface Slice {
  y: number;
  x?: number;
  z?: number;
  wide: number;
  front?: number;
  back?: number;
}

/** A fold in the cloth around a spot. `turn` in degrees: 0 lies flat, 90 goes up. */
export interface Crease {
  a: number;
  y: number;
  long: number;
  turn?: number;
  deep?: number;
}

type ByAngle = number | ((a: number) => number);

export class Form {
  /** Which bones move it. */
  readonly bind: Bind;
  private readonly slices: Required<Slice>[];
  private readonly power: number;

  /** Slices go from below to the top. `power` 2 is round, 3 has flatter sides. */
  constructor(slices: Slice[], bind: Bind, power = 2.2) {
    this.slices = slices.map(({ y, wide, x = 0, z = 0, front = wide, back = front }) => ({ y, x, z, wide, front, back }));
    this.bind = bind;
    this.power = power;
  }

  /** The slice at a height, softly between the given ones. */
  slice(y: number): Required<Slice> {
    const all = this.slices;
    const last = all.length - 1;
    if (y <= all[0].y) return all[0];
    if (y >= all[last].y) return all[last];
    let i = 1;
    while (all[i].y < y) i++;
    const [p, a, b, n] = [all[max(0, i - 2)], all[i - 1], all[i], all[min(last, i + 1)]];
    const gap = b.y - a.y;
    const t = (y - a.y) / gap;
    const soft = (key: 'x' | 'z' | 'wide' | 'front' | 'back'): number => {
      const before = a === p ? (b[key] - a[key]) / gap : (b[key] - p[key]) / (b.y - p.y);
      const after = b === n ? (b[key] - a[key]) / gap : (n[key] - a[key]) / (n.y - a.y);
      const [t2, t3] = [t * t, t * t * t];
      return (2 * t3 - 3 * t2 + 1) * a[key] + (t3 - 2 * t2 + t) * gap * before + (3 * t2 - 2 * t3) * b[key] + (t3 - t2) * gap * after;
    };
    return { y, x: soft('x'), z: soft('z'), wide: soft('wide'), front: soft('front'), back: soft('back') };
  }

  /** A spot on the surface. Angle 0 is the front, a quarter turn is the character's left. */
  at(a: number, y: number, out = 0): Vector3 {
    const { x, z, wide, front, back } = this.slice(y);
    const [u, v] = [sin(a), cos(a)];
    const far = (abs(u) ** this.power + abs(v) ** this.power) ** (-1 / this.power);
    return new Vector3(x + u * far * (wide + out), y, z + v * far * ((v > 0 ? front : back) + out));
  }

  /** Which way is out at a spot. */
  out(a: number, y: number): Vector3 {
    const e = 0.004;
    const across = this.at(a + 0.05, y).sub(this.at(a - 0.05, y));
    const up = this.at(a, y + e).sub(this.at(a, y - e));
    if (up.lengthSq() < 1e-9) up.set(0, 1, 0);
    return up.cross(across).normalize();
  }
}

/** The color of cloth in the light and in the shade. Shade gets a bit violet, light a bit warm. */
export function tone(color: Color, light: number): Color {
  if (light >= 0) return color.clone().lerp(new Color('#fff6e6'), min(1, light));
  const d = min(0.9, -light);
  return new Color(color.r * (1 - d), color.g * (1 - d * 1.08), color.b * (1 - d * 0.86));
}

export interface Layer {
  color: ColorRepresentation;
  /** Heights of the lower and the upper edge. They can go up and down around the body. */
  from: ByAngle;
  to: ByAngle;
  /** Only a part of the way round: from one angle to another, for every height from 0 (below) to 1. */
  arc?: [number, number] | ((t: number) => [number, number]);
  /** How far it is off the body. */
  out?: number | ((a: number, t: number) => number);
  /** How thick the edges look. 0 has no visible edge. */
  thick?: number;
  creases?: Crease[];
  /** More shadow: 0 to 1. */
  dark?: (a: number, y: number, t: number) => number;
  /** How much darker it gets to the lower end. */
  fade?: number;
  shine?: number;
  line?: number;
  /** Fewer or more points than usual. */
  fine?: number;
  /** Knitted lines: how many go around. */
  knit?: number;
  bind?: Bind;
}

const value = (v: ByAngle, a: number): number => (typeof v === 'number' ? v : v(a));

/** Puts a piece of cloth around a form. */
export function wear(model: Sculpture, form: Form, layer: Layer): void {
  const { color, from, to, arc, out = 0.012, thick = 0.012, creases = [], dark, fade = 0.2, shine = 0.05, line = 1, fine = 1, knit = 0, bind = form.bind } = layer;
  const base = new Color(color);
  const tall = abs(value(to, 0) - value(from, 0));
  const { wide } = form.slice((value(to, 0) + value(from, 0)) / 2);
  const [a0, a1] = typeof arc === 'function' ? arc(0.5) : (arc ?? [-PI, PI]);
  const rim = min(0.3, 0.011 / max(0.02, tall));

  /** Where the lines of points are. Below 0 and above 1 is the edge that goes back to the body. */
  const marks = (count: number, edge: number, ends: boolean): number[] => {
    const inside = Array.from({ length: count + 1 }, (_, i) => (close() && thick && ends ? edge + (i / count) * (1 - 2 * edge) : i / count));
    if (!ends || !thick) return inside;
    return close() ? [-1, 0, ...inside, 1, 2] : [-1, ...inside, 2];
  };
  const rows = marks(steps(max(2, min(14, tall * 34)) * fine, 2), rim, true);
  const around = steps(max(10, min(34, (wide * 90 + 12) * ((a1 - a0) / (PI * 2)))) * fine * (knit ? 1.6 : 1), arc ? 3 : 8);
  const columns = marks(around, min(0.3, 0.011 / max(0.02, wide * (a1 - a0))), arc !== undefined);

  const colors: Color[] = [];
  const shape = sheet(
    columns.length - 1,
    rows.length - 1,
    (u, v) => {
      const [c, r] = [columns[Math.round(u * (columns.length - 1))], rows[Math.round(v * (rows.length - 1))]];
      const [s, t] = [min(1, max(0, c)), min(1, max(0, r))];
      const [left, right] = typeof arc === 'function' ? arc(t) : (arc ?? [-PI, PI]);
      const a = left + (right - left) * s;
      const [low, high] = [value(from, a), value(to, a)];
      const y = low + (high - low) * t;
      const inner = c < 0 || c > 1 || r < 0 || r > 1;
      let [lift, light] = [typeof out === 'number' ? out : out(a, t), 0];
      for (const crease of creases) {
        const turn = ((crease.turn ?? 0) * PI) / 180;
        let da = a - crease.a;
        da -= Math.round(da / (PI * 2)) * PI * 2;
        const [dx, dy] = [da * wide, y - crease.y];
        const along = (dx * cos(turn) + dy * sin(turn)) / (crease.long / 2);
        const off = (dy * cos(turn) - dx * sin(turn)) / 0.017;
        const strength = max(0, 1 - along * along) * (crease.deep ?? 1);
        // A groove with a soft roll of cloth over it.
        const [groove, roll] = [Math.exp(-off * off) * strength, Math.exp(-((off - 1.7) ** 2)) * strength];
        lift += roll * 0.009 - groove * 0.007;
        light += roll * 0.1 - groove * 0.34;
      }
      if (knit) light += cos(a * knit) * 0.07 - 0.03;
      const nearEdge = thick > 0 && !inner && (r <= 0 || r >= 1 || (arc !== undefined && (c <= 0 || c >= 1)));
      light -= fade * (1 - ease(0, 0.85, t)) + (dark?.(a, y, t) ?? 0) * 0.55;
      if (inner) light = -0.5;
      else if (nearEdge) light += 0.13;
      colors.push(tone(base, light + 0.03));
      return form.at(a, y, inner ? lift - thick : lift);
    },
  );
  // The seam at the back: light runs over it as if it was not there.
  if (!arc) closeSeam(shape, columns.length);
  paint(shape, (_, i) => colors[i]);
  outward(shape, form);
  model.add(0, shape, null, { bind, shine, line });
}

function closeSeam(shape: BufferGeometry, wide: number): void {
  const normal = shape.getAttribute('normal');
  const [a, b] = [new Vector3(), new Vector3()];
  for (let i = 0; i < normal.count; i += wide) {
    a.fromBufferAttribute(normal, i).add(b.fromBufferAttribute(normal, i + wide - 1)).normalize();
    normal.setXYZ(i, a.x, a.y, a.z);
    normal.setXYZ(i + wide - 1, a.x, a.y, a.z);
  }
}

/** Turns a sheet around when its good side is inside. */
function outward(shape: BufferGeometry, form: Form): void {
  const [position, normal] = [shape.getAttribute('position'), shape.getAttribute('normal')];
  let sum = 0;
  for (let i = 0; i < position.count; i++) {
    const { x, z } = form.slice(position.getY(i));
    sum += (position.getX(i) - x) * normal.getX(i) + (position.getZ(i) - z) * normal.getZ(i);
  }
  if (sum < 0) turnOver(shape);
}

export function turnOver(shape: BufferGeometry): void {
  flip(shape);
  const normal = shape.getAttribute('normal') as BufferAttribute;
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
}

export interface Trace {
  color: ColorRepresentation;
  wide?: number;
  thick?: number;
  out?: number;
  shine?: number;
  line?: number;
  /** Thinner to the ends. */
  sharp?: boolean;
  bind?: Bind;
}

/** A band, seam, zip or strap along spots on a form, each an angle and a height. */
export function trace(model: Sculpture, form: Form, points: [a: number, y: number, out?: number][], o: Trace): void {
  const { color, wide = 0.006, thick = wide * 0.6, out = 0.014, shine = 0.05, line = 0, sharp = false, bind = form.bind } = o;
  const count = steps((points.length - 1) * (points.length > 2 ? 4 : 2) + 1, points.length - 1);
  const ribs: Rib[] = [];
  const tint = new Color(color);
  for (let i = 0; i <= count; i++) {
    const t = (i / count) * (points.length - 1);
    const n = min(points.length - 2, Math.floor(t));
    const f = t - n;
    const pick = (k: 0 | 1 | 2): number => {
      const get = (j: number) => points[min(points.length - 1, max(0, j))][k] ?? out;
      const [p, a, b, q] = [get(n - 1), get(n), get(n + 1), get(n + 2)];
      return a + 0.5 * f * (b - p + f * (2 * p - 5 * a + 4 * b - q + f * (3 * (a - b) + q - p)));
    };
    const [a, y] = [pick(0), pick(1)];
    const thin = sharp ? 0.15 + 0.85 * sin(PI * min(1, max(0, i / count))) : 1;
    ribs.push({ at: form.at(a, y, pick(2)), out: form.out(a, y), wide: wide * thin, thick: thick * thin, color: tint });
  }
  model.add(0, ribbon(ribs, 6), null, { bind, shine, line });
}

/** Small stitches along a line. Only seen from close by. */
export function stitch(model: Sculpture, form: Form, from: [number, number], to: [number, number], count: number, color: ColorRepresentation, out = 0.016): void {
  if (!close()) return;
  for (let i = 0; i < count; i++) {
    const [s, e] = [(i + 0.2) / count, (i + 0.78) / count];
    const spot = (t: number): [number, number] => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    trace(model, form, [spot(s), spot(e)], { color, wide: 0.0032, thick: 0.002, out });
  }
}

/** A flat thing that lies on a surface: `x` and `y` are how far from its middle, `out` how far off. */
export type Spot = (x: number, y: number, out: number) => Vector3;

export const spotOn = (form: Form, a: number, y: number, turn = 0): Spot => {
  const { wide } = form.slice(y);
  const [c, s] = [cos((turn * PI) / 180), sin((turn * PI) / 180)];
  return (dx, dy, out) => form.at(a + (dx * c - dy * s) / wide, y + dx * s + dy * c, out);
};

/** Outlines for flat things: how far the edge is in a direction. */
export const outline = {
  /** `power` 2 is an oval, 6 is a box with round corners. */
  box: (wide: number, tall: number, power = 6) => (a: number): [number, number] => {
    const [u, v] = [sin(a), cos(a)];
    const far = (abs(u) ** power + abs(v) ** power) ** (-1 / power);
    return [(u * far * wide) / 2, (v * far * tall) / 2];
  },
  star: (size: number, points = 5, deep = 0.45) => (a: number): [number, number] => {
    const t = abs((((a * points) / (PI * 2)) % 1) * 2 - 1);
    const far = size * (deep + (1 - deep) * t ** 1.25);
    return [sin(a) * far, cos(a) * far];
  },
  heart: (size: number) => (a: number): [number, number] => [size * sin(a) ** 3, size * (0.81 * cos(a) - 0.31 * cos(2 * a) - 0.12 * cos(3 * a) - 0.06 * cos(4 * a))],
  /** A pocket: flat above, pointed below. */
  shield: (wide: number, tall: number) => (a: number): [number, number] => {
    const [u, v] = [sin(a), cos(a)];
    const far = (abs(u) ** 5 + abs(v) ** 5) ** (-1 / 5);
    const x = (u * far * wide) / 2;
    return [x, (v * far * tall) / 2 - (v < 0 ? (1 - (2 * abs(x)) / wide) * tall * 0.16 : 0)];
  },
};

export interface Piece {
  color: ColorRepresentation;
  /** How thick it is, and how much rounder in the middle. */
  thick?: number;
  dome?: number;
  /** How far under it starts. */
  out?: number;
  shine?: number;
  line?: number;
  fine?: number;
  bind: Bind;
}

/** A pocket, badge, buckle or patch: a flat thing with an outline that follows what is under it. */
export function piece(model: Sculpture, spot: Spot, edge: (a: number) => [number, number], o: Piece): void {
  const { color, thick = 0.01, dome = 0, out = 0.012, shine = 0.05, line = 0.5, fine = 1, bind } = o;
  const base = new Color(color);
  const around = steps(24 * fine, 8);
  const rings = close() ? [0, 0.5, 0.86, 1, 1.03] : [0, 0.7, 1, 1.03];
  const shape = sheet(
    around,
    rings.length - 1,
    (u, v) => {
      const r = rings[Math.round(v * (rings.length - 1))];
      const [x, y] = edge(u * PI * 2);
      const height = r > 1 ? -0.006 : thick * (r === 1 ? 0.62 : 1) + dome * (1 - r * r);
      return spot(x * r, y * r, out + height);
    },
    true,
  );
  const [p, n] = [spot(0, 0, out + 0.05).sub(spot(0, 0, out)), new Vector3()];
  const normal = shape.getAttribute('normal');
  for (let i = 0; i < around; i++) n.add(new Vector3().fromBufferAttribute(normal, around + i));
  if (n.dot(p) < 0) turnOver(shape);
  for (let i = 0; i < around; i++) normal.setXYZ(i, ...(p.clone().normalize().toArray() as [number, number, number]));
  paint(shape, (_, i) => {
    const r = rings[Math.floor(i / around)];
    const high = edge(((i % around) / around) * PI * 2)[1] > 0 ? 1 : -1;
    return tone(base, r > 1 ? -0.4 : r === 1 ? 0.1 + 0.12 * high : 0.02 + 0.05 * high * r);
  });
  model.add(0, shape, null, { bind, shine, line });
}

/** Bones for something that belongs to one bone only. */
export const only = (bone: number): Bind => () => [bone, bone, 0];

/** Everything from below `middle - soft` moves with bone `low`, from above `middle + soft` with bone `high`. */
export const between = (low: number, high: number, middle: number, soft: number): Bind => ({ y }) => [low, high, ease(middle - soft, middle + soft, y)];

