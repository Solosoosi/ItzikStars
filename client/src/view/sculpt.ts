// A small toolbox for building models out of simple shapes. All shapes of a model
// are melted into one mesh, so a whole character costs the phone a single draw.

import {
  type Box3,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  CatmullRomCurve3,
  Color,
  type ColorRepresentation,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  LatheGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  SplineCurve,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export type Triple = [number, number, number];

export interface Placement {
  at?: Triple;
  /** Rotation in degrees. */
  turn?: Triple;
  size?: number | Triple;
  /** How much it shines: 0 is cloth, 0.3 is skin, 1 is metal or a wet eye. */
  shine?: number;
  /** 0 draws no dark line around it. For small things like the shine in an eye. */
  line?: number;
  /** How much darker the lower side is painted. */
  shade?: number;
  /** For soft things that more than one bone moves. The shape is then placed from the ground up, not from a bone. */
  bind?: Bind;
}

/** Two bones for a spot, and how much of it belongs to the second one (0 to 1). */
export type Bind = (spot: Vector3) => [first: number, second: number, share: number];

// ------------------------------------------------------------------ shapes

let fine = 1;

/** For everything in a match: seen from far away, and drawn a hundred times. */
export const FAR = 0.6;

/** Whether small things like stitches can be seen at all. */
export const close = (): boolean => fine >= 1;

/** Builds something with rounder or simpler shapes. FAR is for matches, 1 for small pictures, 2 for close-ups. */
export function withDetail<T>(factor: number, build: () => T): T {
  const before = fine;
  fine = factor;
  try {
    return build();
  } finally {
    fine = before;
  }
}

/** How many corners a round thing of this size needs to look round. */
const corners = (radius: number, wanted = 0): number =>
  Math.max(5, Math.round(Math.min(30, Math.max(Math.min(wanted, 12), 5.6 + Math.abs(radius) * 58)) * fine));

export const ball = (radius: number, detail = 0): BufferGeometry => {
  const around = corners(radius, Math.min(detail, 18));
  return new SphereGeometry(radius, around, Math.max(fine < 1 ? 4 : 6, Math.round(around * 0.66)));
};

/** A sausage standing up. `length` is the straight part. */
export const pill = (radius: number, length: number, detail = 0): BufferGeometry =>
  new CapsuleGeometry(radius, length, Math.max(2, Math.round((2 + radius * 16) * fine)), corners(radius, detail));

export const block = (width: number, height: number, depth: number, round = 0.04): BufferGeometry => {
  const edge = Math.min(round, width / 2, height / 2, depth / 2);
  if (fine < 1) return brick(width, height, depth, edge);
  return new RoundedBoxGeometry(width, height, depth, Math.round((Math.max(width, height, depth) > 0.3 ? 2 : 1) * fine), edge);
};

/**
 * A box with its edges cut off. The light runs smoothly from one side to the next, so from far
 * away the edges look round. It has 44 triangles, a really round one has hundreds.
 */
function brick(width: number, height: number, depth: number, edge: number): BufferGeometry {
  const half = [width / 2, height / 2, depth / 2];
  const points: number[] = [];
  const lights: number[] = [];
  const faces: number[] = [];
  // Every corner of the box has three points, one on each side that meets there.
  const at = (corner: number, axis: number) => corner * 3 + axis;
  for (let corner = 0; corner < 8; corner++) {
    const sign = [0, 1, 2].map((a) => ((corner >> a) & 1 ? 1 : -1));
    for (let axis = 0; axis < 3; axis++) {
      for (let a = 0; a < 3; a++) {
        points.push(sign[a] * (half[a] - (a === axis ? 0 : edge)));
        lights.push(a === axis ? sign[a] : 0);
      }
    }
  }
  const place = (i: number) => new Vector3(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
  // Which way round a triangle goes decides which side of it you see: always the outside.
  const face = (a: number, b: number, c: number) => {
    const out = place(b).sub(place(a)).cross(place(c).sub(place(a)));
    if (out.dot(place(a).add(place(b)).add(place(c))) > 0) faces.push(a, b, c);
    else faces.push(a, c, b);
  };
  const quad = (a: number, b: number, c: number, d: number) => {
    face(a, b, c);
    face(a, c, d);
  };
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [1 << ((axis + 1) % 3), 1 << ((axis + 2) % 3)];
    for (const side of [0, 1 << axis]) quad(at(side, axis), at(side + u, axis), at(side + u + v, axis), at(side + v, axis));
    // The four long edges that run along this axis.
    const [p, q] = [(axis + 1) % 3, (axis + 2) % 3];
    for (const corner of [0, u, v, u + v]) quad(at(corner, p), at(corner + (1 << axis), p), at(corner + (1 << axis), q), at(corner, q));
  }
  for (let corner = 0; corner < 8; corner++) face(at(corner, 0), at(corner, 1), at(corner, 2));
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  shape.setAttribute('normal', new BufferAttribute(new Float32Array(lights), 3));
  shape.setIndex(faces);
  return shape;
}

export const tube = (top: number, bottom: number, height: number, detail = 0): BufferGeometry =>
  new CylinderGeometry(top, bottom, height, corners(Math.max(top, bottom), Math.min(detail, 20)));

/** `sides` of 6 or less stay sharp on purpose. */
export const cone = (radius: number, height: number, sides = 0): BufferGeometry =>
  new ConeGeometry(radius, height, sides && sides <= 6 ? sides : corners(radius, sides));

/** A lying ring. `arc` in degrees makes it a part of a ring. */
export const ring = (radius: number, thickness: number, arc = 360, detail = 0): BufferGeometry =>
  new TorusGeometry(radius, thickness, Math.max(4, Math.round((thickness < 0.012 ? 4 : 6) * fine)), Math.max(5, Math.round((Math.max(detail, 8 + radius * 60) * arc * fine) / 360)), (arc * Math.PI) / 180);

/** Works out the light on a shape again after bending it, without a visible seam. */
export function smooth(shape: BufferGeometry): BufferGeometry {
  shape.deleteAttribute('uv');
  shape.deleteAttribute('normal');
  const merged = mergeVertices(shape, 1e-4);
  shape.dispose();
  merged.computeVertexNormals();
  return merged;
}

/** Moves every point of a shape. */
export function bend(shape: BufferGeometry, move: (point: Vector3) => void): BufferGeometry {
  const position = shape.getAttribute('position');
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    move(point.fromBufferAttribute(position, i));
    position.setXYZ(i, point.x, point.y, point.z);
  }
  return smooth(shape);
}

