// Everything from the neck down: shirts, arms, hands, pants, shoes, capes and backpacks.

import type { BufferGeometry, ColorRepresentation } from 'three';
import { ball, bend, block, darker, lighter, limb, pill, ring, sweep, tube, turned } from '../sculpt.ts';
import { Bone, type Body, TORSO_DEPTH, torsoProfile } from './parts.ts';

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

/** A layer of clothes over the upper body, between two heights (0 is the waist, 1 the neck). */
const layer = (half: number, chest: number, thick: number, from: number, to: number, slice?: { from: number; length: number }) => {
  const profile = torsoProfile(half, chest).map(([y, r]): [number, number] => [y, r * thick]);
  const radiusAt = (y: number): number => {
    const next = Math.max(1, profile.findIndex(([h]) => h >= y));
    const [[y0, r0], [y1, r1]] = [profile[next - 1], profile[next]];
    return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  };
  const cut = profile.filter(([y]) => y > from * chest + 0.01 && y < to * chest - 0.01);
  return turned([[from * chest, radiusAt(from * chest)], ...cut, [to * chest, radiusAt(to * chest)]], slice);
};

/** Around the front of the body, `wide` degrees to both sides. The wheel starts at +z. */
const front = (wide: number) => ({ from: (-wide * Math.PI) / 180, length: (wide * 2 * Math.PI) / 180 });

