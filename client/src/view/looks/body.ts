// Everything from the neck down: shirts, arms, hands, pants, shoes, capes and backpacks.

import type { BufferGeometry, ColorRepresentation } from 'three';
import { ball, bend, block, darker, ease, lighter, limb, mix, pill, type Placement, ring, sweep, type Triple, tube, turned } from '../sculpt.ts';
import { Bone, type Body, type Frame, TORSO_DEPTH, torsoProfile, widthAt } from './parts.ts';

const SHORT_SLEEVES = new Set(['tshirt', 'jersey', 'apron']);
const CLOTH = 0.06;
const SKIN = 0.2;
const LEATHER = 0.4;
const METAL = 1;

export function buildBody(body: Body): void {
  buildTorso(body);
  buildArms(body);
  buildLegs(body);
  buildExtras(body);
}

/** How thick the neck is, compared to a normal one. */
const neckOf = ({ half, shape }: Frame): number => Math.max(1, Math.min(1.7, (half / 0.212) * widthAt(shape, 1) * 0.86));

/** A layer of clothes over the upper body, between two heights (0 is the waist, 1 the neck). */
const layer = (body: Frame, thick: number, from: number, to: number, slice?: { from: number; length: number }) => {
  const { chest } = body;
  const profile = torsoProfile(body).map(([y, r]): [number, number] => [y, r * thick]);
  const radiusAt = (y: number): number => {
    const next = Math.max(1, profile.findIndex(([h]) => h >= y));
    const [[y0, r0], [y1, r1]] = [profile[next - 1], profile[next]];
    return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  };
  const cut = profile.filter(([y]) => y > from * chest + 0.01 && y < to * chest - 0.01);
  return turned([[from * chest, radiusAt(from * chest)], ...cut, [to * chest, radiusAt(to * chest)]], slice);
};

/** Soft folds in cloth, deeper towards the lower end. `y` runs from `bottom` to `top`. */
const wrinkled = (shape: BufferGeometry, bottom: number, top: number, deep: number, seed = 0): BufferGeometry =>
  bend(shape, (p) => {
    const around = Math.atan2(p.x, p.z);
    const low = 1 - ease(bottom, top, p.y);
    const wave = Math.sin(around * 3 + seed + (p.y / (top - bottom)) * 7) * 0.6 + Math.sin(around * 5 - seed * 2 - (p.y / (top - bottom)) * 11) * 0.4;
    const size = 1 + wave * deep * (0.35 + low);
    p.set(p.x * size, p.y, p.z * size);
  });

/** Around the front of the body, `wide` degrees to both sides. The wheel starts at +z. */
const front = (wide: number) => ({ from: (-wide * Math.PI) / 180, length: (wide * 2 * Math.PI) / 180 });