/** A shape from a potter's wheel: `profile` lists height and radius from the bottom up. */
export function turned(profile: [number, number][], slice?: { from: number; length: number }): BufferGeometry {
  const line = new SplineCurve(profile.map(([y, r]) => new Vector2(r, y)));
  const points = line.getPoints(Math.round(profile.length * 1.9 * fine)).map((p) => new Vector2(Math.max(0.0001, p.x), p.y));
  const widest = Math.max(...profile.map(([, r]) => r));
  return new LatheGeometry(points, corners(widest), slice?.from, slice?.length);
}

/** An arm or leg: hangs down from its joint and gets thicker or thinner. Both ends are round. */
export function limb(top: number, bottom: number, length: number, muscle = 0): BufferGeometry {
  const profile: Vector2[] = [];
  const round = Math.max(2, Math.round(3 * fine));
  const straight = Math.max(muscle ? 3 : 1, Math.round((muscle ? 4 : 2) * fine));
  for (let i = 0; i <= round; i++) {
    const a = -Math.PI / 2 + (i / round) * (Math.PI / 2);
    profile.push(new Vector2(Math.max(0.0001, Math.cos(a) * bottom), -length + Math.sin(a) * bottom));
  }
  for (let i = 1; i < straight; i++) {
    const t = i / straight;
    profile.push(new Vector2(bottom + (top - bottom) * t + Math.sin(t * Math.PI) * muscle, -length * (1 - t)));
  }
  for (let i = 0; i <= round; i++) {
    const a = (i / round) * (Math.PI / 2);
    profile.push(new Vector2(Math.max(0.0001, Math.cos(a) * top), Math.sin(a) * top));
  }
  return new LatheGeometry(profile, corners(Math.max(top, bottom)));
}

