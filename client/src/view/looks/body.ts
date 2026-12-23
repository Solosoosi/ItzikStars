// Everything from the neck down: shirts, pants, shoes, capes and backpacks.

import { ball, block, cone, darker, lighter, pill, ring, shell, tube } from '../sculpt.ts';
import { Bone, type Body } from './parts.ts';

const SHORT_SLEEVES = new Set(['tshirt', 'jersey', 'apron']);

export function buildBody(body: Body): void {
  buildTorso(body);
  buildArms(body);
  buildLegs(body);
  buildExtras(body);
}

function buildTorso({ look, model, half, chest }: Body): void {
  const { shirt } = look;
  const color = shirt.color;
  const accent = shirt.accent ?? darker(color, 0.3);
  const depth = half * 1.32;
  const middle = chest * 0.5;
  const C = Bone.Chest;

  // A soft barrel, a little wider at the shoulders.
  model.add(C, block(half * 2, chest, depth, 0.13), color, { at: [0, middle, 0] });
  model.add(C, ball(half * 0.98, 16), color, { at: [0, chest * 0.7, 0], size: [1.06, 0.62, 0.74] });
  model.add(C, tube(0.1, 0.13, 0.1, 12), look.skin, { at: [0, chest + 0.02, 0] });

  const front = depth / 2;
  switch (shirt.style) {
    case 'tank top':
      model.add(C, block(half * 1.2, chest * 0.3, depth * 1.01, 0.06), look.skin, { at: [0, chest * 0.93, 0.012] });
      for (const side of [-1, 1]) model.add(C, block(0.07, chest * 0.34, depth * 1.08, 0.03), color, { at: [side * half * 0.62, chest * 0.88, 0] });
      model.add(C, block(half * 2.03, 0.05, depth * 1.03, 0.02), accent, { at: [0, chest * 0.12, 0] });
      break;
    case 'hoodie':
      model.add(C, ring(0.16, 0.07, 360, 18), darker(color, 0.12), { at: [0, chest * 0.98, -0.06], turn: [70, 0, 0], size: [1.15, 1, 1] });
      model.add(C, block(half * 1.2, chest * 0.3, 0.05, 0.025), darker(color, 0.14), { at: [0, chest * 0.24, front] });
      for (const side of [-1, 1]) model.add(C, pill(0.011, 0.1, 6), '#ffffff', { at: [side * 0.06, chest * 0.76, front + 0.022] });
      break;
    case 'jacket':
      model.add(C, block(half * 0.72, chest * 0.98, 0.05, 0.02), accent, { at: [0, middle, front] });
      for (const side of [-1, 1]) {
        model.add(C, block(0.075, chest * 0.42, 0.045, 0.018), darker(color, 0.2), { at: [side * half * 0.42, chest * 0.8, front + 0.018], turn: [0, 0, side * -16] });
      }
      model.add(C, ring(0.14, 0.04, 360, 16), darker(color, 0.2), { at: [0, chest * 0.98, -0.02], turn: [78, 0, 0] });
      break;
    case 'jersey':
      model.add(C, ring(0.125, 0.026, 360, 16), accent, { at: [0, chest * 0.99, 0], turn: [90, 0, 0] });
      for (const side of [-1, 1]) model.add(C, block(0.05, chest * 0.85, depth * 0.6, 0.02), accent, { at: [side * half * 0.985, middle, 0] });
      break;
    case 'suit':
      model.add(C, cone(half * 0.52, chest * 0.72, 4), '#ffffff', { at: [0, chest * 0.7, front - 0.03], turn: [180, 45, 0], size: [1, 1, 1] });
      model.add(C, block(0.055, chest * 0.5, 0.03, 0.012), accent, { at: [0, chest * 0.66, front + 0.045] });
      for (const side of [-1, 1]) model.add(C, block(0.08, chest * 0.5, 0.04, 0.02), darker(color, 0.18), { at: [side * half * 0.4, chest * 0.76, front + 0.02], turn: [0, 0, side * -20] });
      break;
    case 'apron':
      model.add(C, block(half * 1.32, chest * 0.95, 0.05, 0.03), accent, { at: [0, chest * 0.4, front] });
      model.add(C, block(half * 0.8, chest * 0.24, 0.05, 0.02), darker(accent, 0.16), { at: [0, chest * 0.3, front + 0.022] });
      model.add(C, block(half * 2.05, 0.045, depth * 1.03, 0.02), darker(accent, 0.1), { at: [0, chest * 0.34, 0] });
      break;
    case 'long sleeves':
      model.add(C, ring(0.125, 0.03, 360, 16), accent, { at: [0, chest * 0.99, 0], turn: [90, 0, 0] });
      break;
    case 'tshirt':
      model.add(C, ring(0.125, 0.024, 360, 16), accent, { at: [0, chest * 0.99, 0], turn: [90, 0, 0] });
      if (!shirt.text) model.add(C, ball(0.09, 12), accent, { at: [0, chest * 0.6, front], size: [1, 1, 0.28] });
      break;
  }
}