function buildTorso(body: Body): void {
  const { look, model, half, chest, shape } = body;
  /** Big bodies need a bigger neck, and a bigger collar around it. */
  const neck = neckOf(body);
  const { shirt } = look;
  const color = shirt.color;
  /** Shirts with a drawing are one color. */
  const accent = shirt.print ? darker(color, 0.12) : (shirt.accent ?? darker(color, 0.3));
  const C = Bone.Chest;
  const flat: [number, number, number] = [1, 1, TORSO_DEPTH];
  /** The front of the chest at a height from 0 to 1. */
  const face = (height: number, out = 0): number => {
    const profile = torsoProfile(body);
    const y = height * chest;
    const i = Math.max(1, profile.findIndex(([h]) => h >= y));
    const [[y0, r0], [y1, r1]] = [profile[i - 1], profile[i]];
    return (r0 + ((r1 - r0) * (y - y0)) / (y1 - y0)) * TORSO_DEPTH + out;
  };

  const tank = shirt.style === 'tank top';
  const loose = !tank && shirt.style !== 'suit' && shirt.style !== 'jacket';
  model.add(C, loose ? wrinkled(turned(torsoProfile(body)), -0.05, chest * 0.8, 0.022, half * 40) : turned(torsoProfile(body)), tank ? look.skin : color, { size: flat, shine: tank ? SKIN : CLOTH });
  model.add(C, turned([[-0.06, 0.125], [0.0, 0.1], [0.05, 0.084], [0.12, 0.084], [0.15, 0.06]]), shape.spring ? darker(color, 0.45) : look.skin, { at: [0, chest + 0.01, -0.004], size: [neck, shape.spring ? 0.5 : 1, neck * 0.92], shine: SKIN, shade: 0.05 });
  /** A soft fold in the cloth. */
  const fold = (x: number, y: number, long: number, turn: number) =>
    !shirt.baggy && model.add(C, pill(0.012, long), darker(color, 0.1), { line: 0, at: [x * half, y * chest, face(y, -0.004) * Math.sqrt(Math.max(0, 1 - x * x * 0.8))], turn: [0, 0, turn], size: [1, 1, 0.6], shine: 0 });
  const collar = (thick: number, tint: ColorRepresentation, wide = 1) =>
    model.add(C, ring(0.115 * wide * neck, thick), tint, { at: [0, chest * 1.0, 0.006], turn: [82, 0, 0], size: [1.08, 1, 1], shine: CLOTH });
  const hem = (tint: ColorRepresentation, y = 0.02) =>
    model.add(C, layer(body, 1.055, y, y + 0.12), tint, { size: flat, shine: CLOTH, shade: 0.08 });

  if ((shape.shoulders ?? 0) > 0.4) {
    // Two big chest muscles under the shirt.
    for (const side of [-1, 1]) {
      const wide = half * widthAt(shape, 0.72);
      // Wide and flat like two plates, not round.
      model.add(C, bend(ball(1), (p) => p.set(Math.sign(p.x) * Math.abs(p.x) ** 0.72 * wide * 0.44, Math.sign(p.y) * Math.abs(p.y) ** 0.74 * chest * 0.2, p.z * 0.062)), tank ? look.skin : color, { at: [side * wide * 0.43, chest * 0.7, face(0.7, -0.032)], turn: [-8, side * 24, side * 5], shine: tank ? SKIN : CLOTH, shade: 0.14, line: 0.45 });
    }
  }
  if (shirt.baggy) {
    // Hangs down almost to the knees.
    const low = -0.06 - 0.32 * chest * shirt.baggy;
    // Wider in front, so the legs don't come through when leaning forward.
    const room = (shape: BufferGeometry) => bend(shape, (p) => p.setZ(p.z + (1 - ease(low, chest * 0.35, p.y)) * (p.z > 0 ? 0.035 : 0.01)));
    model.add(C, room(wrinkled(turned([[low + 0.012, half * 1.1], [low, half * 1.17], [-0.05, half * 1.13], [chest * 0.25, half * 1.07 * widthAt(shape, 0.25)], [chest * 0.5, half * 1.04 * widthAt(shape, 0.5)], [chest * 0.72, half * 1.115 * widthAt(shape, 0.72)], [chest * 0.9, half * 0.9 * widthAt(shape, 0.9)]]), low, chest * 0.8, 0.05, half * 31)), color, { size: flat, shine: CLOTH, shade: 0.16 });
    model.add(C, room(turned([[low + 0.004, half * 1.08], [low + 0.03, 0.01]])), darker(color, 0.45), { size: flat, shine: 0, line: 0 });
  }

  switch (shirt.style) {
    case 'tank top':
      model.add(C, layer(body, 1.03, -0.02, 0.74), color, { size: flat, shine: CLOTH });
      for (const side of [-1, 1]) {
        model.add(C, sweep([[side * half * 0.62, chest * 0.68, face(0.7, 0.004)], [side * half * 0.56, chest * 0.9, face(0.9, 0.012)], [side * half * 0.54, chest * 1.02, 0.02], [side * half * 0.56, chest * 0.9, -face(0.9, 0.012)], [side * half * 0.62, chest * 0.68, -face(0.7, 0.004)]], [0.04, 0.036, 0.034, 0.036, 0.04], 0.55), color, { shine: CLOTH });
      }
      hem(accent);
      // Collar bones and a chest under the shirt.
      for (const side of [-1, 1]) model.add(C, ball(half * 0.5), color, { at: [side * half * 0.42, chest * 0.6, face(0.6, -half * 0.36)], size: [1, 0.7, 0.8], shine: CLOTH, shade: 0.1 });
      break;
    case 'hoodie':
      // The hood lies on the shoulders like a thick collar that is open in front, and hangs down behind.
      model.add(C, sweep([[0.012, chest * 0.79, face(0.79, 0.012)], [0.085 * neck, chest * 0.93, face(0.9, 0.028)], [0.155 * neck, chest * 1.06, 0.02], [0.115 * neck, chest * 1.1, -0.11 * neck], [0, chest * 1.1, -0.145 * neck], [-0.115 * neck, chest * 1.1, -0.11 * neck], [-0.155 * neck, chest * 1.06, 0.02], [-0.085 * neck, chest * 0.93, face(0.9, 0.028)], [-0.012, chest * 0.79, face(0.79, 0.012)]], [0.024, 0.042, 0.054, 0.058, 0.058, 0.058, 0.054, 0.042, 0.024]), color, { shine: CLOTH, shade: 0.26 });
      model.add(C, bend(ball(0.175), (p) => p.set(p.x * 1.05, p.y * (p.y > 0 ? 0.75 : 1.15), p.z * (p.z > 0 ? 0.3 : 0.6))), color, { at: [0, chest * 0.92, -face(0.86, 0.0)], size: [Math.min(1.35, neck), Math.min(1.1, neck), 1], shine: CLOTH, shade: 0.3 });
      model.add(C, bend(ball(0.11), (p) => p.set(p.x * 1.15, p.y * 0.55, p.z * 0.4)), darker(color, 0.32), { at: [0, chest * 1.07, -face(0.86, 0.0) - 0.045], size: [Math.min(1.35, neck), 1, 1], shine: 0, line: 0 });
      // The pocket for both hands.
      model.add(C, layer(body, 1.07, 0.05, 0.38, front(44)), darker(color, 0.06), { size: flat, shine: CLOTH, shade: 0.12 });
      for (const side of [-1, 1]) model.add(C, sweep([[side * half * 0.76, chest * 0.12, face(0.12, -0.03)], [side * half * 0.7, chest * 0.25, face(0.25, -0.012)], [side * half * 0.5, chest * 0.38, face(0.38, 0.004)]], [0.008, 0.013, 0.008]), darker(color, 0.3), { shine: 0, line: 0 });
      hem(darker(color, 0.12), -0.03);
      for (const side of [-1, 1]) {
        model.add(C, sweep([[side * 0.05, chest * 0.88, face(0.86, 0.045)], [side * 0.062, chest * 0.74, face(0.74, 0.02)], [side * 0.05, chest * (0.54 + side * 0.03), face(0.56, 0.014)]], [0.0095, 0.0095, 0.0095]), mix(color, accent, 0.55), { shine: 0.1 });
        model.add(C, pill(0.0125, 0.03), accent, { at: [side * 0.05, chest * (0.5 + side * 0.03), face(0.52, 0.014)], shine: METAL });
      }
      break;
    case 'jacket':
      model.add(C, layer(body, 1.05, -0.09, 0.96, front(26)), accent, { size: flat, shine: CLOTH });
      model.add(C, layer(body, 1.11, -0.08, 0.9, { from: 0.42, length: Math.PI * 2 - 0.84 }), color, { size: flat, shine: 0.14 });
      for (const side of [-1, 1]) {
        model.add(C, block(0.085, chest * 0.44, 0.035, 0.016), darker(color, 0.16), { at: [side * half * 0.56, chest * 0.76, face(0.76, 0.008)], turn: [-6, side * 26, side * -14], shine: 0.14 });
        model.add(C, block(0.1, 0.035, 0.02, 0.01), darker(color, 0.22), { at: [side * half * 0.74, chest * 0.24, face(0.24, -0.02)], turn: [0, side * 40, 0] });
        for (const y of [0.18, 0.4]) model.add(C, ball(0.017), '#ffd86b', { at: [side * half * 0.5, chest * y, face(y, -0.004)], size: [1, 1, 0.6], shine: METAL });
      }
      collar(0.036, darker(color, 0.16), 1.12);
      break;
    case 'jersey':
      collar(0.022, accent);
      for (const side of [-1, 1]) model.add(C, layer(body, 1.045, 0.06, 0.8, { from: side * (Math.PI / 2) - 0.2, length: 0.4 }), accent, { size: flat, shine: 0.18 });
      hem(accent, -0.02);
      fold(0.5, 0.3, 0.05, 30);
      fold(-0.5, 0.26, 0.05, -30);
      break;
    case 'suit':
      model.add(C, layer(body, 1.02, 0.34, 1, front(30)), '#ffffff', { size: flat, shine: CLOTH });
      model.add(C, layer(body, 1.07, -0.08, 0.36, front(46)), color, { size: flat, shine: 0.12 });
      model.add(C, layer(body, 1.07, -0.08, 0.92, { from: 0.44, length: Math.PI * 2 - 0.88 }), color, { size: flat, shine: 0.12 });
      model.add(C, block(0.05, 0.042, 0.035, 0.014), accent, { at: [0, chest * 0.95, face(0.94, 0.016)], shine: 0.3 });
      model.add(C, block(0.058, chest * 0.46, 0.02, 0.01), accent, { at: [0, chest * 0.68, face(0.68, 0.014)], turn: [-5, 0, 0], shine: 0.3 });
      for (const side of [-1, 1]) {
        model.add(C, block(0.075, chest * 0.52, 0.03, 0.014), darker(color, 0.22), { at: [side * half * 0.45, chest * 0.68, face(0.68, 0.012)], turn: [-4, side * 22, side * -17], shine: 0.35 });
      }
      model.add(C, ball(0.016), '#ffd86b', { at: [0, chest * 0.2, face(0.2, 0.016)], size: [1, 1, 0.6], shine: METAL });
      model.add(C, block(0.05, 0.03, 0.02, 0.008), '#ffffff', { at: [half * 0.62, chest * 0.7, face(0.7, -0.012)], turn: [0, 30, 0] });
      break;
    case 'apron':
      collar(0.022, accent);
      model.add(C, layer(body, 1.06, -0.14, 0.78, front(50)), accent, { size: flat, shine: CLOTH });
      model.add(C, layer(body, 1.1, 0.08, 0.36, front(30)), darker(accent, 0.12), { size: flat, shine: CLOTH });
      model.add(C, layer(body, 1.05, 0.28, 0.37), darker(accent, 0.1), { size: flat, shine: CLOTH, shade: 0 });
      for (const side of [-1, 1]) model.add(C, sweep([[side * half * 0.5, chest * 0.76, face(0.76, 0.01)], [side * 0.11, chest * 0.96, face(0.92, 0.02)], [side * 0.09, chest * 1.05, 0]], [0.017, 0.017, 0.017], 0.7), darker(accent, 0.1), { shine: CLOTH });
      for (const side of [-1, 1]) model.add(C, sweep([[0, chest * 0.32, -face(0.32, 0.01)], [side * 0.09, chest * 0.38, -face(0.32, 0.03)], [side * 0.1, chest * 0.28, -face(0.32, 0.03)], [0, chest * 0.32, -face(0.32, 0.012)]], [0.012, 0.018, 0.018, 0.012]), darker(accent, 0.1), { shine: CLOTH });
      break;
    case 'sweater':
      // Knitted, with a thick collar.
      collar(0.032, darker(color, 0.1));
      model.add(C, ring(0.135, 0.02), darker(color, 0.16), { at: [0, chest * 0.955, 0.008], turn: [82, 0, 0], size: [1.12, 1.04, 1], shine: CLOTH, line: 0.4 });
      hem(darker(color, 0.12), -0.04);
      for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) model.add(C, pill(0.0075, chest * 0.46), lighter(color, 0.09), { line: 0, at: [x * half, chest * 0.48, face(0.5, 0.0) * Math.sqrt(1 - x * x * 0.86)], shine: 0, shade: 0 });
      break;
    case 'long sleeves':
      collar(0.026, accent);
      hem(accent, -0.02);
      fold(0.45, 0.32, 0.06, 28);
      fold(-0.45, 0.28, 0.06, -28);
      break;
    case 'tshirt':
      collar(0.022, accent);
      fold(0.52, 0.24, 0.06, 34);
      fold(-0.52, 0.22, 0.06, -34);
      break;
  }
}