/** A lock of hair, a strap, a tail: a soft tube along a path that can get thicker, thinner and flatter. */
export function sweep(path: Triple[], radii: number[], flat = 1): BufferGeometry {
  const curve = new CatmullRomCurve3(path.map((p) => new Vector3(...p)), false, 'centripetal');
  const rings = Math.round((path.length + 1) * 2.2 * fine);
  const around = corners(Math.max(...radii));
  const { normals, binormals } = curve.computeFrenetFrames(rings, false);
  const thick = new SplineCurve(radii.map((r, i) => new Vector2(i / (radii.length - 1), r)));
  const points: number[] = [];
  const faces: number[] = [];
  const center = new Vector3();
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    curve.getPointAt(t, center);
    // Closes both ends with a round tip.
    const tip = Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - Math.min(t, 1 - t) * rings / 2) ** 2));
    const radius = Math.max(0.0005, thick.getPoint(t).y * (0.02 + 0.98 * tip));
    for (let n = 0; n < around; n++) {
      const a = (n / around) * Math.PI * 2;
      const [u, v] = [Math.cos(a) * radius, Math.sin(a) * radius * flat];
      points.push(
        center.x + normals[i].x * u + binormals[i].x * v,
        center.y + normals[i].y * u + binormals[i].y * v,
        center.z + normals[i].z * u + binormals[i].z * v,
      );
      if (i === rings) continue;
      const [a0, a1] = [i * around + n, i * around + ((n + 1) % around)];
      faces.push(a0, a1, a0 + around, a1, a1 + around, a0 + around);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}

/** Something between a ball and a box. `power` 2 is a ball, 3 is chunky, 5 is almost a box. */
export const lump = (width: number, height: number, depth: number, power = 3, detail = 0): BufferGeometry => {
  const size = Math.max(width, height, depth) / 2;
  return bend(ball(size, detail), (p) => {
    p.divideScalar(size);
    const out = (Math.abs(p.x) ** power + Math.abs(p.y) ** power + Math.abs(p.z) ** power) ** (-1 / power);
    p.set((p.x * out * width) / 2, (p.y * out * height) / 2, (p.z * out * depth) / 2);
  });
};

/** Gives a round thing from the potter's wheel flat sides, like a box with round corners. Keeps where pictures go. */
export function boxy(shape: BufferGeometry, power = 2.9): BufferGeometry {
  const position = shape.getAttribute('position');
  const normal = shape.getAttribute('normal');
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    const far = Math.hypot(x, z);
    if (far < 1e-5) continue;
    const [u, v] = [Math.abs(x / far), Math.abs(z / far)];
    const out = (u ** power + v ** power) ** (-1 / power);
    position.setXYZ(i, x * out, position.getY(i), z * out);
    // The light has to know about the flat sides too.
    const [a, b] = [Math.sign(x) * u ** (power - 1), Math.sign(z) * v ** (power - 1)];
    const flat = Math.hypot(normal.getX(i), normal.getZ(i)) / Math.hypot(a, b);
    normal.setXYZ(i, a * flat, normal.getY(i), b * flat);
  }
  return shape;
}

/** How many steps a shape gets that would look right with `wanted` of them. */
export const steps = (wanted: number, least = 3): number => Math.max(least, Math.round(wanted * Math.min(fine, 1.5)));

/** Colors every point of a shape by itself. Add it to a sculpture without a color. */
export function paint(shape: BufferGeometry, color: (point: Vector3, i: number) => Color): BufferGeometry {
  const position = shape.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) color(point.fromBufferAttribute(position, i), i).toArray(colors, i * 3);
  shape.setAttribute('color', new BufferAttribute(colors, 3));
  return shape;
}

export interface Rib {
  at: Vector3;
  /** Which way is up on the ribbon. */
  out: Vector3;
  wide: number;
  thick: number;
  color: Color;
}