function buildTorso({ look, model, half, chest }: Body): void {
  const { shirt } = look;
  const color = shirt.color;
  const accent = shirt.accent ?? darker(color, 0.3);
  const C = Bone.Chest;
  const flat: [number, number, number] = [1, 1, TORSO_DEPTH];
  /** The front of the chest at a height from 0 to 1. */
  const face = (height: number, out = 0): number => {
    const profile = torsoProfile(half, chest);
    const y = height * chest;
    const i = Math.max(1, profile.findIndex(([h]) => h >= y));
    const [[y0, r0], [y1, r1]] = [profile[i - 1], profile[i]];
    return (r0 + ((r1 - r0) * (y - y0)) / (y1 - y0)) * TORSO_DEPTH + out;
  };

  const tank = shirt.style === 'tank top';
  model.add(C, turned(torsoProfile(half, chest)), tank ? look.skin : color, { size: flat, shine: tank ? SKIN : CLOTH });
  model.add(C, limb(0.082, 0.1, 0.08), look.skin, { at: [0, chest + 0.06, 0], shine: SKIN });
  /** A soft fold in the cloth. */
  const fold = (x: number, y: number, long: number, turn: number) =>
    model.add(C, pill(0.012, long), darker(color, 0.1), { line: 0, at: [x * half, y * chest, face(y, -0.004) * Math.sqrt(Math.max(0, 1 - x * x * 0.8))], turn: [0, 0, turn], size: [1, 1, 0.6], shine: 0 });
  const collar = (thick: number, tint: ColorRepresentation, wide = 1) =>
    model.add(C, ring(0.115 * wide, thick), tint, { at: [0, chest * 1.0, 0.006], turn: [82, 0, 0], size: [1.08, 1, 1], shine: CLOTH });
  const hem = (tint: ColorRepresentation, y = 0.02) =>
    model.add(C, layer(half, chest, 1.035, y, y + 0.12), tint, { size: flat, shine: CLOTH, shade: 0.08 });

  switch (shirt.style) {
    case 'tank top':
      model.add(C, layer(half, chest, 1.03, -0.02, 0.74), color, { size: flat, shine: CLOTH });
      for (const side of [-1, 1]) {
        model.add(C, sweep([[side * half * 0.62, chest * 0.68, face(0.7, 0.004)], [side * half * 0.56, chest * 0.9, face(0.9, 0.012)], [side * half * 0.54, chest * 1.02, 0.02], [side * half * 0.56, chest * 0.9, -face(0.9, 0.012)], [side * half * 0.62, chest * 0.68, -face(0.7, 0.004)]], [0.04, 0.036, 0.034, 0.036, 0.04], 0.55), color, { shine: CLOTH });
      }
      hem(accent);
      // Collar bones and a chest under the shirt.
      for (const side of [-1, 1]) model.add(C, ball(half * 0.5), color, { at: [side * half * 0.42, chest * 0.6, face(0.6, -half * 0.36)], size: [1, 0.7, 0.8], shine: CLOTH, shade: 0.1 });
      break;
    case 'hoodie':
      model.add(C, ring(0.135, 0.062), color, { at: [0, chest * 1.0, -0.035], turn: [66, 0, 0], size: [1.12, 1.15, 1], shine: CLOTH });
      model.add(C, bend(ball(0.17), (p) => p.set(p.x, p.y * (p.z > 0 ? 0.6 : 1), p.z * 0.62)), darker(color, 0.08), { at: [0, chest * 0.92, -half * 0.72], shine: CLOTH });
      model.add(C, layer(half, chest, 1.075, 0.06, 0.4, front(48)), darker(color, 0.1), { size: flat, shine: CLOTH });
      hem(darker(color, 0.14), 0);
      for (const side of [-1, 1]) {
        model.add(C, sweep([[side * 0.055, chest * 0.93, face(0.9, 0.05)], [side * 0.06, chest * 0.78, face(0.78, 0.03)], [side * 0.052, chest * 0.62, face(0.62, 0.022)]], [0.011, 0.011, 0.012]), accent, { shine: 0.2 });
        model.add(C, ball(0.017), accent, { at: [side * 0.052, chest * 0.61, face(0.61, 0.022)], shine: 0.3 });
      }
      break;
    case 'jacket':
      model.add(C, layer(half, chest, 1.02, -0.03, 0.96, front(26)), accent, { size: flat, shine: CLOTH });
      model.add(C, layer(half, chest, 1.1, -0.08, 0.9, { from: 0.42, length: Math.PI * 2 - 0.84 }), color, { size: flat, shine: 0.14 });
      for (const side of [-1, 1]) {
        model.add(C, block(0.085, chest * 0.44, 0.035, 0.016), darker(color, 0.16), { at: [side * half * 0.56, chest * 0.76, face(0.76, 0.008)], turn: [-6, side * 26, side * -14], shine: 0.14 });
        model.add(C, block(0.1, 0.035, 0.02, 0.01), darker(color, 0.22), { at: [side * half * 0.74, chest * 0.24, face(0.24, -0.02)], turn: [0, side * 40, 0] });
        for (const y of [0.18, 0.4]) model.add(C, ball(0.017), '#ffd86b', { at: [side * half * 0.5, chest * y, face(y, -0.004)], size: [1, 1, 0.6], shine: METAL });
      }
      collar(0.036, darker(color, 0.16), 1.12);
      break;
    case 'jersey':
      collar(0.022, accent);
      for (const side of [-1, 1]) model.add(C, layer(half, chest, 1.012, 0, 0.8, { from: side * (Math.PI / 2) - 0.2, length: 0.4 }), accent, { size: flat, shine: 0.18 });
      hem(accent, -0.02);
      fold(0.5, 0.3, 0.05, 30);
      fold(-0.5, 0.26, 0.05, -30);
      break;
    case 'suit':
      model.add(C, layer(half, chest, 1.02, 0.34, 1, front(30)), '#ffffff', { size: flat, shine: CLOTH });
      model.add(C, layer(half, chest, 1.07, -0.08, 0.36, front(46)), color, { size: flat, shine: 0.12 });
      model.add(C, layer(half, chest, 1.07, -0.08, 0.92, { from: 0.44, length: Math.PI * 2 - 0.88 }), color, { size: flat, shine: 0.12 });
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
      model.add(C, layer(half, chest, 1.06, -0.14, 0.78, front(50)), accent, { size: flat, shine: CLOTH });
      model.add(C, layer(half, chest, 1.1, 0.08, 0.36, front(30)), darker(accent, 0.12), { size: flat, shine: CLOTH });
      model.add(C, layer(half, chest, 1.05, 0.28, 0.37), darker(accent, 0.1), { size: flat, shine: CLOTH, shade: 0 });
      for (const side of [-1, 1]) model.add(C, sweep([[side * half * 0.5, chest * 0.76, face(0.76, 0.01)], [side * 0.11, chest * 0.96, face(0.92, 0.02)], [side * 0.09, chest * 1.05, 0]], [0.017, 0.017, 0.017], 0.7), darker(accent, 0.1), { shine: CLOTH });
      for (const side of [-1, 1]) model.add(C, sweep([[0, chest * 0.32, -face(0.32, 0.01)], [side * 0.09, chest * 0.38, -face(0.32, 0.03)], [side * 0.1, chest * 0.28, -face(0.32, 0.03)], [0, chest * 0.32, -face(0.32, 0.012)]], [0.012, 0.018, 0.018, 0.012]), darker(accent, 0.1), { shine: CLOTH });
      break;
    case 'long sleeves':
      collar(0.026, accent);
      hem(accent, -0.02);
      fold(0.45, 0.32, 0.06, 28);
      fold(-0.45, 0.28, 0.06, -28);
      break;
    case 'tshirt':
      collar(0.022, accent);
      if (!shirt.text) model.add(C, ball(0.082), accent, { at: [0, chest * 0.6, face(0.6, -0.012)], size: [1, 1, 0.3], turn: [-3, 0, 0], shine: CLOTH });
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
  const { look, model, arm } = body;
  const { shirt, item } = look;
  const sleeve = shirt.color;
  const trim = shirt.accent ?? darker(sleeve, 0.25);
  const upper: [number, number] = [Bone.ArmL, Bone.ArmR];
  const fore: [number, number] = [Bone.ForeL, Bone.ForeR];
  const bare = shirt.style === 'tank top';
  const short = SHORT_SLEEVES.has(shirt.style);
  const strong = Math.max(0.9, Math.min(1.25, look.width ?? 1));

  const upperColor = bare || short ? look.skin : sleeve;
  const foreColor = upperColor;
  const cloth = bare || short ? SKIN : CLOTH;
  model.pair(upper, () => limb(0.083 * strong, 0.066 * strong, arm, bare || short ? 0.012 * strong : 0.004), upperColor, { shine: cloth, shade: 0.12 });
  model.pair(fore, () => limb(0.068 * strong, 0.054 * strong, arm * 0.9, 0.012 * strong), foreColor, { shine: cloth, shade: 0.12 });
  if (short) {
    model.pair(upper, () => turned([[-arm * 0.66, 0.104 * strong], [-arm * 0.3, 0.108 * strong], [0, 0.104 * strong], [0.07 * strong, 0.074 * strong], [0.1 * strong, 0.01]]), sleeve, { shine: CLOTH });
    model.pair(upper, () => ring(0.1 * strong, 0.013), trim, { at: [0, -arm * 0.64, 0], turn: [90, 0, 0], shine: CLOTH });
    // The dark inside of the sleeve.
    model.pair(upper, () => tube(0.098 * strong, 0.098 * strong, 0.004), darker(sleeve, 0.4), { at: [0, -arm * 0.63, 0], shine: 0 });
  } else if (!bare) {
    model.pair(fore, () => tube(0.064 * strong, 0.07 * strong, 0.045), shirt.style === 'suit' ? '#ffffff' : darker(sleeve, 0.14), { at: [0, -arm * 0.84, 0], shine: CLOTH });
    if (shirt.style === 'hoodie' || shirt.style === 'long sleeves') model.pair(upper, () => ring(0.079 * strong, 0.01), darker(sleeve, 0.08), { at: [0, -arm * 0.72, 0], turn: [80, 0, 14], shine: 0 });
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

function buildLegs({ look, model, legs, half }: Body): void {
  const thigh: [number, number] = [Bone.LegL, Bone.LegR];
  const shin: [number, number] = [Bone.ShinL, Bone.ShinR];
  const { pants } = look;
  const shoes = look.shoes ?? '#333344';
  const part = legs / 2;
  const strong = 0.72 + half * 1.28;
  const long = pants.style === 'long';

  // Hips with a belt line.
  model.add(Bone.Hips, turned([[-0.115, half * 0.3], [-0.09, half * 0.68], [-0.05, half * 0.87], [-0.01, half * 0.82], [0.02, half * 0.6]]), pants.color, { size: [1, 1, TORSO_DEPTH], shine: CLOTH });
  if (pants.style !== 'skirt') {
    model.add(Bone.Hips, turned([[-0.062, half * 0.89], [-0.052, half * 0.915], [-0.03, half * 0.915], [-0.02, half * 0.88]]), darker(pants.color, 0.34), { size: [1, 1, TORSO_DEPTH + 0.01], shine: LEATHER });
    if (long) model.add(Bone.Hips, block(0.055, 0.045, 0.02, 0.01), '#ffd86b', { at: [0, -0.042, half * 0.915 * TORSO_DEPTH + 0.004], shine: METAL, line: 0.5 });
  }

  const leg = long ? pants.color : look.skin;
  const cloth = long ? CLOTH : SKIN;
  model.pair(thigh, () => limb(0.09 * strong, 0.082 * strong, part, long ? 0.004 : 0.01), leg, { shine: cloth, shade: 0.1 });
  model.pair(shin, () => limb(0.081 * strong, 0.064 * strong, part * 0.72, 0.008), leg, { shine: cloth, shade: 0.12 });
  if (long) {
    model.pair(shin, () => turned([[-0.03, 0.09 * strong], [-0.02, 0.108 * strong], [0.012, 0.108 * strong], [0.045, 0.084 * strong]]), darker(pants.color, 0.1), { at: [0, -part * 0.48, 0.004], shine: CLOTH });
  } else {
    model.pair(shin, () => tube(0.068 * strong, 0.07 * strong, 0.075), '#ffffff', { at: [0, -part * 0.66, 0], shine: CLOTH });
    if (pants.style === 'shorts') {
      model.pair(thigh, () => turned([[-part * 0.92, 0.128 * strong], [-part * 0.5, 0.122 * strong], [-0.01, 0.106 * strong], [0.03, 0.08 * strong], [0.045, 0.01]]), pants.color, { shine: CLOTH });
      model.pair(thigh, () => ring(0.123 * strong, 0.01), darker(pants.color, 0.14), { at: [0, -part * 0.9, 0], turn: [90, 0, 0], shine: CLOTH });
      model.pair(thigh, () => tube(0.12 * strong, 0.12 * strong, 0.004), darker(pants.color, 0.45), { at: [0, -part * 0.9, 0], shine: 0 });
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

  // Sneakers: sole, toe cap, tongue and laces.
  const ground = -part - 0.022;
  const sole = lighter(shoes, 0.82);
  const upperShoe = () =>
    bend(ball(0.1), (p) => {
      const toe = Math.max(0, p.z) / 0.1;
      p.set(p.x * (0.92 + toe * 0.12), Math.max(-0.05, p.y * (0.86 - toe * 0.24)), p.z * (p.z > 0 ? 1.62 : 1.02));
    });
  model.pair(shin, upperShoe, shoes, { at: [0, ground + 0.073, 0.018], shine: LEATHER });
  model.pair(shin, () => bend(tube(0.1, 0.104, 0.042, 20), (p) => p.set(p.x * 1.03, p.y, p.z * (p.z > 0 ? 1.68 : 1.1))), sole, { at: [0, ground + 0.022, 0.018], shine: 0.25, shade: 0.3 });
  model.pair(shin, () => bend(ball(0.082), (p) => p.set(p.x * 1.08, Math.max(-0.02, p.y * 0.62), p.z * 0.72)), sole, { at: [0, ground + 0.05, 0.13], shine: 0.35 });
  model.pair(shin, () => tube(0.074, 0.084, 0.05), darker(shoes, 0.14), { at: [0, ground + 0.128, 0], shine: 0.2 });
  for (const i of [0, 1, 2]) {
    model.pair(shin, () => pill(0.0095, 0.052), '#ffffff', { at: [0, ground + 0.142 - i * 0.017, 0.078 + i * 0.025], turn: [0, 0, 90], shine: 0.1, shade: 0, line: 0 });
  }
}

function buildExtras({ look, model, half, chest }: Body): void {
  const extras = look.extras ?? [];
  const color = look.extrasColor ?? '#e2553d';
  const back = -half * 1.02 * TORSO_DEPTH;
  const C = Bone.Chest;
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
    const cloth = bend(turned([[-chest * 1.42, half * 1.75], [-chest * 0.9, half * 1.5], [-chest * 0.35, half * 1.22], [0, half * 0.8], [0.03, half * 0.6]], { from: Math.PI * 0.62, length: Math.PI * 0.76 }), (p) => {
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
    model.add(C, ring(0.125, 0.036), darker(color, 0.12), { at: [0, chest * 1.0, 0], turn: [82, 0, 0], shine: CLOTH });
    model.add(C, ball(0.032), '#ffd23f', { at: [0, chest * 0.95, 0.13], size: [1, 1, 0.6], shine: METAL });
  }
  if (extras.includes('scarf')) {
    model.add(C, ring(0.13, 0.056), color, { at: [0, chest * 1.04, 0.012], turn: [84, 0, 0], size: [1.12, 1.06, 1], shine: CLOTH });
    model.add(C, ring(0.135, 0.045), darker(color, 0.06), { at: [0, chest * 0.98, 0.016], turn: [96, 8, 0], size: [1.12, 1.06, 1], shine: CLOTH });
    model.add(C, sweep([[0.08, chest * 0.98, -back * 0.9], [0.1, chest * 0.8, -back + 0.028], [0.105, chest * 0.55, -back + 0.03]], [0.04, 0.048, 0.05], 0.42), darker(color, 0.05), { shine: CLOTH });
    // The long end flies behind.
    model.add(Bone.Cape, sweep([[-0.05, 0.02, back * 0.9], [-0.06, -chest * 0.35, back * 1.25], [-0.05, -chest * 0.75, back * 1.2], [-0.07, -chest * 1.05, back * 1.35]], [0.036, 0.05, 0.056, 0.05], 0.36), darker(color, 0.05), { shine: CLOTH });
  }
  if (extras.includes('chain')) {
    model.add(C, ring(0.145, 0.018, 360, 30), '#ffd23f', { at: [0, chest * 0.88, 0.06], turn: [56, 0, 0], shine: METAL });
    model.add(C, ball(0.05), '#ffd23f', { at: [0, chest * 0.6, -back + 0.018], size: [1, 1, 0.42], shine: METAL });
    model.add(C, ring(0.036, 0.008), '#fff0a8', { at: [0, chest * 0.6, -back + 0.036], shine: METAL });
  }
}

/** The part of the chest or the back where a number goes. */
export const shirtPatch = (half: number, chest: number, behind: boolean): BufferGeometry =>
  layer(half, chest, 1.03, 0.26, 0.84, behind ? { from: Math.PI - 0.62, length: 1.24 } : { from: -0.62, length: 1.24 });