/** A closed hand around a handle that points up. The arm comes from behind. */
function buildHand(body: Body, bone: number, side: 1 | -1, skin: ColorRepresentation): void {
  const { model } = body;
  const r = 0.088;
  model.add(bone, ball(r), skin, { size: [0.92, 1.02, 0.98], shine: SKIN, shade: 0.12 });
  for (let i = 0; i < 4; i++) {
    const y = 0.056 - i * 0.037;
    const size = i === 0 || i === 3 ? 0.9 : 1;
    model.add(bone, pill(0.0215 * size, 0.052), skin, { at: [side * -0.008, y, 0.066 - Math.abs(i - 1.4) * 0.006], turn: [0, side * 16, 90], shine: SKIN, shade: 0.28 });
  }
  model.add(bone, pill(0.025, 0.05), skin, { at: [side * -0.052, 0.062, 0.036], turn: [58, side * -14, side * 34], shine: SKIN, shade: 0.2 });
}

function buildArms(body: Body): void {
  const { look, model, arm, shape } = body;
  const { shirt, item } = look;
  const sleeve = shirt.color;
  const trim = shirt.print ? darker(sleeve, 0.12) : (shirt.accent ?? darker(sleeve, 0.25));
  const upper: [number, number] = [Bone.ArmL, Bone.ArmR];
  const fore: [number, number] = [Bone.ForeL, Bone.ForeR];
  const bare = shirt.style === 'tank top' || shirt.torn === true;
  const short = SHORT_SLEEVES.has(shirt.style);
  const strong = shape.arms ?? Math.max(0.9, Math.min(1.34, look.width ?? 1));
  const muscles = bare ? Math.max(0, strong - 1) : 0;

  const upperColor = bare || short ? look.skin : sleeve;
  const foreColor = upperColor;
  const wide = bare || short ? 1 : shirt.style === 'suit' ? 1.04 : 1.16;
  const cloth = bare || short ? SKIN : CLOTH;
  const cut = (shape: BufferGeometry, long: number, seed: number) => (wide > 1.1 ? wrinkled(shape, -long, long * 0.4, 0.05, seed) : shape);
  model.pair(upper, () => cut(limb(0.084 * strong * wide, 0.066 * strong * wide, arm, bare || short ? 0.014 * strong : 0.004), arm, 1), upperColor, { shine: cloth, shade: 0.12 });
  model.pair(fore, () => cut(limb(0.0625 * strong * wide, 0.052 * strong * (wide > 1.1 ? 1.24 : 1), arm * 0.9, 0.014 * strong), arm, 4), foreColor, { shine: cloth, shade: 0.12 });
  if (muscles > 0.1) {
    model.pair(upper, () => ball(0.1 * strong), upperColor, { at: [0.012, -0.012, 0], size: [1.05, 1.08, 1.05], shine: SKIN, shade: 0.12 });
    model.pair(upper, () => ball(0.076 * strong), upperColor, { at: [0, -arm * 0.6, 0.03 * strong], size: [0.95, 1.25, 1], shine: SKIN, shade: 0.12 });
    model.pair(fore, () => ball(0.074 * strong), foreColor, { at: [0.008, -arm * 0.28, 0], size: [1, 1.35, 1], shine: SKIN, shade: 0.1 });
  }
  if (shirt.torn) {
    // What is left of the sleeves.
    for (const [bone, side] of [[Bone.ArmR, -1], [Bone.ArmL, 1]] as const) {
      model.add(bone, turned([[-0.052 * strong, 0.112 * strong], [-0.02 * strong, 0.115 * strong], [0.04 * strong, 0.103 * strong], [0.1 * strong, 0.05 * strong], [0.115 * strong, 0.005]]), sleeve, { turn: [0, 0, side * 10], shine: CLOTH });
      // Loose threads.
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + 0.3;
        const [x, z] = [Math.sin(a) * strong, Math.cos(a) * strong];
        model.add(bone, sweep([[x * 0.105, -0.04 * strong, z * 0.105], [x * 0.11, (-0.058 - (i % 3) * 0.004) * strong, z * 0.11], [x * 0.112, (-0.066 - (i % 3) * 0.012) * strong, z * 0.112]], [0.02 * strong, 0.012 * strong, 0.003]), i % 2 ? sleeve : darker(sleeve, 0.08), { turn: [0, 0, side * 10], shine: CLOTH, shade: 0, line: 0.6 });
      }
    }
  }
  if (look.extras?.includes('wraps')) {
    const wrap = look.extrasColor ?? '#ffffff';
    for (let i = 0; i < 4; i++) {
      model.pair(fore, () => tube(0.079 * strong, 0.073 * strong, arm * 0.17), i % 2 ? darker(wrap, 0.1) : wrap, { at: [0, -arm * (0.42 + i * 0.13), 0], turn: [i % 2 ? 7 : -7, 0, 5], shine: CLOTH });
    }
  }
  if (short) {
    model.pair(upper, () => wrinkled(turned([[-arm * 0.86, 0.112 * strong], [-arm * 0.4, 0.108 * strong], [0, 0.102 * strong], [0.066 * strong, 0.082 * strong], [0.108 * strong, 0.008]]), -arm * 0.86, 0, 0.04, 2), sleeve, { shine: CLOTH });
    model.pair(upper, () => ring(0.108 * strong, 0.0115), trim, { at: [0, -arm * 0.84, 0], turn: [90, 0, 0], shine: CLOTH });
    // The dark inside of the sleeve.
    model.pair(upper, () => tube(0.104 * strong, 0.104 * strong, 0.004), darker(sleeve, 0.4), { at: [0, -arm * 0.83, 0], shine: 0, line: 0 });
  } else if (!bare) {
    model.pair(fore, () => tube(0.066 * strong, 0.061 * strong, 0.05), shirt.style === 'suit' ? '#ffffff' : darker(sleeve, 0.14), { at: [0, -arm * 0.86, 0], shine: CLOTH });
  }

  if (look.extras?.includes('watch')) {
    model.add(Bone.ForeL, tube(0.061 * strong, 0.06 * strong, 0.034), '#1b1b22', { at: [0, -arm * 0.8, 0], shine: 0.4 });
    model.add(Bone.ForeL, tube(0.036, 0.036, 0.022), '#2c2c36', { at: [0.05 * strong, -arm * 0.8, 0.026], turn: [0, -28, 90], shine: 0.8 });
    model.add(Bone.ForeL, tube(0.027, 0.027, 0.006), '#9fe4ff', { at: [0.05 * strong + 0.011, -arm * 0.8, 0.032], turn: [0, -28, 90], shine: 1, line: 0 });
  }

  if (item?.style === 'gloves') {
    const color = item.color ?? '#d93636';
    for (const [bone, side] of [[Bone.HandR, -1], [Bone.HandL, 1]] as const) {
      model.add(bone, bend(ball(0.155), (p) => p.set(p.x * 0.94, p.y * (p.z > 0 ? 1.02 : 0.86), p.z * 1.12)), color, { at: [0, 0.01, 0.05], shine: 0.7 });
      model.add(bone, sweep([[side * -0.1, 0.02, -0.03], [side * -0.135, 0.045, 0.05], [side * -0.1, 0.05, 0.13]], [0.05, 0.056, 0.044]), darker(color, 0.06), { shine: 0.7 });
      model.add(bone, tube(0.1, 0.108, 0.075), lighter(color, 0.75), { at: [0, 0, -0.1], turn: [90, 0, 0], shine: 0.3 });
      model.add(bone, ring(0.104, 0.012), item.accent ?? darker(color, 0.35), { at: [0, 0, -0.07], shine: 0.4 });
    }
    return;
  }
  buildHand(body, Bone.HandR, -1, look.skin);
  buildHand(body, Bone.HandL, 1, look.skin);
}