/** A band along a path that is wide, flat and rounded, like a lock of hair or an eyebrow. */
export function ribbon(ribs: Rib[], around = 7): BufferGeometry {
  const sides = steps(around, 5);
  const points: number[] = [];
  const colors: number[] = [];
  const faces: number[] = [];
  const [along, across, up] = [new Vector3(), new Vector3(), new Vector3()];
  ribs.forEach((rib, i) => {
    along.copy(ribs[Math.min(ribs.length - 1, i + 1)].at).sub(ribs[Math.max(0, i - 1)].at).normalize();
    across.crossVectors(along, rib.out).normalize();
    up.crossVectors(across, along).normalize();
    for (let n = 0; n < sides; n++) {
      const a = (n / sides) * Math.PI * 2;
      const [u, v] = [Math.cos(a) * rib.wide, Math.sin(a) * rib.thick];
      points.push(rib.at.x + across.x * u + up.x * v, rib.at.y + across.y * u + up.y * v, rib.at.z + across.z * u + up.z * v);
      // Darker where it lies on what is below.
      const light = 0.86 + 0.14 * Math.sin(a);
      colors.push(rib.color.r * light, rib.color.g * light, rib.color.b * light);
      if (i === ribs.length - 1) continue;
      const [a0, a1] = [i * sides + n, i * sides + ((n + 1) % sides)];
      faces.push(a0, a0 + sides, a1, a1, a0 + sides, a1 + sides);
    }
  });
  const last = (ribs.length - 1) * sides;
  for (let n = 1; n < sides - 1; n++) faces.push(0, n, n + 1, last, last + n + 1, last + n);
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  shape.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}

/** A sheet of `columns` × `rows` points, each placed by `spot`. `wrap` closes it into a tube. */
export function sheet(columns: number, rows: number, spot: (u: number, v: number) => Vector3, wrap = false): BufferGeometry {
  const points: number[] = [];
  const faces: number[] = [];
  const wide = wrap ? columns : columns + 1;
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column < wide; column++) points.push(...spot(column / columns, row / rows).toArray());
  }
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const [a, b] = [row * wide + column, row * wide + ((column + 1) % wide)];
      faces.push(a, b, a + wide, b, b + wide, a + wide);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}

/**
 * A piece of a hollow ball: the part where `inside` is above zero. Good for hair,
 * hats and beards. The edge is cut cleanly where `inside` crosses zero.
 */
export function shell(radius: number, inside: (x: number, y: number, z: number) => number, detail = 26): BufferGeometry {
  const around = Math.round(Math.max(detail, 30) * fine);
  const sphere = new SphereGeometry(1, around, Math.round(around * 0.7));
  const position = sphere.getAttribute('position');
  const index = sphere.getIndex();
  const points: number[] = [];
  const faces: number[] = [];
  const known = new Map<string, number>();
  const pointAt = (p: Vector3): number => {
    p.normalize();
    const key = `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`;
    let id = known.get(key);
    if (id === undefined) {
      id = points.length / 3;
      points.push(p.x, p.y, p.z);
      known.set(key, id);
    }
    return id;
  };
  for (let i = 0; index && i < index.count; i += 3) {
    const corners = [0, 1, 2].map((n) => new Vector3().fromBufferAttribute(position, index.getX(i + n)));
    const values = corners.map((c) => inside(c.x, c.y, c.z));
    const outline: number[] = [];
    corners.forEach((corner, n) => {
      const next = (n + 1) % 3;
      if (values[n] >= 0) outline.push(pointAt(corner.clone()));
      if (values[n] >= 0 !== values[next] >= 0) {
        outline.push(pointAt(corner.clone().lerp(corners[next], values[n] / (values[n] - values[next]))));
      }
    });
    for (let n = 2; n < outline.length; n++) {
      if (new Set([outline[0], outline[n - 1], outline[n]]).size === 3) faces.push(outline[0], outline[n - 1], outline[n]);
    }
  }
  sphere.dispose();
  const piece = new BufferGeometry();
  piece.setAttribute('normal', new BufferAttribute(new Float32Array(points), 3));
  piece.setAttribute('position', new BufferAttribute(new Float32Array(points.map((v) => v * radius)), 3));
  piece.setIndex(faces);
  return piece;
}

