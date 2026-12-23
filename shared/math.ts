export const TAU = Math.PI * 2;

export const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const distance = (ax: number, ay: number, bx: number, by: number): number => Math.hypot(bx - ax, by - ay);

export const toRad = (degrees: number): number => (degrees * Math.PI) / 180;
export const toDeg = (radians: number): number => (radians * 180) / Math.PI;

/** Any angle in degrees, brought into 0..360. */
export const wrapDeg = (degrees: number): number => ((degrees % 360) + 360) % 360;

/** The shortest turn from `a` to `b`, in radians (-PI..PI). */
export function angleDelta(a: number, b: number): number {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

/** The heading from one point to another, in degrees 0..360. */
export const headingTo = (ax: number, ay: number, bx: number, by: number): number =>
  wrapDeg(toDeg(Math.atan2(by - ay, bx - ax)));

/** How far a point is from the line segment a-b. */
export function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : clamp(((px - ax) * dx + (py - ay) * dy) / lengthSq, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

/** A small repeatable random generator (mulberry32): the same seed gives the same match. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