function buildLegs({ look, model, legs, half, shape }: Body): void {
  const thigh: [number, number] = [Bone.LegL, Bone.LegR];
  const shin: [number, number] = [Bone.ShinL, Bone.ShinR];
  const { pants } = look;
  const shoes = look.shoes ?? '#333344';
  const part = legs / 2;
  const strong = shape.thighs ?? 0.72 + half * 1.28;
  const long = pants.style === 'long' || pants.style === 'cargo';

  // Hips with a belt line.
  model.add(Bone.Hips, turned([[-0.115, half * 0.3], [-0.09, half * 0.68], [-0.05, half * 0.87], [-0.01, half * 0.82], [0.02, half * 0.6]]), pants.color, { size: [1, 1, TORSO_DEPTH], shine: CLOTH });
  if (pants.style !== 'skirt') {
    model.add(Bone.Hips, turned([[-0.062, half * 0.89], [-0.052, half * 0.915], [-0.03, half * 0.915], [-0.02, half * 0.88]]), darker(pants.color, 0.34), { size: [1, 1, TORSO_DEPTH + 0.01], shine: LEATHER });
    if (long && !look.extras?.includes('belt')) model.add(Bone.Hips, block(0.055, 0.045, 0.02, 0.01), '#ffd86b', { at: [0, -0.042, half * 0.915 * TORSO_DEPTH + 0.004], shine: METAL, line: 0.5 });
  }

  const leg = long ? pants.color : look.skin;
  const cloth = long ? CLOTH : SKIN;
  const boots = look.extras?.includes('boots') ?? false;
  const loose = long ? 1.13 : 1;
  const cut = (shape: BufferGeometry, seed: number) => (long ? wrinkled(shape, -part, part * 0.3, 0.045, seed) : shape);
  model.pair(thigh, () => cut(limb(0.092 * strong * loose, 0.084 * strong * loose, part, long ? 0.004 : 0.012), 1), leg, { shine: cloth, shade: 0.1 });
  model.pair(shin, () => cut(limb(0.083 * strong * loose, (long && !boots ? 0.086 : 0.062) * strong, part * 0.72, long ? 0 : 0.012), 3), leg, { shine: cloth, shade: 0.12 });
  if (long) {
    if (!boots) model.pair(shin, () => wrinkled(turned([[-0.036, 0.094 * strong], [-0.026, 0.115 * strong], [0.012, 0.112 * strong], [0.05, 0.09 * strong]]), -0.03, 0.05, 0.035, 2), darker(pants.color, 0.06), { at: [0, -part * 0.5, 0.004], shine: CLOTH });
    // Seams down the sides and pockets.
    model.pair(thigh, () => pill(0.0055, part * 0.9), darker(pants.color, 0.26), { at: [-0.1 * strong, -part * 0.45, 0], shine: 0, line: 0 });
    model.pair([Bone.Hips, Bone.Hips], () => sweep([[half * 0.36, -0.03, half * 0.62], [half * 0.52, -0.075, half * 0.6], [half * 0.8, -0.085, half * 0.36]], [0.004, 0.0065, 0.004]), darker(pants.color, 0.3), { shine: 0, line: 0 });
    if (pants.style === 'cargo') {
      model.pair(thigh, () => block(0.034, 0.115, 0.12, 0.014), darker(pants.color, 0.05), { at: [-0.107 * strong, -part * 0.72, 0.006], shine: CLOTH });
      model.pair(thigh, () => block(0.04, 0.036, 0.13, 0.012), darker(pants.color, 0.13), { at: [-0.109 * strong, -part * 0.46, 0.006], shine: CLOTH });
      model.pair(thigh, () => ball(0.0095), '#d8d8dc', { at: [-0.13 * strong, -part * 0.5, 0.006], shine: METAL, line: 0 });
    }
  } else {
    model.pair(shin, () => tube(0.068 * strong, 0.07 * strong, 0.075), '#ffffff', { at: [0, -part * 0.66, 0], shine: CLOTH });
    if (pants.style === 'shorts') {
      model.pair(thigh, () => wrinkled(turned([[-part * 0.98, 0.132 * strong], [-part * 0.5, 0.123 * strong], [-0.01, 0.106 * strong], [0.03, 0.08 * strong], [0.045, 0.01]]), -part, 0.02, 0.028, 2), pants.color, { shine: CLOTH });
      model.pair(thigh, () => ring(0.127 * strong, 0.01), pants.stripes ?? darker(pants.color, 0.14), { at: [0, -part * 0.96, 0], turn: [90, 0, 0], shine: CLOTH });
      if (pants.stripes) {
        for (let i = 0; i < 9; i++) {
          const around = (i / 9) * Math.PI * 2;
          const [x, z] = [Math.sin(around) * strong, Math.cos(around) * strong];
          model.pair(thigh, () => sweep([[x * 0.108, -0.012, z * 0.108], [x * 0.125, -part * 0.5, z * 0.125], [x * 0.134, -part * 0.94, z * 0.134]], [0.0038, 0.0038, 0.0038]), pants.stripes as string, { shine: 0, line: 0, shade: 0 });
        }
      }
      model.pair(thigh, () => tube(0.123 * strong, 0.123 * strong, 0.004), darker(pants.color, 0.45), { at: [0, -part * 0.95, 0], shine: 0, line: 0 });
    } else {
      // A skirt with folds.
      const folds = bend(turned([[-legs * 0.56, half * 1.42], [-legs * 0.3, half * 1.18], [-0.01, half * 0.9], [0.03, half * 0.84]]), (p) => {
        const around = Math.atan2(p.x, p.z);
        const low = Math.max(0, -p.y / (legs * 0.56));
        const wave = 1 + Math.cos(around * 9) * 0.075 * low;
        p.x *= wave;
        p.z *= wave * 0.84;
      });
      model.add(Bone.Hips, folds, pants.color, { shine: CLOTH });
    }
  }

  const ground = -part - 0.022;
  const feet = shape.feet ?? 1;
  /** Bigger feet grow from the middle of the sole. */
  const foot = (part: () => BufferGeometry, tint: ColorRepresentation, place: Placement) => {
    const [x, y, z] = place.at ?? [0, 0, 0];
    const size = place.size ?? 1;
    model.pair(shin, part, tint, { ...place, at: [x * feet, ground + (y - ground) * feet, z * feet], size: typeof size === 'number' ? size * feet : [size[0] * feet, size[1] * feet, size[2] * feet] });
  };
  if (look.extras?.includes('barefoot')) {
    foot(() => bend(ball(0.092), (p) => p.set(p.x * 0.96, Math.max(-0.045, p.y * 0.62), p.z * (p.z > 0 ? 1.7 : 1.05))), look.skin, { at: [0, ground + 0.052, 0.012], shine: SKIN, shade: 0.24 });
    for (let i = 0; i < 5; i++) {
      const size = i ? 0.0225 - i * 0.0018 : 0.031;
      foot(() => ball(size), look.skin, { at: [-0.055 + i * 0.027, ground + 0.028, 0.168 - i * i * 0.0035], shine: SKIN });
    }
    return;
  }

  if (look.extras?.includes('boots')) {
    // Thick soles, a round toe and a high shaft with laces.
    const under = '#20202a';
    foot(() => bend(ball(0.108), (p) => p.set(p.x * 0.98, Math.max(-0.05, p.y * 0.92), p.z * (p.z > 0 ? 1.56 : 1.05))), shoes, { at: [0, ground + 0.088, 0.02], shine: LEATHER, shade: 0.24 });
    foot(() => bend(tube(0.112, 0.112, 0.056, 20), (p) => p.set(p.x, p.y, p.z * (p.z > 0 ? 1.6 : 1.1))), under, { at: [0, ground + 0.028, 0.018], shine: 0.2 });
    for (const z of [-0.07, 0, 0.07, 0.13]) foot(() => block(0.24, 0.022, 0.028, 0.006), darker(under, 0.3), { at: [0, ground + 0.012, z], shine: 0.1, line: 0 });
    foot(() => turned([[0, 0.086], [0.05, 0.09], [0.07, 0.096], [0.08, 0.103], [0.094, 0.099]]), shoes, { at: [0, ground + 0.1, -0.006], shine: LEATHER, shade: 0.12 });
    foot(() => ring(0.103, 0.014), lighter(shoes, 0.16), { at: [0, ground + 0.19, -0.006], turn: [90, 0, 0], shine: 0.2 });
    for (const i of [0, 1, 2]) foot(() => pill(0.01, 0.058), '#f3efe4', { at: [0, ground + 0.178 - i * 0.022, 0.088 + i * 0.016], turn: [0, 0, i % 2 ? 80 : 100], shine: 0.1, shade: 0, line: 0 });
    return;
  }

  // Sneakers: sole, toe cap, tongue and laces.
  const sole = lighter(shoes, 0.82);
  const upperShoe = () =>
    bend(ball(0.1), (p) => {
      const toe = Math.max(0, p.z) / 0.1;
      p.set(p.x * (0.92 + toe * 0.12), Math.max(-0.05, p.y * (0.86 - toe * 0.24)), p.z * (p.z > 0 ? 1.62 : 1.02));
    });
  foot(upperShoe, shoes, { at: [0, ground + 0.073, 0.018], shine: LEATHER });
  foot(() => bend(tube(0.1, 0.104, 0.042, 20), (p) => p.set(p.x * 1.03, p.y, p.z * (p.z > 0 ? 1.68 : 1.1))), sole, { at: [0, ground + 0.022, 0.018], shine: 0.25, shade: 0.3 });
  foot(() => bend(ball(0.1), (p) => p.set(p.x * 1.1, Math.max(-0.02, p.y * 0.58), p.z * (p.z > 0 ? 0.88 : 0.2))), sole, { at: [0, ground + 0.046, 0.108], shine: 0.35 });
  foot(() => tube(0.074, 0.084, 0.05), darker(shoes, 0.14), { at: [0, ground + 0.128, 0], shine: 0.2 });
  for (const i of [0, 1, 2]) {
    foot(() => pill(0.0095, 0.052), '#ffffff', { at: [0, ground + 0.142 - i * 0.017, 0.078 + i * 0.025], turn: [0, 0, 90], shine: 0.1, shade: 0, line: 0 });
  }
}

