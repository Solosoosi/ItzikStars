// A small toolbox for building models out of simple shapes. All shapes of a model
// are melted into one mesh, so a whole character costs the phone a single draw.

import {
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  type ColorRepresentation,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Triple = [number, number, number];

export interface Placement {
  at?: Triple;
  /** Rotation in degrees. */
  turn?: Triple;
  size?: number | Triple;
}

// ------------------------------------------------------------------ shapes

export const ball = (radius: number, detail = 14): BufferGeometry =>
  new SphereGeometry(radius, detail, Math.max(6, Math.round(detail * 0.7)));

/** A sausage standing up. `length` is the straight part. */
export const pill = (radius: number, length: number, detail = 10): BufferGeometry =>
  new CapsuleGeometry(radius, length, 4, detail);

export const block = (width: number, height: number, depth: number, round = 0.04): BufferGeometry =>
  new RoundedBoxGeometry(width, height, depth, 2, Math.min(round, width / 2, height / 2, depth / 2));

export const tube = (top: number, bottom: number, height: number, detail = 16): BufferGeometry =>
  new CylinderGeometry(top, bottom, height, detail);

export const cone = (radius: number, height: number, detail = 8): BufferGeometry =>
  new ConeGeometry(radius, height, detail);

/** A lying ring. `arc` in degrees makes it a part of a ring. */
export const ring = (radius: number, thickness: number, arc = 360, detail = 20): BufferGeometry =>
  new TorusGeometry(radius, thickness, 8, Math.max(6, Math.round((detail * arc) / 360)), (arc * Math.PI) / 180);

/**
 * A piece of a hollow ball: the part where `inside` is above zero. Good for hair,
 * hats and beards. The edge is cut cleanly where `inside` crosses zero.
 */
export function shell(radius: number, inside: (x: number, y: number, z: number) => number, detail = 26): BufferGeometry {
  const sphere = new SphereGeometry(1, detail, Math.round(detail * 0.7));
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
    const { at = [0, 0, 0], turn = [0, 0, 0], size = 1 } = place;
    const [rx, ry, rz] = turn.map((d) => (d * Math.PI) / 180);
    const matrix = new Matrix4().compose(
      new Vector3(...at).add(this.origins[bone]),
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
    for (let i = 0; i < count; i++) {
      colors.set([r, g, b], i * 3);
      bones[i * 4] = bone;
      weights[i * 4] = 1;
    }
    const own = shape.getAttribute('color');
    part.setAttribute('color', color === null && own ? own.clone() : new BufferAttribute(colors, 3));
    shape.dispose();
    if (this.origins.length > 1) {
      part.setAttribute('skinIndex', new BufferAttribute(bones, 4));
      part.setAttribute('skinWeight', new BufferAttribute(weights, 4));
    }
    this.parts.push(part);
    return this;
  }

  /** The same shape on both sides of the body. */
  pair(bones: [number, number], shape: () => BufferGeometry, color: ColorRepresentation, place: Placement): this {
    const { at = [0, 0, 0], turn = [0, 0, 0], size } = place;
    this.add(bones[0], shape(), color, { at, turn, size });
    this.add(bones[1], shape(), color, { at: [-at[0], at[1], at[2]], turn: [turn[0], -turn[1], -turn[2]], size });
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
function flip(geometry: BufferGeometry): void {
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