/** Eases from 0 to 1 while `v` goes from `from` to `to`. */
export const ease = (from: number, to: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

// --------------------------------------------------------------- sculpture

/** Collects colored shapes and melts them together. Each shape can hang on a bone. */
export class Sculpture {
  private readonly parts: BufferGeometry[] = [];
  private readonly origins: Vector3[];

  /** `origins` are the resting places of the bones. Shapes are placed relative to them. */
  constructor(origins: Vector3[] = [new Vector3()]) {
    this.origins = origins;
  }

  /** Without a color the shape keeps the colors it already has. */
  add(bone: number, shape: BufferGeometry, color: ColorRepresentation | null, place: Placement = {}): this {
    const { at = [0, 0, 0], turn = [0, 0, 0], size = 1, shine = 0.16, shade = 0.2, line = 1, bind } = place;
    const [rx, ry, rz] = turn.map((d) => (d * Math.PI) / 180);
    const matrix = new Matrix4().compose(
      bind ? new Vector3(...at) : new Vector3(...at).add(this.origins[bone]),
      new Quaternion().setFromEuler(new Euler(rx, ry, rz)),
      typeof size === 'number' ? new Vector3(size, size, size) : new Vector3(...size),
    );
    const part = new BufferGeometry();
    part.setAttribute('position', shape.getAttribute('position').clone());
    part.setAttribute('normal', shape.getAttribute('normal').clone());
    const count = part.getAttribute('position').count;
    part.setIndex(shape.getIndex()?.clone() ?? new BufferAttribute(Uint16Array.from({ length: count }, (_, i) => i), 1));
    part.applyMatrix4(matrix);
    if (matrix.determinant() < 0) flip(part);

    const { r, g, b } = new Color(color ?? '#ffffff');
    const colors = new Float32Array(count * 3);
    const bones = new Uint16Array(count * 4);
    const weights = new Float32Array(count * 4);
    // Painted light: every part is a little darker at its lower side, like in a drawing.
    const position = part.getAttribute('position');
    part.computeBoundingBox();
    const { min, max } = part.boundingBox as Box3;
    const tall = Math.max(0.0001, max.y - min.y);
    const spot = new Vector3();
    for (let i = 0; i < count; i++) {
      const low = shade * (1 - ease(0, 0.8, (position.getY(i) - min.y) / tall));
      // Not only darker: a bit of violet too, so colors stay rich.
      colors.set([r * (1.06 - low), g * (1.05 - low * 1.24), b * (1.02 - low * 0.72)], i * 3);
      const [first, second, share] = bind ? bind(spot.fromBufferAttribute(position, i)) : [bone, bone, 0];
      bones[i * 4] = first;
      bones[i * 4 + 1] = second;
      weights[i * 4] = 1 - share;
      weights[i * 4 + 1] = share;
    }
    const own = shape.getAttribute('color');
    part.setAttribute('color', color === null && own ? own.clone() : new BufferAttribute(colors, 3));
    shape.dispose();
    // How much it shines, and how thick the line around it is.
    const finished = shape.getAttribute('aFinish');
    const finish = Float32Array.from({ length: count * 2 }, (_, i) => (i % 2 ? line : shine));
    part.setAttribute('aFinish', color === null && finished ? finished.clone() : new BufferAttribute(finish, 2));
    if (this.origins.length > 1) {
      part.setAttribute('skinIndex', new BufferAttribute(bones, 4));
      part.setAttribute('skinWeight', new BufferAttribute(weights, 4));
    }
    this.parts.push(part);
    return this;
  }

  /** The same shape on both sides of the body. */
  pair(bones: [number, number], shape: () => BufferGeometry, color: ColorRepresentation, place: Placement): this {
    const { at = [0, 0, 0], turn = [0, 0, 0] } = place;
    this.add(bones[0], shape(), color, place);
    this.add(bones[1], shape(), color, { ...place, at: [-at[0], at[1], at[2]], turn: [turn[0], -turn[1], -turn[2]] });
    return this;
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.parts);
    for (const part of this.parts) part.dispose();
    merged.computeBoundingSphere();
    return merged;
  }
}

/** Turns the faces around after mirroring, so they are not inside out. */
export function flip(geometry: BufferGeometry): void {
  const index = geometry.getIndex();
  if (!index) return;
  for (let i = 0; i < index.count; i += 3) {
    const second = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, second);
  }
}

/** Mixes two colors. 0 is all `a`, 1 is all `b`. */
export const mix = (a: ColorRepresentation, b: ColorRepresentation, amount: number): Color =>
  new Color(a).lerp(new Color(b), amount);

export const darker = (color: ColorRepresentation, amount = 0.25): Color => mix(color, '#1a1030', amount);
export const lighter = (color: ColorRepresentation, amount = 0.25): Color => mix(color, '#ffffff', amount);