function buildExtras(body: Body): void {
  const { look, model, half, chest, shape, origins } = body;
  const extras = look.extras ?? [];
  const color = look.extrasColor ?? '#e2553d';
  const back = -half * 1.02 * TORSO_DEPTH;
  const C = Bone.Chest;
  if (shape.spring) {
    // From the collar to the chin, one long. The character stretches it.
    const turns = 5;
    const path: Triple[] = [];
    for (let i = 0; i <= turns * 10; i++) {
      const t = i / (turns * 10);
      const around = t * turns * Math.PI * 2;
      const wide = 0.078 * (0.9 + 0.1 * Math.cos(t * Math.PI * 2));
      path.push([Math.sin(around) * wide, t, Math.cos(around) * wide]);
    }
    // It is squashed to its real length later, so the wire is made taller here.
    const tall = 1 / shape.spring;
    const coil = bend(sweep(path.map(([x, y, z]): Triple => [x, y / tall, z]), path.map(() => 0.0165)), (p) => p.setY(p.y * tall));
    model.add(Bone.Spring, coil, '#c9d1de', { shine: 1, shade: 0 });
    model.add(C, tube(0.1, 0.112, 0.03), '#8d97a8', { at: [0, origins[Bone.Spring].y - origins[C].y, origins[Bone.Spring].z], shine: 1 });
    model.add(Bone.Head, tube(0.105, 0.09, 0.03), '#8d97a8', { at: [0, 0.0, 0], shine: 1 });
  }
  if (extras.includes('backpack')) {
    model.add(C, block(half * 1.5, chest * 0.95, 0.19, 0.075), color, { at: [0, chest * 0.55, back - 0.075], shine: 0.14 });
    model.add(C, block(half * 1.06, chest * 0.4, 0.08, 0.035), darker(color, 0.14), { at: [0, chest * 0.33, back - 0.175], shine: 0.14 });
    model.add(C, block(half * 0.9, 0.018, 0.02, 0.008), '#ffe9b0', { at: [0, chest * 0.46, back - 0.216], shine: METAL });
    model.add(C, sweep([[-0.05, chest * 1.0, back - 0.07], [-0.04, chest * 1.14, back - 0.07], [0.04, chest * 1.14, back - 0.07], [0.05, chest * 1.0, back - 0.07]], [0.014, 0.016, 0.016, 0.014]), darker(color, 0.25), { shine: 0.2 });
    for (const side of [-1, 1]) {
      model.add(C, sweep([[side * half * 0.6, chest * 0.98, back * 0.7], [side * half * 0.62, chest * 1.0, 0.02], [side * half * 0.64, chest * 0.8, -back + 0.004], [side * half * 0.72, chest * 0.45, -back * 0.86], [side * half * 0.96, chest * 0.22, -back * 0.1]], [0.03, 0.034, 0.034, 0.03, 0.026], 0.5), darker(color, 0.2), { shine: 0.14 });
    }
  }
  if (extras.includes('cape')) {
    // Hangs on its own bone, so it can fly behind while running.
    const top = widthAt(shape, 0.8);
    const cloth = bend(turned([[-chest * 1.42, half * 1.75 * (0.4 + top * 0.6)], [-chest * 0.9, half * 1.5 * (0.2 + top * 0.8)], [-chest * 0.35, half * 1.22 * top], [0, half * 0.8 * top], [0.03, half * 0.6 * top]], { from: Math.PI * 0.62, length: Math.PI * 0.76 }), (p) => {
      const low = Math.max(0, -p.y / (chest * 1.42));
      const around = Math.atan2(p.x, -p.z);
      const wave = 1 + Math.cos(around * 10) * 0.06 * low;
      p.set(p.x * wave, p.y, p.z * wave * 0.8);
    });
    const inside = cloth.clone();
    const index = inside.getIndex();
    if (index) for (let i = 0; i < index.count; i += 3) [index.array[i + 1], index.array[i + 2]] = [index.array[i + 2], index.array[i + 1]];
    inside.computeVertexNormals();
    model.add(Bone.Cape, cloth, color, { shine: 0.1, at: [0, 0, -back * 0.55] });
    model.add(Bone.Cape, inside, darker(color, 0.35), { shine: 0, at: [0, 0, -back * 0.55 + 0.004] });
    model.add(C, ring(0.125 * neckOf(body), 0.036), darker(color, 0.12), { at: [0, chest * 1.0, 0], turn: [82, 0, 0], shine: CLOTH });
    model.add(C, ball(0.032), '#ffd23f', { at: [0, chest * 0.95, 0.13], size: [1, 1, 0.6], shine: METAL });
  }
  if (extras.includes('scarf')) {
    model.add(C, ring(0.13, 0.056), color, { at: [0, chest * 1.04, 0.012], turn: [84, 0, 0], size: [1.12, 1.06, 1], shine: CLOTH });
    model.add(C, ring(0.135, 0.045), darker(color, 0.06), { at: [0, chest * 0.98, 0.016], turn: [96, 8, 0], size: [1.12, 1.06, 1], shine: CLOTH });
    model.add(C, sweep([[0.08, chest * 0.98, -back * 0.9], [0.1, chest * 0.8, -back + 0.028], [0.105, chest * 0.55, -back + 0.03]], [0.04, 0.048, 0.05], 0.42), darker(color, 0.05), { shine: CLOTH });
    // The long end flies behind.
    model.add(Bone.Cape, sweep([[-0.05, 0.02, back * 0.9], [-0.06, -chest * 0.35, back * 1.25], [-0.05, -chest * 0.75, back * 1.2], [-0.07, -chest * 1.05, back * 1.35]], [0.036, 0.05, 0.056, 0.05], 0.36), darker(color, 0.05), { shine: CLOTH });
  }
  if (extras.includes('beads')) {
    const beads = look.extrasColor ?? '#1d1a24';
    model.add(C, sweep([[0, chest * 1.02, back * 0.55], [0.12, chest * 1.02, -0.02], [0.1, chest * 0.88, -back * 0.84], [0, chest * 0.62, -back + 0.018], [-0.1, chest * 0.88, -back * 0.84], [-0.12, chest * 1.02, -0.02], [0, chest * 1.02, back * 0.55]], [0.016, 0.016, 0.016, 0.017, 0.016, 0.016, 0.016]), beads, { shine: 0.8 });
    model.add(C, ball(0.026), beads, { at: [0, chest * 0.61, -back + 0.024], shine: 1 });
  }
  if (extras.includes('strap')) {
    // A bag on a wide strap across the chest.
    const strap = look.extrasColor ?? '#1f1f27';
    model.add(C, sweep([[-half * 0.5, chest * 1.0, 0], [-half * 0.42, chest * 0.88, -back * 0.86], [0, chest * 0.56, -back * 1.02 + 0.012], [half * 0.62, chest * 0.24, -back * 0.86], [half * 1.02, chest * 0.08, 0], [half * 0.55, chest * 0.32, back * 0.95], [-half * 0.2, chest * 0.8, back * 1.02], [-half * 0.5, chest * 1.0, 0]], [0.032, 0.034, 0.034, 0.034, 0.032, 0.034, 0.034, 0.032], 0.42), strap, { shine: 0.12 });
    model.add(C, block(0.09, 0.2, 0.24, 0.05), strap, { at: [half * 1.06, chest * 0.0, -0.02], turn: [0, 0, 6], shine: 0.16 });
    model.add(C, block(0.03, 0.09, 0.18, 0.02), lighter(strap, 0.1), { at: [half * 1.06 + 0.045, chest * -0.06, -0.02], turn: [0, 0, 6], shine: 0.16 });
  }
  if (extras.includes('belt')) {
    // A champion's belt.
    model.add(Bone.Hips, turned([[-0.085, half * 0.93], [-0.075, half * 0.98], [-0.005, half * 0.99], [0.005, half * 0.94]]), '#2a1f2e', { size: [1, 1, TORSO_DEPTH + 0.02], shine: LEATHER });
    const plate = half * 0.98 * TORSO_DEPTH;
    model.add(Bone.Hips, ball(0.105), '#ffc93c', { at: [0, -0.04, plate], size: [1.15, 0.82, 0.32], shine: METAL });
    model.add(Bone.Hips, ball(0.05), '#d93636', { at: [0, -0.04, plate + 0.026], size: [1, 1, 0.4], shine: METAL, line: 0 });
    for (const side of [-1, 1]) model.add(Bone.Hips, ball(0.055), '#ffc93c', { at: [side * half * 0.66, -0.04, plate * 0.8], size: [0.8, 0.95, 0.4], turn: [0, side * 38, 0], shine: METAL });
  }
  if (extras.includes('chain')) {
    model.add(C, ring(0.145, 0.018, 360, 30), '#ffd23f', { at: [0, chest * 0.88, 0.06], turn: [56, 0, 0], shine: METAL });
    model.add(C, ball(0.05), '#ffd23f', { at: [0, chest * 0.6, -back + 0.018], size: [1, 1, 0.42], shine: METAL });
    model.add(C, ring(0.036, 0.008), '#fff0a8', { at: [0, chest * 0.6, -back + 0.036], shine: METAL });
  }
}

/** The part of the chest or the back where a number goes. */
export const shirtPatch = (body: Frame, behind: boolean, thick = 1.05): BufferGeometry =>
  layer(body, thick, 0.26, 0.84, behind ? { from: Math.PI - 0.62, length: 1.24 } : { from: -0.62, length: 1.24 });