function buildArms({ look, model, arms }: Body): void {
  const { shirt } = look;
  const sleeve = shirt.color;
  const trim = shirt.accent ?? darker(sleeve, 0.25);
  const both: [number, number] = [Bone.ArmL, Bone.ArmR];
  const radius = 0.078;
  const bare = shirt.style === 'tank top';
  const short = SHORT_SLEEVES.has(shirt.style);

  model.pair(both, () => pill(radius * 0.92, arms - 0.08), bare || short ? look.skin : sleeve, { at: [0, -arms / 2, 0] });
  model.pair(both, () => ball(radius * 1.25, 12), bare ? look.skin : sleeve, { at: [0, -0.012, 0] });
  if (short) {
    model.pair(both, () => tube(radius * 1.12, radius * 1.42, arms * 0.45, 12), sleeve, { at: [0, -arms * 0.22, 0] });
    model.pair(both, () => ring(radius * 1.3, 0.014, 360, 14), trim, { at: [0, -arms * 0.43, 0], turn: [90, 0, 0] });
  } else if (!bare) {
    model.pair(both, () => ring(radius * 0.98, 0.022, 360, 14), trim, { at: [0, -arms * 0.86, 0], turn: [90, 0, 0] });
  }
  const gloves = look.item?.style === 'gloves';
  if (gloves) {
    const color = look.item?.color ?? '#d93636';
    model.pair(both, () => ball(0.165, 14), color, { at: [0, -arms - 0.06, 0.01], size: [0.95, 1.12, 1] });
    model.pair(both, () => ball(0.07, 10), darker(color, 0.12), { at: [-0.12, -arms - 0.02, 0.06] });
    model.pair(both, () => tube(0.1, 0.115, 0.08, 14), lighter(color, 0.65), { at: [0, -arms + 0.07, 0] });
  } else {
    model.pair(both, () => ball(0.094, 12), look.skin, { at: [0, -arms - 0.02, 0] });
  }
}

function buildLegs({ look, model, legs, half }: Body): void {
  const both: [number, number] = [Bone.LegL, Bone.LegR];
  const { pants } = look;
  const shoes = look.shoes ?? '#333344';
  const radius = 0.098 * (0.75 + half);

  model.add(Bone.Hips, ball(half * 0.97, 16), pants.color, { at: [0, 0.035, 0], size: [1, 0.5, 0.7] });
  if (pants.style === 'long') {
    model.pair(both, () => pill(radius, legs - 0.13), pants.color, { at: [0, -legs * 0.45, 0] });
  } else {
    model.pair(both, () => pill(radius * 0.82, legs - 0.13), look.skin, { at: [0, -legs * 0.45, 0] });
    model.pair(both, () => tube(radius * 0.85, radius * 0.88, 0.05, 12), '#ffffff', { at: [0, -legs * 0.74, 0] });
    if (pants.style === 'shorts') model.pair(both, () => tube(radius * 1.12, radius * 1.32, legs * 0.52, 14), pants.color, { at: [0, -legs * 0.2, 0] });
    else model.add(Bone.Hips, tube(half * 0.86, half * 1.35, legs * 0.62, 20), pants.color, { at: [0, -legs * 0.18, 0], size: [1, 1, 0.82] });
  }
  model.pair(both, () => ball(0.115, 12), shoes, { at: [0, -legs + 0.05, 0.045], size: [0.92, 0.72, 1.42] });
  model.pair(both, () => block(0.19, 0.036, 0.3, 0.018), lighter(shoes, 0.7), { at: [0, -legs - 0.012, 0.045] });
}

function buildExtras({ look, model, half, chest }: Body): void {
  const extras = look.extras ?? [];
  const color = look.extrasColor ?? '#e2553d';
  const back = -(half * 1.32) / 2;
  const C = Bone.Chest;
  if (extras.includes('backpack')) {
    model.add(C, block(half * 1.45, chest * 0.92, 0.2, 0.07), color, { at: [0, chest * 0.55, back - 0.09] });
    model.add(C, block(half * 1.0, chest * 0.4, 0.07, 0.03), darker(color, 0.18), { at: [0, chest * 0.34, back - 0.2] });
    for (const side of [-1, 1]) model.add(C, block(0.05, chest * 0.8, 0.04, 0.016), darker(color, 0.18), { at: [side * half * 0.62, chest * 0.62, -back + 0.006] });
  }
  if (extras.includes('cape')) {
    model.add(C, shell(0.42, (_x, y, z) => Math.min(-0.1 - z, 0.55 - y), 24), color, { at: [0, chest * 0.42, back * 0.2], size: [1.05 * (half / 0.24), 1.12, 0.72] });
    model.add(C, ring(0.15, 0.036, 360, 16), darker(color, 0.15), { at: [0, chest, 0], turn: [90, 0, 0] });
  }
  if (extras.includes('scarf')) {
    model.add(C, ring(0.15, 0.062, 360, 18), color, { at: [0, chest * 1.02, 0.012], turn: [90, 0, 0], size: [1.12, 1.06, 1] });
    model.add(C, block(0.1, 0.26, 0.045, 0.02), darker(color, 0.08), { at: [0.1, chest * 0.7, -back + 0.03], turn: [0, 0, 8] });
  }
  if (extras.includes('chain')) {
    model.add(C, ring(0.15, 0.021, 360, 20), '#ffd23f', { at: [0, chest * 0.88, 0.07], turn: [58, 0, 0] });
    model.add(C, ball(0.045, 10), '#ffd23f', { at: [0, chest * 0.63, -back + 0.02], size: [1, 1, 0.5] });
  }
}
