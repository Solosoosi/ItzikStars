// Everything from the neck down. A slim, smooth body, and on top of it clothes in layers:
// every shirt, pair of pants and shoe has hems, seams, folds, pockets and trims.

import { BufferAttribute, type BufferGeometry, Color, type ColorRepresentation, Vector3 } from 'three';
import { ball, bend, type Bind, block, close, cone, darker, ease, lighter, lump, mix, paint, ring, sheet, steps, sweep, type Triple, tube } from '../sculpt.ts';
import { type Crease, type Form, only, outline, piece, spotOn, stitch, tone, trace, turnOver, wear } from './form.ts';
import { armForm, type Body, Bone, type Frame, legForm, torsoForm, widthAt } from './parts.ts';

const CLOTH = 0.05;
const SKIN = 0.16;
const LEATHER = 0.32;
const METAL = 1;
const GOLD = '#ffc531';
const { PI, abs, cos, exp, max, min, sin } = Math;
const SIDES = [-1, 1] as const;

interface Forms {
  torso: Form;
  /** Right (−1) and left (1). */
  arms: Record<-1 | 1, Form>;
  legs: Record<-1 | 1, Form>;
  /** The height of a spot on the upper body: 0 is the hips, 1 the neck. */
  up(t: number): number;
}

export function buildBody(body: Body): void {
  const forms: Forms = {
    torso: torsoForm(body),
    arms: { [-1]: armForm(body, -1), [1]: armForm(body, 1) } as Forms['arms'],
    legs: { [-1]: legForm(body, -1), [1]: legForm(body, 1) } as Forms['legs'],
    up: (t) => body.hips + t * body.chest,
  };
  buildPants(body, forms);
  buildShoes(body, forms);
  buildShirt(body, forms);
  buildArms(body, forms);
  buildExtras(body, forms);
}

/** Darker right under something, such as the chin or a shirt that hangs over the pants. */
const under = (top: number, deep: number, strength = 1) => (_a: number, y: number): number => strength * ease(top - deep, top, y);

/** How far a shirt hangs down over the pants. */
const hemOf = ({ look, hips, chest }: Body): number => hips - 0.03 - 0.34 * chest * (look.shirt.baggy ?? 0);

// ------------------------------------------------------------------ shirts

function buildShirt(body: Body, { torso, up }: Forms): void {
  const { look, model, hips, chest, shape } = body;
  const { shirt, skin } = look;
  const { color, baggy = 0 } = shirt;
  /** Shirts with a drawing are one color. */
  const accent = shirt.print ? darker(color, 0.16) : (shirt.accent ?? darker(color, 0.3));
  const hem = hemOf(body);
  const chin = under(up(1.08), chest * 0.3, 0.9);

  // Neck and what the shirt leaves open.
  wear(model, torso, { color: skin, from: up(0.66), to: up(1.28), out: 0, thick: 0, shine: SKIN, dark: under(up(1.25), chest * 0.3), fade: 0 });

  /** Folds from the armpits to the middle, and around the waist. */
  const folds: Crease[] = SIDES.flatMap((s) => [
    { a: s * 1.0, y: up(0.66), long: 0.12, turn: s * 38, deep: 0.9 },
    { a: s * 0.85, y: up(0.2), long: 0.13, turn: s * -24, deep: 0.9 },
    { a: s * 1.25, y: up(0.08), long: 0.1, turn: s * -14, deep: 0.8 },
    { a: PI - s * 0.7, y: up(0.24), long: 0.14, turn: s * 26, deep: 0.8 },
  ]);
  if (baggy) folds.push({ a: 0.5, y: hem + 0.07, long: 0.11, turn: 70, deep: 1 }, { a: -0.7, y: hem + 0.06, long: 0.1, turn: 105, deep: 1 }, { a: -0.15, y: up(0.3), long: 0.12, turn: 18, deep: 0.8 }, { a: 2.4, y: hem + 0.07, long: 0.12, turn: 80, deep: 1 });

  const { sixPack = 0 } = shape;
  /** Three pairs of muscles on the belly: 1 on top of each, and 0 in the lines between them. */
  const muscle = (a: number, y: number): number => {
    const [side, row] = [abs(a) / 0.46, ((y - up(0.03)) / (up(0.51) - up(0.03))) * 3];
    if (side > 1 || row < 0 || row > 3) return 0;
    return (1 - abs(side * 2 - 1) ** 3.4) * (1 - abs((row % 1) * 2 - 1) ** 3.4);
  };
  /** The lines around them, and the one below the chest. */
  const cuts = (a: number, y: number): number => {
    const edge = (1 - ease(0.42, 0.62, abs(a))) * ease(up(0.0), up(0.06), y) * (1 - ease(up(0.5), up(0.56), y));
    const chest = exp(-(((y - up(0.545 + 0.05 * min(1, abs(a) / 0.7) ** 2)) / 0.011) ** 2)) * (1 - ease(0.75, 1.0, abs(a)));
    return sixPack * max(edge * (1 - min(1, muscle(a, y) * 1.7)) * 1.25, chest);
  };

  /** How far the cloth is off the body. Loose shirts swing out below. */
  const drape = (base: number) => (a: number, t: number): number => {
    const y = hem + (up(0.97) - hem) * t;
    const low = 1 - ease(hem, up(0.42), y);
    const strong = max(0, (shape.shoulders ?? 0) - 0.3, sixPack * 0.6);
    // Two flat chest muscles, with a line between them.
    const side = abs(a) / 0.62;
    const plate = strong * (0.03 * exp(-((side - 0.95) ** 4) * 1.4) * ease(up(0.46), up(0.56), y) * (1 - ease(up(0.8), up(0.93), y)) - 0.016 * exp(-((side / 0.16) ** 2)) * ease(up(0.4), up(0.62), y) * (1 - ease(up(0.8), up(0.9), y)));
    return base + muscle(a, y) * sixPack * 0.02 + low * (0.012 * (1 - sixPack) + baggy * 0.036) + (y < hips ? baggy * 0.012 * (1 + sin(a * 5 + 1) * 0.5) : 0) + plate;
  };
  const wavy = (a: number): number => hem + sin(a * 2 + 0.6) * 0.006 + (baggy ? sin(a * 3) * 0.006 : 0);
  /** The main piece of a shirt. */
  const main = (base: number, neckline: (a: number) => number, tint: ColorRepresentation = color, knit = 0) =>
    wear(model, torso, { color: tint, from: wavy, to: neckline, out: drape(base), thick: base + 0.012 + baggy * 0.03, creases: knit || sixPack ? [] : folds, dark: sixPack ? (a, y) => max(chin(a, y), cuts(a, y)) : chin, fade: 0.26, shine: sixPack ? 0.14 : CLOTH, fine: sixPack ? 2 : baggy || (shape.shoulders ?? 0) > 0.4 ? 1.35 : 1.15, knit });
  /** A band along the lower edge. */
  const band = (tint: ColorRepresentation, tall: number, base: number, knit = 0) =>
    wear(model, torso, { color: tint, from: (a) => wavy(a) - 0.002, to: (a) => wavy(a) + tall, out: (a, t) => drape(base)(a, (t * tall) / (up(0.97) - hem)) + 0.005, thick: 0.01, fade: 0.08, shine: CLOTH, knit, line: 0.6 });
  const collar = (neckline: (a: number) => number, tint: ColorRepresentation, tall: number, out: number, knit = 0) =>
    wear(model, torso, { color: tint, from: (a) => neckline(a) - tall * 0.5, to: (a) => neckline(a) + tall * 0.5, out, thick: out * 0.9, fade: 0.05, dark: under(up(1.1), chest * 0.2, 0.5), shine: CLOTH, knit, line: 0.6 });
  /** Round in front, a bit higher behind. */
  const round = (low: number, high = 1.0) => (a: number): number => up(high - (high - low) * ease(0.1, 1, max(0, cos(a))));
  const hemStitch = (base: number, above: number) => {
    if (!close()) return;
    trace(model, torso, Array.from({ length: 25 }, (_, i): [number, number, number] => {
      const a = (i / 24) * PI * 2 - PI;
      return [a, wavy(a) + above, drape(base)(a, above / (up(0.97) - hem)) + 0.0025];
    }), { color: darker(color, 0.3), wide: 0.0026, thick: 0.0018 });
  };

  switch (shirt.style) {
    case 'tshirt': {
      const neck = round(0.9);
      main(0.013, neck);
      collar(neck, accent, 0.03, 0.019, 0);
      hemStitch(0.013, 0.02);
      break;
    }
    case 'polo': {
      // Open at the top, with two buttons and a collar that folds over.
      const slit = (a: number): number => up(0.98 - 0.2 * max(0, 1 - abs(a) / 0.24) - 0.05 * max(0, cos(a)));
      main(0.013, slit);
      hemStitch(0.013, 0.02);
      for (const s of SIDES) {
        trace(model, torso, [[s * 0.2, up(0.93), 0.021], [s * 0.05, up(0.77), 0.02], [s * 0.07, up(0.56), 0.0185]], { color: lighter(color, 0.02), wide: 0.013, thick: 0.005, line: 0.5 });
        // Each half of the collar ends in a point.
        wear(model, torso, {
          color, from: (a) => up(0.99 - 0.26 * max(0, 1 - abs(abs(a) - 0.42) / 0.5) - 0.05 * max(0, cos(a))), to: (a) => up(1.13 - 0.12 * max(0, cos(a))),
          arc: s > 0 ? [0.16, PI + 0.01] : [-PI - 0.01, -0.16], out: (_a, t) => 0.046 - t * 0.02, thick: 0.013, fade: 0.08, shine: CLOTH, line: 0.8,
        });
        trace(model, torso, [[s * 0.2, up(1.01), 0.033], [s * 0.42, up(0.735), 0.05], [s * 0.9, up(0.96), 0.05]], { color: accent, wide: 0.003, thick: 0.002, line: 0 });
      }
      for (const y of [0.7, 0.61]) piece(model, spotOn(torso, 0, up(y)), outline.box(0.017, 0.017, 2), { color: '#ffffff', out: 0.022, thick: 0.007, shine: 0.4, line: 0.5, fine: 0.5, bind: torso.bind });
      break;
    }
    case 'jersey': {
      // A V at the neck, panels down the sides and stripes.
      const neck = (a: number): number => up(1.0 - 0.17 * max(0, 1 - abs(a) / 0.7) - 0.03 * max(0, cos(a)));
      main(0.013, neck);
      collar(neck, accent, 0.026, 0.019);
      for (const s of SIDES) wear(model, torso, { color: accent, from: hem + 0.012, to: up(0.7), arc: (t) => (s > 0 ? [PI / 2 - 0.34 + t * 0.2, PI / 2 + 0.34 - t * 0.2] : [-PI / 2 - 0.34 + t * 0.2, -PI / 2 + 0.34 - t * 0.2]), out: (a, t) => drape(0.017)(a, t * 0.7), thick: 0.006, fade: 0.2, line: 0 });
      band(accent, 0.022, 0.013);
      hemStitch(0.013, 0.032);
      break;
    }
    case 'tank top': {
      // Wide straps, open at the sides. The arms and shoulders are bare.
      wear(model, torso, { color: skin, from: up(0.3), to: up(1.02), out: 0.002, thick: 0, shine: SKIN, dark: chin, fade: 0.1 });
      const cut = (a: number): number => {
        const around = min(abs(a), PI - abs(a));
        const strap = exp(-(((around - 0.72) / 0.3) ** 4));
        return up((around < 0.72 ? 0.74 : 0.6) + strap * (around < 0.72 ? 0.25 : 0.39));
      };
      wear(model, torso, { color, from: wavy, to: cut, out: drape(0.012), thick: 0.012, creases: folds, dark: chin, fade: 0.24, shine: CLOTH, fine: 1.7 });
      trace(model, torso, Array.from({ length: 49 }, (_, i): [number, number, number] => {
        const a = (i / 48) * PI * 2 - PI;
        return [a, cut(a) - 0.004, 0.0185];
      }), { color: accent, wide: 0.0065, thick: 0.004 });
      band(accent, 0.018, 0.012);
      break;
    }
    case 'hoodie':
    case 'sweater':
    case 'long sleeves': {
      const thick = shirt.style === 'long sleeves' ? 0.015 : 0.024;
      const neck = shirt.style === 'hoodie' ? round(0.86) : round(0.93, 1.02);
      const ribs = shirt.style === 'long sleeves' ? 0 : 34;
      main(thick, neck, color, shirt.style === 'sweater' ? 22 : 0);
      if (shirt.style === 'long sleeves') {
        collar(neck, accent, 0.03, 0.02);
        hemStitch(thick, 0.022);
      } else band(darker(color, 0.1), 0.05, thick - 0.006, ribs);
      if (shirt.style === 'sweater') {
        // A thick rolled collar and two bands across the chest.
        collar(round(0.98, 1.05), darker(color, 0.08), 0.075, 0.036, ribs);
        for (const y of [0.5, 0.62]) wear(model, torso, { color: lighter(color, 0.16), from: up(y), to: up(y + 0.055), out: (a) => drape(thick + 0.002)(a, 0.6), thick: 0.006, fade: 0.1, line: 0 });
      }
      if (shirt.style === 'hoodie') buildHood(body, { torso, up } as Forms, thick, accent);
      break;
    }
    case 'jacket': {
      // An open jacket over a shirt, with a zip, pockets and a collar that stands up.
      const neck = round(0.9);
      main(0.012, neck, accent);
      collar(neck, darker(accent, 0.1), 0.028, 0.018);
      const open = (t: number): [number, number] => [0.3 + t * 0.16, PI * 2 - 0.3 - t * 0.16];
      const top = (a: number): number => up(0.99 - 0.1 * max(0, cos(a)));
      wear(model, torso, { color, from: hem - 0.012, to: top, arc: open, out: (a, t) => 0.026 + (1 - t) * 0.012 + drape(0)(a, t), thick: 0.02, creases: folds, dark: chin, fade: 0.26, shine: 0.1, fine: 1.2 });
      wear(model, torso, { color: darker(color, 0.14), from: hem - 0.016, to: hem + 0.03, arc: [0.3, PI * 2 - 0.3], out: 0.044, thick: 0.012, knit: 30, fade: 0.05, line: 0.6 });
      wear(model, torso, { color: darker(color, 0.12), from: up(0.9), to: (a) => up(1.12 - 0.08 * max(0, cos(a))), arc: [0.5, PI * 2 - 0.5], out: (_a, t) => 0.032 + t * 0.022, thick: 0.014, fade: 0.05, line: 0.8 });
      for (const s of SIDES) {
        const edge = (t: number): number => s * (0.34 + t * 0.16);
        trace(model, torso, [0.02, 0.3, 0.6, 0.86].map((t): [number, number] => [edge(t), hem + (up(0.95) - hem) * t]), { color: '#d9dde6', wide: 0.0045, thick: 0.003, out: 0.044, shine: METAL });
        const pocket = spotOn(torso, s * 0.86, up(0.68), s * -6);
        piece(model, pocket, outline.shield(0.088, 0.085), { color: lighter(color, 0.05), out: 0.028, thick: 0.01, bind: torso.bind });
        piece(model, spotOn(torso, s * 0.86, up(0.68) + 0.034, s * -6), outline.box(0.098, 0.034, 5), { color: darker(color, 0.1), out: 0.036, thick: 0.01, bind: torso.bind });
        piece(model, spotOn(torso, s * 0.86, up(0.68) + 0.026, 0), outline.box(0.015, 0.015, 2), { color: GOLD, out: 0.045, thick: 0.006, dome: 0.004, shine: METAL, line: 0, fine: 0.5, bind: torso.bind });
        trace(model, torso, [[s * 0.72, up(0.24)], [s * 1.12, up(0.32)]], { color: darker(color, 0.4), wide: 0.007, thick: 0.003, out: 0.036 });
      }
      break;
    }
    case 'flannel': {
      // Warm and open over a white T-shirt, with squares: wide bands around, wide ones down, and thin light ones between them.
      const neck = round(0.9);
      const white = '#f6f3ec';
      main(0.012, neck, white);
      collar(neck, darker(white, 0.12), 0.028, 0.018);
      const edge = (t: number): number => 0.36 + t * 0.12;
      const top = (a: number): number => up(0.99 - 0.1 * max(0, cos(a)));
      const share = (y: number): number => (y - hem) / (up(0.97) - hem);
      const cloth = (a: number, t: number): number => 0.026 + (1 - t) * 0.012 + drape(0)(a, t);
      // The dark lining looks out along the edges.
      wear(model, torso, { color: darker(color, 0.55), from: hem - 0.006, to: top, arc: (t) => [edge(t) - 0.07, PI * 2 - edge(t) + 0.07], out: (a, t) => cloth(a, t) - 0.008, thick: 0.014, dark: chin, fade: 0.2, shine: 0.02, fine: 1.2 });
      wear(model, torso, { color, from: hem - 0.012, to: top, arc: (t) => [edge(t), PI * 2 - edge(t)], out: cloth, thick: 0.02, creases: folds, dark: chin, fade: 0.26, shine: 0.05, fine: 1.2 });
      for (const y of [0.08, 0.4, 0.72]) {
        const at = share(up(y));
        wear(model, torso, { color: accent, from: up(y), to: up(y + 0.12), arc: [edge(at) + 0.02, PI * 2 - edge(at) - 0.02], out: (a) => cloth(a, at) + 0.0045, thick: 0.004, fade: 0.1, line: 0 });
        const thin = share(up(y + 0.2));
        wear(model, torso, { color: lighter(color, 0.45), from: up(y + 0.2), to: up(y + 0.222), arc: [edge(thin) + 0.02, PI * 2 - edge(thin) - 0.02], out: (a) => cloth(a, thin) + 0.0042, thick: 0.003, fade: 0, line: 0 });
      }
      const down = (a: number, tint: ColorRepresentation, wide: number, more: number) =>
        trace(model, torso, [0.02, 0.25, 0.5, 0.75, 0.94].map((t): [number, number, number] => [a, hem + (up(0.97) - hem) * t, cloth(a, t) + more]), { color: tint, wide, thick: 0.003 });
      for (const a of [0.78, 1.5, 2.22, 2.94]) for (const s of SIDES) {
        down(s * a, mix(accent, color, 0.3), 0.015, 0.0062);
        down(s * (a + 0.3), lighter(color, 0.45), 0.0026, 0.0056);
      }
      wear(model, torso, { color: darker(color, 0.1), from: up(0.9), to: (a) => up(1.13 - 0.08 * max(0, cos(a))), arc: [0.5, PI * 2 - 0.5], out: (_a, t) => 0.034 + t * 0.024, thick: 0.014, fade: 0.05, line: 0.8 });
      for (const s of SIDES) {
        // A pocket with a flap and a button.
        piece(model, spotOn(torso, s * 0.9, up(0.62), s * -4), outline.shield(0.082, 0.08), { color: lighter(color, 0.08), out: 0.034, thick: 0.009, bind: torso.bind });
        piece(model, spotOn(torso, s * 0.9, up(0.62) + 0.032, s * -4), outline.box(0.09, 0.03, 5), { color: darker(color, 0.12), out: 0.041, thick: 0.009, bind: torso.bind });
        piece(model, spotOn(torso, s * 0.9, up(0.62) + 0.026, 0), outline.box(0.013, 0.013, 2), { color: white, out: 0.05, thick: 0.005, line: 0, fine: 0.5, bind: torso.bind });
      }
      break;
    }
    case 'fleece': {
      // Thick and soft, open over a dark shirt, with a high collar and a zip along both edges.
      const neck = round(0.9);
      main(0.012, neck, accent);
      collar(neck, lighter(accent, 0.08), 0.028, 0.018);
      const edge = (t: number): number => 0.3 + (1 - t) ** 2 * 0.12 + t * 0.14;
      const top = (a: number): number => up(0.99 - 0.1 * max(0, cos(a)));
      const cloth = (a: number, t: number): number => 0.03 + (1 - t) * 0.014 + drape(0)(a, t);
      wear(model, torso, { color: darker(color, 0.5), from: hem - 0.004, to: top, arc: (t) => [edge(t) - 0.09, PI * 2 - edge(t) + 0.09], out: (a, t) => cloth(a, t) - 0.01, thick: 0.014, dark: chin, fade: 0.2, shine: 0.02, fine: 1.2 });
      wear(model, torso, { color, from: hem - 0.014, to: top, arc: (t) => [edge(t), PI * 2 - edge(t)], out: cloth, thick: 0.024, creases: folds, dark: chin, fade: 0.28, shine: 0.02, fine: 1.2 });
      wear(model, torso, { color: darker(color, 0.16), from: hem - 0.018, to: hem + 0.018, arc: [edge(0), PI * 2 - edge(0)], out: 0.047, thick: 0.012, fade: 0.05, line: 0.5 });
      wear(model, torso, { color: lighter(color, 0.04), from: up(0.9), to: (a) => up(1.18 - 0.09 * max(0, cos(a))), arc: [0.46, PI * 2 - 0.46], out: (_a, t) => 0.036 + t * 0.026, thick: 0.02, fade: 0.05, shine: 0.02, line: 0.8 });
      for (const s of SIDES) {
        const along = [0.02, 0.25, 0.5, 0.75, 0.96].map((t): [number, number, number] => [s * (edge(t) + 0.02), hem + (up(0.97) - hem) * t, cloth(edge(t), t) + 0.003]);
        trace(model, torso, along, { color: darker(color, 0.45), wide: 0.011, thick: 0.004 });
        trace(model, torso, along.map(([a, y, out]): [number, number, number] => [a - s * 0.012, y, out + 0.0035]), { color: '#b9bec6', wide: 0.0035, thick: 0.002, shine: METAL, line: 0 });
        trace(model, torso, [[s * 0.78, up(0.12)], [s * 1.02, up(0.36)]], { color: darker(color, 0.45), wide: 0.006, thick: 0.003, out: 0.05 });
      }
      piece(model, spotOn(torso, edge(0) + 0.03, hem + 0.012), outline.box(0.012, 0.026, 4), { color: '#b9bec6', out: 0.056, thick: 0.005, shine: METAL, line: 0.3, fine: 0.5, bind: torso.bind });
      // Light and dark threads, only for whoever stands close.
      for (let i = 0; i < (close() ? 84 : 0); i++) {
        const [a, t] = [0.62 + ((i * 0.7549) % 1) * (PI * 2 - 1.24), 0.08 + ((i * 0.5698) % 1) * 0.82];
        const y = hem + (up(0.97) - hem) * t;
        trace(model, torso, [[a, y, cloth(a, t) + 0.0015], [a + 0.09, y + 0.003, cloth(a + 0.09, t) + 0.0015]], { color: i % 3 ? lighter(color, 0.2) : darker(color, 0.22), wide: 0.0032, thick: 0.002, line: 0 });
      }
      break;
    }
    case 'suit': {
      const neck = round(0.94);
      main(0.012, neck, '#ffffff');
      wear(model, torso, { color, from: hem - 0.014, to: (a) => up(0.99 - 0.08 * max(0, cos(a))), arc: (t) => [0.06 + ease(0.32, 1, t) * 0.5, PI * 2 - 0.06 - ease(0.32, 1, t) * 0.5], out: (a, t) => 0.022 + (1 - t) * 0.01 + drape(0)(a, t), thick: 0.018, creases: folds.slice(0, 4), dark: chin, fade: 0.26, shine: 0.14, fine: 1.2 });
      for (const s of SIDES) {
        trace(model, torso, [[s * 0.1, up(0.38)], [s * 0.42, up(0.66)], [s * 0.66, up(0.92)], [s * 1.5, up(1.02)]], { color: darker(color, 0.24), wide: 0.03, thick: 0.008, out: 0.036, shine: 0.3, line: 0.6 });
        trace(model, torso, [[s * 0.06, up(0.95), 0.03], [s * 0.4, up(1.0), 0.026]], { color: '#ffffff', wide: 0.022, thick: 0.008, line: 0.5 });
      }
      trace(model, torso, [[0, up(0.93)], [0, up(0.66)], [0, up(0.42)]], { color: accent, wide: 0.024, thick: 0.008, out: 0.022, shine: 0.3, line: 0.5 });
      piece(model, spotOn(torso, 0, up(0.93)), outline.shield(0.05, 0.045), { color: accent, out: 0.026, thick: 0.016, shine: 0.3, bind: torso.bind });
      for (const y of [0.26, 0.12]) piece(model, spotOn(torso, 0.02, up(y)), outline.box(0.022, 0.022, 2), { color: GOLD, out: 0.036, thick: 0.008, shine: METAL, fine: 0.5, bind: torso.bind });
      piece(model, spotOn(torso, 0.85, up(0.7), 8), outline.box(0.06, 0.03, 4), { color: '#ffffff', out: 0.03, thick: 0.008, bind: torso.bind });
      break;
    }
    case 'apron': {
      const neck = round(0.9);
      main(0.013, neck);
      collar(neck, accent, 0.03, 0.019);
      wear(model, torso, { color: accent, from: hem - 0.07, to: up(0.74), arc: (t) => [-1.15 + ease(0.62, 0.72, t) * 0.45, 1.15 - ease(0.62, 0.72, t) * 0.45], out: (a, t) => 0.026 + drape(0)(a, t), thick: 0.01, fade: 0.2 });
      wear(model, torso, { color: darker(accent, 0.12), from: up(0.02), to: up(0.28), arc: [-0.6, 0.6], out: 0.046, thick: 0.012, fade: 0.1 });
      wear(model, torso, { color: darker(accent, 0.16), from: up(0.3), to: up(0.37), out: 0.034, thick: 0.01, fade: 0 });
      for (const s of SIDES) trace(model, torso, [[s * 0.62, up(0.72)], [s * 0.7, up(0.9)], [s * 1.2, up(1.02)], [s * 2.4, up(0.96)], [s * 2.7, up(0.36)]], { color: darker(accent, 0.14), wide: 0.014, thick: 0.005, out: 0.026 });
      break;
    }
  }

  if (look.extras?.includes('belt') || baggy > 0.05) return;
  // Something small on the chest: a pin.
  if (shirt.style === 'tshirt' && !shirt.print && !shirt.text && !sixPack) {
    wear(model, torso, { color: darker(color, 0.05), from: up(0.58), to: up(0.76), arc: [0.45, 1.0], out: (a, t) => drape(0.014)(a, 0.55 + t * 0.2), thick: 0.006, fade: 0.1, line: 0.4 });
    trace(model, torso, [[0.43, up(0.755)], [1.02, up(0.755)]], { color: accent, wide: 0.007, thick: 0.004, out: drape(0.019)(0.7, 0.75) });
  }
}

/** The hood on the back, the pocket for both hands, and the cords. */
function buildHood({ model, look, half, shape }: Body, { torso, up }: Forms, thick: number, accent: ColorRepresentation): void {
  const { color } = look.shirt;
  const big = max(1, min(1.6, (half / 0.165) * widthAt(shape, 1) * 0.9));
  const p = (a: number, y: number, out: number): Triple => torso.at(a, up(y), out).toArray() as Triple;
  const roll: Triple[] = [p(0.05, 0.76, 0.03), p(0.42, 0.88, 0.036), p(1.1, 1.0, 0.05), p(2.1, 1.05, 0.06), p(PI, 1.05, 0.066), p(-2.1, 1.05, 0.06), p(-1.1, 1.0, 0.05), p(-0.42, 0.88, 0.036), p(-0.05, 0.76, 0.03)];
  model.add(0, sweep(roll, [0.012, 0.027, 0.036, 0.042, 0.046, 0.042, 0.036, 0.027, 0.012].map((r) => r * big), 0.9), color, { shine: CLOTH, shade: 0.3, bind: only(Bone.Chest) });
  // The dark inside, and the bag that hangs down behind.
  const [bx, by, bz] = p(PI, 0.9, 0.03);
  model.add(0, bend(ball(0.13), (q) => q.set(q.x * 1.08, q.y * (q.y > 0 ? 0.7 : 1.25) , q.z * 0.52)), color, { at: [bx, by, bz], size: [big, min(1.15, big), 1], shine: CLOTH, shade: 0.34, bind: only(Bone.Chest) });
  trace(model, torso, [[PI, up(1.05), 0.108 * big], [PI, up(0.8), 0.1], [PI, up(0.62), 0.05]], { color: darker(color, 0.25), wide: 0.003, thick: 0.002, bind: only(Bone.Chest) });

  const slant = (t: number): [number, number] => {
    const w = 0.92 - ease(0.35, 1, t) * 0.36;
    return [-w, w];
  };
  wear(model, torso, { color: lighter(color, 0.03), from: up(0.05), to: up(0.4), arc: slant, out: thick + 0.018, thick: 0.02, fade: 0.2, shine: CLOTH, line: 0.7 });
  for (const s of SIDES) {
    trace(model, torso, [0.38, 0.6, 0.8, 1].map((t): [number, number] => [s * (slant(t)[1] - 0.06), up(0.05 + 0.35 * t)]), { color: darker(color, 0.25), wide: 0.0032, thick: 0.002, out: thick + 0.0195 });
    // Cords with metal ends.
    trace(model, torso, [[s * 0.2, up(0.85), 0.05], [s * 0.24, up(0.72), thick + 0.016], [s * 0.2, up(0.56 + s * 0.02), thick + 0.012]], { color: mix(color, accent, 0.7), wide: 0.0075, thick: 0.0065, line: 0.5 });
    trace(model, torso, [[s * 0.2, up(0.56 + s * 0.02), thick + 0.012], [s * 0.2, up(0.49 + s * 0.02), thick + 0.012]], { color: '#dfe3ea', wide: 0.0088, thick: 0.0075, shine: METAL, line: 0.5 });
  }
}

// ------------------------------------------------------------------- arms

function buildArms(body: Body, { arms }: Forms): void {
  const { look, model, arm, shape, shoulder } = body;
  const { shirt, skin, item, extras = [] } = look;
  const { color } = shirt;
  const trim = shirt.print ? darker(color, 0.16) : (shirt.accent ?? darker(color, 0.25));
  const size = shape.arms ?? 1;
  const top = shoulder[1];
  const elbow = top - arm;
  const wrist = elbow - arm * 0.98;
  const short = ['tshirt', 'polo', 'jersey', 'apron'].includes(shirt.style);
  const bare = shirt.style === 'tank top';
  const thick = { hoodie: 0.024, sweater: 0.024, jacket: 0.026, flannel: 0.024, fleece: 0.03, suit: 0.018 }[shirt.style as string] ?? 0.016;

  for (const s of SIDES) {
    const form = arms[s];
    const reach = 0.05 * size;
    // The arm itself.
    wear(model, form, { color: skin, from: wrist, to: top + reach * 1.11, out: 0, thick: 0, shine: SKIN, fade: 0.08, dark: short ? under(top - arm * 0.5, arm * 0.5, 0.8) : undefined, fine: size > 1.3 ? 1.3 : 1, creases: size > 1.3 ? [{ a: s * 0.5, y: elbow + arm * 0.78, long: 0.15 * size, turn: s * 24, deep: 0.8 }, { a: s * 0.2, y: elbow + 0.012, long: 0.1 * size, turn: 0, deep: 0.8 }] : [{ a: 0, y: elbow + 0.004, long: 0.07, deep: 0.5 }] });
    const armpit: Crease[] = [{ a: -s * 0.9, y: top - 0.012, long: 0.09, turn: s * -40, deep: 0.8 }, { a: s * 2.4, y: top - 0.02, long: 0.09, turn: s * 40, deep: 0.8 }];
    if (short) {
      // Short sleeves get wide at the end.
      const end = top - arm * 0.72;
      const swing = (_a: number, t: number): number => 0.014 + 0.021 * (1 - t) ** 1.3;
      wear(model, form, { color, from: (a) => end + s * sin(a) * 0.012, to: top + reach * 1.11, out: swing, thick: 0.032, creases: armpit, fade: 0.24, shine: CLOTH });
      wear(model, form, { color: trim, from: (a) => end + s * sin(a) * 0.012 - 0.002, to: (a) => end + s * sin(a) * 0.012 + 0.018, out: 0.0385, thick: 0.01, fade: 0, line: 0.6 });
      if (shirt.style === 'jersey') for (const y of [0.034, 0.052]) wear(model, form, { color: trim, from: end + y, to: end + y + 0.009, out: 0.036 - y * 0.12, thick: 0.004, fade: 0, line: 0 });
    } else if (!bare) {
      // Long sleeves with folds at the elbow and a cuff.
      const end = wrist + arm * 0.2;
      const loose = (_a: number, t: number): number => thick + 0.012 * exp(-(((t - 0.12) / 0.16) ** 2)) + 0.004;
      const bends: Crease[] = [{ a: 0.2, y: elbow + 0.02, long: 0.12, turn: 14 }, { a: -0.3, y: elbow - 0.022, long: 0.11, turn: -12 }, { a: s * 1.7, y: elbow + 0.006, long: 0.1, turn: 8, deep: 0.8 }, { a: 0.5, y: end + 0.036, long: 0.1, turn: 16, deep: 0.9 }, { a: -0.9, y: end + 0.05, long: 0.1, turn: -14, deep: 0.9 }];
      wear(model, form, { color, from: end, to: top + reach * 1.11, out: loose, thick: 0.02, creases: [...armpit, ...bends], fade: 0.2, shine: shirt.style === 'jacket' ? 0.1 : CLOTH, fine: 1.25, knit: shirt.style === 'sweater' ? 12 : 0 });
      if (shirt.style === 'suit') {
        wear(model, form, { color: '#ffffff', from: end - 0.018, to: end + 0.01, out: 0.014, thick: 0.012, fade: 0, line: 0.6 });
        for (const y of [0.018, 0.036]) piece(model, spotOn(form, s * 1.9, end + y), outline.box(0.013, 0.013, 2), { color: GOLD, out: 0.026, thick: 0.006, shine: METAL, line: 0, fine: 0.5, bind: form.bind });
      } else wear(model, form, { color: shirt.style === 'long sleeves' ? trim : darker(color, 0.12), from: end - 0.026, to: end + 0.012, out: thick + 0.004, thick: 0.02, knit: shirt.style === 'long sleeves' ? 0 : 14, fade: 0.05, line: 0.8 });
      if (shirt.style === 'flannel') {
        // The squares go on down the sleeves.
        const high = top + reach * 1.11;
        const off = (y: number): number => loose(0, (y - end) / (high - end)) + 0.004;
        for (const y of [0.34, 0.78, 1.22, 1.62]) {
          wear(model, form, { color: trim, from: top - arm * y, to: top - arm * (y - 0.13), out: off(top - arm * (y - 0.065)) + 0.001, thick: 0.004, fade: 0, line: 0 });
          if (y < 1.6) wear(model, form, { color: lighter(color, 0.45), from: top - arm * (y + 0.24), to: top - arm * (y + 0.218), out: off(top - arm * (y + 0.23)), thick: 0.003, fade: 0, line: 0 });
        }
        for (const a of [s * 0.35, s * 1.6, s * 2.8]) trace(model, form, [0.16, 0.6, 1, 1.4, 1.7].map((y): [number, number, number] => [a, top - arm * y, off(top - arm * y) + 0.0025]), { color: mix(trim, color, 0.3), wide: 0.012, thick: 0.003 });
      }
      if (shirt.style === 'fleece' && close()) {
        for (let i = 0; i < 34; i++) {
          const [a, y] = [((i * 0.7549) % 1) * PI * 2, top - arm * (0.15 + ((i * 0.5698) % 1) * 1.45)];
          const off = loose(0, (y - end) / (top + reach * 1.11 - end)) + 0.0015;
          trace(model, form, [[a, y, off], [a + 0.24, y + 0.003, off]], { color: i % 3 ? lighter(color, 0.2) : darker(color, 0.22), wide: 0.0032, thick: 0.002, line: 0 });
        }
      }
      if (shirt.style === 'jacket') {
        // Stripes on the sleeve and a patch.
        for (const y of [0.6, 0.72]) wear(model, form, { color: trim, from: top - arm * y, to: top - arm * (y - 0.06), out: thick + 0.0075, thick: 0.005, fade: 0, line: 0 });
        piece(model, spotOn(form, s * 1.45, top - arm * 0.22), outline.shield(0.055, 0.06), { color: trim, out: thick + 0.006, thick: 0.007, bind: form.bind });
      }
    }

    const wrap = look.extrasColor ?? '#ffffff';
    if (extras.includes('wraps')) {
      // Tape around the lower arm and the hand, with a loose end.
      const tape = '#f4efe6';
      for (let i = 0; i < 5; i++) {
        const y = wrist + 0.008 + i * arm * 0.115;
        const tilt = (i % 2 ? 1 : -1) * 0.008;
        wear(model, form, { color: i === 4 ? wrap : i % 2 ? darker(tape, 0.05) : tape, from: (a) => y + sin(a + i) * tilt, to: (a) => y + arm * 0.14 + sin(a + i) * tilt, out: 0.006 + (i % 2) * 0.004, thick: 0.008, fade: 0.1, line: i === 4 ? 0.8 : 0.3 });
      }
      trace(model, form, [[s * 2.0, wrist + arm * 0.5, 0.012], [s * 2.2, wrist + arm * 0.36, 0.03], [s * 2.0, wrist + arm * 0.22, 0.034]], { color: wrap, wide: 0.012, thick: 0.003, line: 0.5 });
    }
    if (extras.includes('gold watch') && s > 0) {
      // A heavy one: links all around, a ring and a pale face.
      const y = wrist + arm * 0.13;
      wear(model, form, { color: GOLD, from: y - 0.014, to: y + 0.014, out: 0.01, thick: 0.011, fade: 0.1, shine: METAL, knit: 14 });
      const dial = spotOn(form, 1.5, y);
      piece(model, dial, outline.box(0.066, 0.066, 2), { color: GOLD, out: 0.012, thick: 0.019, shine: METAL, bind: form.bind });
      piece(model, dial, outline.box(0.046, 0.046, 2), { color: '#fbf6e6', out: 0.027, thick: 0.006, shine: METAL, line: 0, bind: form.bind });
      piece(model, dial, outline.box(0.005, 0.02, 2), { color: '#2a2320', out: 0.033, thick: 0.002, line: 0, fine: 0.5, bind: form.bind });
    } else if (extras.includes('watch') && s > 0) {
      const y = wrist + arm * 0.14;
      wear(model, form, { color: '#1b1b24', from: y - 0.013, to: y + 0.013, out: 0.009, thick: 0.009, fade: 0, shine: LEATHER });
      const dial = spotOn(form, 1.5, y);
      piece(model, dial, outline.box(0.056, 0.056, 2), { color: '#3a3d4b', out: 0.01, thick: 0.017, shine: METAL, bind: form.bind });
      piece(model, dial, outline.box(0.042, 0.042, 2), { color: '#a5ecff', out: 0.022, thick: 0.007, shine: METAL, line: 0, bind: form.bind });
    } else if (short || bare) {
      // A sweatband, or a bracelet from a festival.
      if (s < 0) wear(model, form, { color: trim, from: wrist + 0.006, to: wrist + 0.034, out: 0.009, thick: 0.009, fade: 0.05, line: 0.8, knit: 10 });
      else trace(model, form, Array.from({ length: 13 }, (_, i): [number, number] => [(i / 12) * PI * 2, wrist + 0.02 + sin(i) * 0.001]), { color: look.shoes ?? trim, wide: 0.0055, thick: 0.004, out: 0.004, line: 0.5 });
    }
  }

  if (item?.style === 'gloves') {
    const glove = item.color ?? '#d93636';
    for (const [bone, side] of [[Bone.HandR, -1], [Bone.HandL, 1]] as const) {
      model.add(bone, bend(ball(0.128), (p) => p.set(p.x * 0.94, p.y * (p.z > 0 ? 1.04 : 0.84), p.z * 1.14)), glove, { at: [0, 0.006, 0.03], shine: 0.6, shade: 0.3 });
      model.add(bone, sweep([[side * -0.07, 0.02, -0.03], [side * -0.108, 0.042, 0.03], [side * -0.09, 0.044, 0.1]], [0.036, 0.045, 0.034]), lighter(glove, 0.05), { shine: 0.6 });
      model.add(bone, bend(tube(0.07, 0.082, 0.07), (p) => p), item.accent ?? '#ffffff', { at: [0, 0, -0.095], turn: [90, 0, 0], shine: 0.2 });
      model.add(bone, ring(0.08, 0.009), darker(glove, 0.3), { at: [0, 0, -0.068], shine: 0.4 });
    }
    return;
  }
  const taped = extras.includes('wraps') ? '#f4efe6' : null;
  buildHand(body, Bone.HandR, -1, skin, taped);
  buildHand(body, Bone.HandL, 1, skin, taped);
  if (extras.includes('rock hand')) {
    // The first and the last finger, straight ahead and a little apart.
    for (const [y, wide, long, apart] of [[0.052, 0.0215, 0.152, 0.02], [-0.054, 0.0185, 0.122, -0.032]]) {
      model.add(Bone.HandL, sweep([[0.05, y, 0.03], [0.052, y, 0.075], [0.046, y + apart * 0.5, 0.085 + long * 0.5], [0.036, y + apart, 0.075 + long]], [wide, wide * 1.06, wide, wide * 0.86]), lighter(skin, 0.05), { shine: SKIN, shade: 0.12, line: 0.7 });
    }
  }
}

/**
 * A closed hand around a handle that points up, with the arm coming from behind: a palm, four
 * bent fingers and a thumb over them. `tape` goes around the knuckles.
 */
function buildHand({ model }: Body, bone: number, side: 1 | -1, skin: ColorRepresentation, tape: ColorRepresentation | null): void {
  const s = side;
  const light = lighter(skin, 0.05);
  model.add(bone, sweep([[0, 0, -0.08], [s * 0.003, 0.0, -0.045], [s * 0.01, 0.002, -0.005], [s * 0.012, 0.0, 0.04]], [0.034, 0.047, 0.062, 0.052], 0.88), skin, { shine: SKIN, shade: 0.16 });
  // One round block. The fingers are carved into it, from the outside around the front.
  const [columns, rows] = [steps(30, 12), steps(26, 10)];
  const [wide, high, deep] = [0.061, 0.077, 0.061];
  const grooves = [0.036, -0.001, -0.038];
  const tints: number[] = [];
  const shape = sheet(columns, rows, (u, v) => {
    const a = u * PI * 2;
    const h = v * 2 - 1;
    const flat = max(0, 1 - abs(h) ** 2.7) ** (1 / 2.7);
    const [x, z] = [s * sin(a), cos(a)];
    const far = (abs(x) ** 2.9 + abs(z) ** 2.9) ** (-1 / 2.9) * flat;
    // Where the fingers are: not on the wrist, and the little finger is shorter.
    const front = ease(-0.45, 0.1, z) * ease(-1.1, -0.7, x * s);
    const y = h * high;
    const cut = grooves.reduce((sum, at) => sum + exp(-(((y - at) / 0.0075) ** 2)), 0) * front;
    tints.push(cut);
    const reach = far * (1 - 0.09 * cut) * (1 - 0.1 * ease(0, -1, h) * front);
    // The knuckles stick out at the corner.
    const knuckle = 1 + 0.07 * exp(-(((a > PI ? a - PI * 2 : a) * s - 0.95) ** 2) / 0.12) * front;
    return new Vector3(x * wide * reach * knuckle, y, 0.03 + z * deep * reach * knuckle);
  }, true);
  const [base, crease] = [new Color(light), darker(mix(skin, '#8c2f1c', 0.45), 0.22)];
  paint(shape, (p, i) => tone(base.clone().lerp(crease, min(0.85, tints[i])), 0.03 - 0.12 * ease(0.02, -0.07, p.y)));
  let turned = 0;
  const [spots, ways] = [shape.getAttribute('position'), shape.getAttribute('normal')];
  for (let i = 0; i < spots.count; i++) turned += spots.getX(i) * ways.getX(i);
  if (turned < 0) turnOver(shape);
  model.add(bone, shape, null, { shine: SKIN });
  if (tape) {
    for (const y of [0.054, 0.0175, -0.0195, -0.056]) {
      model.add(bone, sweep([[s * 0.058, y, -0.004], [s * 0.06, y, 0.05], [s * 0.036, y, 0.086]], [0.019, 0.02, 0.019], 0.6), tape, { shine: CLOTH, shade: 0.2, line: 0.3 });
    }
  }
  model.add(bone, sweep([[s * -0.018, 0.05, -0.036], [s * -0.05, 0.066, 0.0], [s * -0.062, 0.05, 0.046], [s * -0.04, 0.03, 0.088]], [0.024, 0.03, 0.027, 0.021]), lighter(light, 0.03), { shine: SKIN, shade: 0.3, line: 0.5 });
}

// ------------------------------------------------------------ pants and shoes

function buildPants(body: Body, { torso, legs: forms, up }: Forms): void {
  const { look, model, legs, hip, hips, half, shape } = body;
  const { pants, skin, extras = [] } = look;
  const { color } = pants;
  const part = legs / 2;
  const knee = hip[1] - part;
  const wide = shape.thighs ?? 1;
  const boots = extras.includes('boots');
  const long = pants.style === 'long' || pants.style === 'cargo';
  /** Blue pants are jeans, with a belt and rolled up. Other long ones are soft, with a tight end. */
  const { h: hue, s: rich } = new Color(color).getHSL({ h: 0, s: 0, l: 0 });
  const jeans = long && (pants.style === 'cargo' || (rich > 0.26 && hue > 0.54 && hue < 0.68));
  const hem = hemOf(body);
  const shadow = under(hem, 0.09, 0.8);
  const seam = darker(color, 0.34);
  const pale = lighter(color, 0.24);
  /** Under the shirt the pants get thinner, so that they stay below it when somebody moves. */
  const top = hip[1] + 0.074;
  const tuck = (from: number, t: number): number => 0.022 * ease(hem - 0.035, hem + 0.015, from + (top - from) * t);

  // The top part around the hips.
  wear(model, torso, { color, from: up(-0.34), to: min(hips + 0.02, hem + 0.05), out: 0.013, thick: 0.03, fade: 0.1, dark: shadow, shine: CLOTH });
  model.add(Bone.Hips, lump(half * 1.15, 0.09, half * 1.0, 2.4), color, { at: [0, hip[1] - hips - 0.012, 0], shine: CLOTH, shade: 0.4, line: 0 });

  // A belt with loops and a buckle.
  if (!extras.includes('belt') && !look.shirt.baggy && pants.style !== 'skirt') {
    const y = hips - 0.047;
    const leather = jeans ? darker(mix(color, '#4a2f1c', 0.6), 0.3) : darker(color, 0.2);
    wear(model, torso, { color: leather, from: y - 0.015, to: y + 0.012, out: 0.02, thick: 0.012, fade: 0.05, shine: LEATHER, line: 0.7 });
    if (jeans) {
      for (const a of [0.62, -0.62, 1.7, -1.7, 2.7, -2.7]) trace(model, torso, [[a, y + 0.013], [a, y - 0.023]], { color, wide: 0.0085, thick: 0.005, out: 0.026, line: 0.4 });
      piece(model, spotOn(torso, 0, y), outline.box(0.062, 0.05, 5), { color: '#cfd6e2', out: 0.027, thick: 0.01, shine: METAL, line: 0.8, bind: torso.bind });
      piece(model, spotOn(torso, 0, y), outline.box(0.036, 0.026, 5), { color: leather, out: 0.034, thick: 0.007, shine: LEATHER, line: 0, bind: torso.bind });
      trace(model, torso, [[0, y, 0.043], [0.17, y, 0.04]], { color: '#e8edf5', wide: 0.004, thick: 0.004, shine: METAL });
      trace(model, torso, [[0.24, y], [0.6, y - 0.002]], { color: lighter(leather, 0.1), wide: 0.0115, thick: 0.004, out: 0.027, shine: LEATHER });
    } else {
      // A cord to tie them.
      for (const s of SIDES) trace(model, torso, [[s * 0.02, y, 0.03], [s * 0.14, y - 0.022, 0.034], [s * 0.1, y - 0.055, 0.026]], { color: '#f3f0ea', wide: 0.006, thick: 0.005, line: 0.4 });
    }
  }
  if (pants.style === 'skirt') {
    wear(model, torso, { color, from: up(-0.36) - legs * 0.2, to: hips + 0.01, out: (a, t) => 0.016 + (1 - t) * (0.07 + half * 0.4) + cos(a * 9) * 0.012 * (1 - t), thick: 0.02, fade: 0.24, fine: 1.8 });
  } else if (close()) {
    // The fly and the pockets.
    trace(model, torso, [[0, hips - 0.07], [0.03, hips - 0.12]], { color: seam, wide: 0.003, thick: 0.002, out: 0.0145 });
  }

  for (const s of SIDES) {
    const form = forms[s];
    const ankle = boots ? 0.15 : 0.1;
    const outer = (s * PI) / 2;
    if (!long) wear(model, form, { color: skin, from: 0.075, to: hip[1], out: 0, thick: 0, shine: SKIN, fade: 0.05, dark: under(hip[1] - part * 0.7, part * 0.5, 0.9), creases: [{ a: 0, y: knee + 0.016, long: 0.06, deep: 0.5 }] });

    if (long) {
      // Folds behind and in front of the knee, and where the cloth is too long.
      const creases: Crease[] = [
        { a: 0.3 * s, y: knee + 0.028, long: 0.1, turn: 12 * s },
        { a: -0.35 * s, y: knee - 0.018, long: 0.1, turn: -14 * s },
        { a: s * 2.3, y: knee + 0.008, long: 0.1, turn: 10, deep: 0.9 },
        { a: -0.2, y: hip[1] - 0.02, long: 0.1, turn: s * 34, deep: 0.9 },
        { a: 0.5 * s, y: ankle + 0.045, long: 0.1, turn: -12, deep: 1.1 },
        { a: -0.8 * s, y: ankle + 0.03, long: 0.09, turn: 16, deep: 1.1 },
      ];
      const loose = (_a: number, t: number): number => 0.013 + (boots ? 0.002 : 0.014 * (1 - t) + 0.01 * exp(-(((t - 0.13) / 0.1) ** 2))) - tuck(ankle, t);
      wear(model, form, { color, from: ankle, to: top, out: loose, thick: 0.026, creases, fade: 0.16, dark: shadow, shine: CLOTH, fine: 1.3 });
      if (!boots && jeans) {
        // Rolled up once, so the paler inside shows.
        wear(model, form, { color: pale, from: ankle - 0.006, to: ankle + 0.03, out: 0.036, thick: 0.014, fade: 0.05, line: 0.8 });
        stitch(model, form, [-PI, ankle + 0.022], [PI, ankle + 0.022], 16, seam, 0.0365);
      } else if (!boots) wear(model, form, { color: darker(color, 0.14), from: ankle - 0.012, to: ankle + 0.026, out: 0.02, thick: 0.012, knit: 16, fade: 0.05, line: 0.8 });
      trace(model, form, [[outer, hip[1] + 0.02], [outer, knee], [outer, ankle + 0.03]].map(([a, y], i): [number, number, number] => [a, y, [0.0145, 0.0215, 0.029][i] - (boots ? [0, 0.006, 0.012][i] : 0)]), { color: pants.stripes ?? seam, wide: pants.stripes ? 0.016 : 0.0032, thick: 0.002, bind: form.bind });
      trace(model, torso, [[s * 0.42, hips - 0.062], [s * 0.62, hips - 0.105], [s * 1.25, hips - 0.12]], { color: seam, wide: 0.0036, thick: 0.002, out: 0.0145 });
      if (close()) trace(model, torso, [[s * 0.38, hips - 0.066], [s * 0.6, hips - 0.114], [s * 1.25, hips - 0.129]], { color: pale, wide: 0.0018, thick: 0.0012, out: 0.0145 });
      if (pants.style === 'cargo') {
        const y = knee + part * 0.34;
        piece(model, spotOn(form, outer, y), outline.box(0.1 * wide, 0.1, 5), { color: lighter(color, 0.04), out: 0.016, thick: 0.02, bind: form.bind });
        piece(model, spotOn(form, outer, y + 0.036), outline.box(0.112 * wide, 0.036, 5), { color: darker(color, 0.12), out: 0.032, thick: 0.012, bind: form.bind });
        piece(model, spotOn(form, outer, y + 0.03), outline.box(0.014, 0.014, 2), { color: '#d5d8df', out: 0.043, thick: 0.006, shine: METAL, line: 0, fine: 0.5, bind: form.bind });
      }
    } else if (pants.style === 'shorts' || pants.style === 'cargo shorts') {
      const end = knee + part * 0.02;
      const swing = (_a: number, t: number): number => 0.014 + 0.026 * (1 - t) ** 1.2 - tuck(end, t);
      wear(model, form, { color, from: (a) => end + s * sin(a) * 0.008, to: top, out: swing, thick: 0.038, fade: 0.2, dark: shadow, creases: [{ a: 0.4 * s, y: end + 0.05, long: 0.1, turn: 76, deep: 0.9 }, { a: -0.5 * s, y: hip[1] - 0.02, long: 0.1, turn: s * 30, deep: 0.9 }, { a: 2.6 * s, y: end + 0.05, long: 0.1, turn: 96, deep: 0.9 }], shine: CLOTH, fine: 1.2 });
      const edge = (t: number) => (a: number): number => end + s * sin(a) * 0.008 + t;
      wear(model, form, { color: pants.stripes ? darker(color, 0.1) : darker(color, 0.14), from: edge(-0.002), to: edge(0.02), out: 0.043, thick: 0.01, fade: 0, line: 0.6 });
      if (pants.stripes) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * PI * 2 + 0.2;
          trace(model, form, [[a, end + 0.02, 0.0405], [a, (end + hip[1]) / 2, 0.028], [a, hip[1] + 0.02, 0.0155]], { color: pants.stripes, wide: 0.0028, thick: 0.0018 });
        }
      } else {
        // A slanted pocket, and a split at the side.
        trace(model, torso, [[s * 0.5, hips - 0.064], [s * 1.2, hips - 0.118]], { color: seam, wide: 0.0042, thick: 0.002, out: 0.0145 });
        if (pants.style === 'shorts') trace(model, form, [[outer, end + 0.05, 0.034], [outer, end + 0.004, 0.044]], { color: pale, wide: 0.006, thick: 0.002 });
        else {
          // Big pockets on the sides.
          const y = end + part * 0.3;
          piece(model, spotOn(form, outer, y), outline.box(0.105 * wide, 0.1, 5), { color: lighter(color, 0.03), out: 0.03, thick: 0.02, bind: form.bind });
          piece(model, spotOn(form, outer, y + 0.036), outline.box(0.116 * wide, 0.036, 5), { color: darker(color, 0.07), out: 0.045, thick: 0.012, bind: form.bind });
          piece(model, spotOn(form, outer, y + 0.03), outline.box(0.014, 0.014, 2), { color: '#aeb4c0', out: 0.056, thick: 0.006, shine: METAL, line: 0, fine: 0.5, bind: form.bind });
        }
      }
    }

    if (!long && !extras.includes('barefoot')) {
      // Socks with stripes.
      const top = boots ? 0.235 : 0.17;
      if (top < knee - 0.03) {
        wear(model, form, { color: '#f5f2ec', from: 0.07, to: top, out: 0.007, thick: 0.007, fade: 0.1, shine: CLOTH, creases: [{ a: 0.2, y: 0.12, long: 0.08, turn: 8, deep: 0.7 }] });
        wear(model, form, { color: '#ffffff', from: top - 0.022, to: top + 0.004, out: 0.0115, thick: 0.009, knit: 12, fade: 0, line: 0.7 });
        const tint = look.shirt.accent && !look.shirt.print ? look.shirt.accent : look.shirt.color;
        wear(model, form, { color: tint, from: top - 0.042, to: top - 0.032, out: 0.0095, thick: 0.003, fade: 0, line: 0 });
      }
    }
  }
}

/** What a foot looks like from the side: how high it is from the heel (0) to the toes (1). */
interface Last {
  from?: number;
  to?: number;
  /** How far it is off the foot. */
  grow?: number;
  base: number;
  high: (t: number) => number;
  power?: number;
}

function buildShoes(body: Body, { legs }: Forms): void {
  const { look, model, hip, shape } = body;
  const extras = look.extras ?? [];
  const size = 0.96 * (shape.feet ?? 1);
  const color = look.shoes ?? '#33333f';
  const [heel, toe] = [-0.074, 0.158];

  for (const s of SIDES) {
    const bind: Bind = only(s > 0 ? Bone.ShinL : Bone.ShinR);
    /** A spot on the foot: `t` from heel to toe, `a` around it (0 is outside, a quarter turn is the top). */
    const spot = ({ grow = 0, base, high, power = 2.7 }: Last, t: number, a: number, out = 0): Vector3 => {
      const end = max(0, 1 - abs(2 * t - 1) ** (t < 0.5 ? 2.6 : 2.9)) ** (1 / 2.5);
      const wide = 0.066 * (0.84 + 0.26 * ease(0.2, 0.74, t) - 0.05 * ease(0.8, 1, t)) * end;
      const [u, v] = [cos(a), sin(a)];
      const far = (abs(u) ** power + abs(v) ** power) ** (-1 / power);
      const tall = high(t) * (0.35 + 0.65 * end);
      const spring = ease(0.62, 1, t) ** 1.6 * 0.016;
      const y = v > 0 ? v * far * (tall + grow + out) : v * far * min(0.004, base);
      return new Vector3(
        hip[0] * s + size * (s * 0.003 + s * u * far * (wide + (end > 0.02 ? grow + out : 0)) - s * 0.012 * ease(0.4, 1, t)),
        size * (base + spring + y),
        size * (heel + (toe - heel) * t + (t - 0.5) * 2 * (grow + out)),
      );
    };
    const put = (last: Last, tint: ColorRepresentation, shine = LEATHER, line = 1, shade = 0.22): void => {
      const { from = 0, to = 1 } = last;
      const [columns, rows] = [steps(20, 10), steps(16 * (to - from) + 3, 4)];
      const shape = sheet(rows, columns, (u, v) => {
        // More slices at both ends, where it is round.
        const k = u * u * (3 - 2 * u) * 0.6 + u * 0.4;
        return spot(last, from + (to - from) * k, v * PI * 2);
      });
      const base = new Color(tint);
      const tall = size * (last.base + last.high(0.3));
      paint(shape, (p) => tone(base, 0.05 - shade * (1 - ease(0, tall, p.y)) + 0.08 * ease(0.8 * tall, tall, p.y)));
      const normal = shape.getAttribute('normal');
      const position = shape.getAttribute('position');
      let sum = 0;
      for (let i = 0; i < normal.count; i++) sum += (position.getX(i) - hip[0] * s) * normal.getX(i) + (position.getY(i) - 0.05) * normal.getY(i);
      if (sum < 0) turnOver(shape);
      model.add(0, shape, null, { bind, shine, line });
    };
    /** A band that lies over the shoe. */
    const over = (last: Last, points: [t: number, a: number][], wide: number, tint: ColorRepresentation, flat = 0.5, out = 0.002, line = 0.4) =>
      model.add(0, sweep(points.map(([t, a]) => spot(last, t, a, out).toArray() as Triple), points.map(() => wide), flat), tint, { bind, shine: 0.12, shade: 0.1, line });

    if (extras.includes('barefoot')) {
      const foot: Last = { base: 0.004, high: (t) => 0.092 - 0.052 * ease(0.22, 0.72, t) - 0.008 * ease(0.8, 1, t), grow: 0.004, power: 2.2, to: 0.97 };
      put(foot, look.skin, SKIN);
      for (let i = 0; i < 5; i++) {
        const r = [0.023, 0.0175, 0.0165, 0.0155, 0.014][i];
        const x = hip[0] * s - s * size * (0.046 - [0, 0.036, 0.062, 0.086, 0.106][i]);
        model.add(0, ball(r * size), lighter(look.skin, 0.04), { at: [x, size * (r + 0.006), size * (0.158 - [0, 0.002, 0.01, 0.022, 0.036][i])], size: [1, 0.95, 1.3], bind, shine: SKIN, line: 0.5 });
      }
      continue;
    }

    const boots = extras.includes('boots');
    const sole = boots ? '#2a2733' : lighter(color, 0.88);
    const thick = boots ? 0.036 : 0.03;
    const upper: Last = { base: thick * 0.8, high: (t) => 0.096 - 0.042 * ease(0.3, 0.72, t) - 0.006 * ease(0.75, 1, t) };
    put({ base: 0, high: () => thick, grow: 0.011, power: 5 }, sole, 0.1);
    put({ base: thick * 0.42, high: () => thick * 0.22, grow: 0.0145, power: 5 }, boots ? darker(sole, 0.3) : color, 0.1, 0);
    if (boots) for (const t of [0.12, 0.28, 0.62, 0.78, 0.92]) for (const a of [0.02, PI - 0.02]) {
      const p = spot({ base: 0, high: () => thick, grow: 0.012, power: 5 }, t, a);
      model.add(0, block(0.012, 0.018, 0.018, 0.004), darker(sole, 0.35), { at: [p.x, 0.011, p.z], bind, line: 0 });
    }
    put(upper, color);
    // A cap over the toes, a patch on the heel, and seams along them.
    put({ ...upper, from: 0.74, grow: 0.0045 }, boots ? lighter(color, 0.16) : sole, 0.4, 0.4);
    put({ ...upper, to: 0.2, grow: 0.004 }, darker(color, 0.2), LEATHER, 0.3);
    over(upper, [[0.735, 0.1], [0.715, 0.8], [0.7, PI / 2], [0.715, PI - 0.8], [0.735, PI - 0.1]], 0.0055, darker(color, 0.3), 0.6, 0.004);
    // The tongue and the laces.
    const [tx, ty, tz] = spot(upper, 0.37, PI / 2, 0).toArray();
    model.add(0, lump(0.062 * size, 0.068 * size, 0.026 * size, 2.8), boots ? color : lighter(color, 0.1), { at: [tx, ty + 0.016 * size, tz - 0.004], turn: [-26, 0, 0], bind, shine: CLOTH });
    const lace = boots ? '#f4efe4' : '#ffffff';
    for (const [i, t] of [0.43, 0.51, 0.59, 0.66].entries()) over(upper, [[t + (i % 2 ? 0.012 : -0.012), 0.92], [t, PI / 2], [t + (i % 2 ? -0.012 : 0.012), PI - 0.92]], 0.0074, lace, 0.6, 0.004);
    if (close() && !boots) for (const side of SIDES) over(upper, [[0.42, PI / 2], [0.47, PI / 2 + side * 0.3], [0.44, PI / 2 + side * 0.62], [0.4, PI / 2 + side * 0.3], [0.42, PI / 2]], 0.0052, lace, 0.8, 0.011);
    // Two slanted stripes on both sides.
    for (const flank of [0, 1]) for (const t of [0.34, 0.46]) {
      const a = (x: number): number => (flank ? PI - x : x);
      over(upper, [[t + 0.07, a(0.12)], [t + 0.03, a(0.45)], [t - 0.02, a(0.95)]], 0.0085, boots ? darker(color, 0.25) : mix(color, look.shirt.color, 0.75), 0.35, 0.001, 0);
    }
    const leg = legs[s];
    if (boots) {
      // The shaft, folded over at the top, with a strap and a buckle.
      const top = 0.215;
      wear(model, leg, { color, from: 0.09 * size, to: top, out: (_a, t) => 0.021 + 0.008 * t, thick: 0.02, fade: 0.15, shine: LEATHER, bind: leg.bind, creases: [{ a: 0.6, y: 0.135, long: 0.09, turn: 8 }, { a: -0.6, y: 0.15, long: 0.09, turn: -8 }] });
      wear(model, leg, { color: lighter(color, 0.24), from: top - 0.034, to: top + 0.004, out: 0.036, thick: 0.02, fade: 0.05, shine: 0.1 });
      wear(model, leg, { color: '#2a2733', from: 0.142, to: 0.164, out: 0.034, thick: 0.012, fade: 0, shine: LEATHER, line: 0.7 });
      piece(model, spotOn(leg, s * 0.75, 0.153), outline.box(0.034, 0.032, 5), { color: GOLD, out: 0.036, thick: 0.009, shine: METAL, bind: leg.bind });
    } else {
      // The padded edge around the ankle.
      wear(model, leg, { color: darker(color, 0.12), from: 0.088 * size, to: 0.128 * size, out: (_a, t) => 0.02 + 0.004 * sin(t * PI), thick: 0.022, fade: 0, shine: 0.1, bind });
      trace(model, leg, [[PI, 0.09 * size, 0.026], [PI, 0.112 * size, 0.034], [PI, 0.142 * size, 0.026]], { color: sole, wide: 0.012, thick: 0.004, bind, line: 0.4 });
    }
  }
}

// ----------------------------------------------------------------- extras

function buildExtras(body: Body, { torso, up }: Forms): void {
  const { look, model, half, chest, hips } = body;
  const extras = look.extras ?? [];
  const color = look.extrasColor ?? '#e2553d';
  const C = only(Bone.Chest);
  /** A spot on the upper body. */
  const p = (a: number, t: number, out = 0): Triple => torso.at(a, up(t), out).toArray() as Triple;
  const loose = look.shirt.style === 'hoodie' || look.shirt.style === 'sweater' || look.shirt.style === 'jacket' || look.shirt.style === 'flannel' || look.shirt.style === 'fleece' ? 0.03 : 0.018;

  if (extras.includes('backpack')) {
    const [, by, bz] = p(PI, 0.52, 0);
    const z = bz - loose - 0.066;
    const trim = darker(color, 0.3);
    model.add(0, bend(lump(half * 1.75, chest * 1.05, 0.17, 2.9), (q) => q.setX(q.x * (1 - max(0, q.y / chest) * 0.3))), color, { at: [0, by, z], bind: C, shine: 0.1, shade: 0.3 });
    model.add(0, lump(half * 1.3, chest * 0.44, 0.09, 2.9), lighter(color, 0.06), { at: [0, by - chest * 0.2, z - 0.078], bind: C, shine: 0.1, shade: 0.3 });
    model.add(0, sweep([[-half * 0.56, by - chest * 0.06, z - 0.115], [0, by - chest * 0.03, z - 0.126], [half * 0.56, by - chest * 0.06, z - 0.115]], [0.006, 0.006, 0.006]), '#fff0c0', { bind: C, shine: METAL, line: 0 });
    model.add(0, sweep([[-half * 0.72, by - chest * 0.1, z - 0.06], [-half * 0.62, by + chest * 0.36, z - 0.074], [0, by + chest * 0.47, z - 0.08], [half * 0.62, by + chest * 0.36, z - 0.074], [half * 0.72, by - chest * 0.1, z - 0.06]], [0.006, 0.006, 0.006, 0.006, 0.006]), trim, { bind: C, shine: 0, line: 0 });
    model.add(0, sweep([[-0.04, by + chest * 0.47, z], [-0.032, by + chest * 0.6, z], [0.032, by + chest * 0.6, z], [0.04, by + chest * 0.47, z]], [0.011, 0.013, 0.013, 0.011]), trim, { bind: C });
    // A small charm that hangs from the zip.
    model.add(0, ball(0.024), GOLD, { at: [half * 0.6, by - chest * 0.16, z - 0.132], bind: C, shine: METAL });
    for (const s of SIDES) {
      trace(model, torso, [[s * 2.5, up(0.9)], [s * 1.35, up(1.0)], [s * 0.78, up(0.86)], [s * 0.82, up(0.6)], [s * 1.2, up(0.32)], [s * 1.7, up(0.2)]], { color: darker(color, 0.16), wide: 0.023, thick: 0.009, out: loose + 0.004, line: 0.8, bind: C });
      trace(model, torso, [[s * 0.8, up(0.56)], [s * 0.9, up(0.48)]], { color: '#2b2b36', wide: 0.027, thick: 0.012, out: loose + 0.006, shine: LEATHER, line: 0.5, bind: C });
    }
  }

  if (extras.includes('cape')) buildCape(body, color, p);

  if (extras.includes('scarf')) {
    model.add(0, sweep([p(PI, 1.02, 0.03), p(-2, 1.0, 0.04), p(-1, 0.96, 0.045), p(0, 0.92, 0.05), p(1, 0.96, 0.045), p(2, 1.0, 0.04), p(PI, 1.02, 0.03)], [0.045, 0.047, 0.05, 0.052, 0.05, 0.047, 0.045]), color, { bind: C, shade: 0.3 });
    model.add(0, sweep([p(PI, 1.14, 0.03), p(-2, 1.12, 0.04), p(-1, 1.08, 0.04), p(0.2, 1.06, 0.04), p(1, 1.08, 0.04), p(2, 1.12, 0.04), p(PI, 1.14, 0.03)], [0.04, 0.042, 0.044, 0.046, 0.044, 0.042, 0.04]), lighter(color, 0.08), { bind: C, shade: 0.3 });
    model.add(0, sweep([p(0.5, 0.96, 0.05), p(0.56, 0.74, 0.04), p(0.5, 0.42, 0.04)], [0.03, 0.042, 0.046], 0.4), darker(color, 0.05), { bind: C });
    model.add(Bone.Cape, sweep([[-0.05, 0.02, -half * 0.9], [-0.06, -chest * 0.35, -half * 1.2], [-0.05, -chest * 0.75, -half * 1.15], [-0.07, -chest * 1.05, -half * 1.3]], [0.03, 0.042, 0.048, 0.044], 0.36), darker(color, 0.05), { shine: CLOTH });
  }

  if (extras.includes('beads')) {
    const beads = look.extrasColor ?? '#1d1a24';
    const at: [number, number][] = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * PI * 2;
      at.push([a - PI, 1.0 - 0.42 * max(0, cos(a - PI)) ** 1.6]);
    }
    for (const [a, t] of at) model.add(0, ball(0.0145), beads, { at: p(a, t, loose + 0.008), bind: C, shine: 0.8, line: 0.6 });
    model.add(0, lump(0.05, 0.06, 0.022, 2.4), GOLD, { at: p(0, 0.5, loose + 0.012), bind: C, shine: METAL });
  }

  if (extras.includes('bead collar')) {
    // Rows of beads that get further apart in front. Little gold ones hold them together.
    const rows = 5;
    const curve = (a: number, r: number): number => up(1.03 - 0.035 * r - (0.13 + 0.075 * r) * max(0, cos(a)) ** 1.25);
    const line = (from: number, to: number, r: number): [number, number][] => Array.from({ length: steps(6, 3) + 1 }, (_, i, all = steps(6, 3)): [number, number] => {
      const a = from + ((to - from) * i) / all;
      return [a, curve(a, r)];
    });
    const colors = ['#ff2f6d', '#22399b', '#f7f4ee', '#ff8a5b', '#2fb39a', '#c86bd0', '#ffd15c'];
    for (let r = 0; r <= rows; r++) for (const [from, to] of [[-2.9, -1.4], [-1.4, 0], [0, 1.4], [1.4, 2.9]]) trace(model, torso, line(from, to, r - 0.5), { color: '#b98d4a', wide: 0.0045, thick: 0.007, out: loose + 0.006, shine: METAL, line: r === 0 || r === rows ? 0.7 : 0, bind: C });
    const parts = 9;
    for (let r = 0; r < rows; r++) {
      for (let n = 0; n < parts; n++) {
        const [from, to] = [-1.5 + (n / parts) * 3, -1.5 + ((n + 1) / parts) * 3];
        trace(model, torso, line(from + 0.012, to - 0.012, r), { color: colors[(n * 3 + r * 2 + (n % 2) * r) % colors.length], wide: 0.0082 + r * 0.0006, thick: 0.009, out: loose + 0.007, shine: 0.35, line: 0, bind: C });
      }
    }
  }

  if (extras.includes('flowers')) {
    // Flowers with five petals next to each other, light and dark, hanging down to the belly.
    const pink = look.extrasColor ?? '#ff5f9e';
    const half: Triple[] = [[0, 0.26, 0.02], [0.22, 0.32, 0.02], [0.42, 0.48, 0.022], [0.62, 0.68, 0.026], [0.86, 0.88, 0.036], [1.3, 1.02, 0.046], [2.1, 1.08, 0.05], [PI, 1.08, 0.05]];
    const count = 26;
    for (let i = 0; i < count; i++) {
      const far = abs((i / count) * 2 - 1) * (half.length - 1);
      const n = min(half.length - 2, Math.floor(far));
      const [around, up, off] = half[n].map((v, k) => v + (half[n + 1][k] - v) * (far - n));
      const a = i * 2 < count ? -around : around;
      const [x, y, z] = p(a, up, loose + off + (i % 2) * 0.006);
      const tint = [pink, lighter(pink, 0.55), lighter(pink, 0.25)][i % 3];
      // From far away a flower is one soft dot.
      if (!close()) model.add(0, ball(0.042, 8), tint, { at: [x, y, z], size: [1, 1, 0.62], turn: [0, (a * 34), 0], bind: C, shine: CLOTH, line: 0.6 });
      for (let k = 0; k < (close() ? 5 : 0); k++) {
        const turn = (k / 5) * PI * 2 + i;
        const [dx, dy] = [cos(turn) * 0.026, sin(turn) * 0.026];
        model.add(0, ball(0.022, 10), k % 2 ? tint : lighter(tint, 0.16), { at: [x + dx * cos(a * 0.6), y + dy, z - dx * sin(a * 0.6)], size: [1, 1, 0.75], bind: C, shine: CLOTH, line: 0.6 });
      }
      model.add(0, ball(0.01, 8), '#fff2b0', { at: [x + sin(a * 0.6) * 0.016, y, z + cos(a * 0.6) * 0.016], bind: C, line: 0 });
    }
  }

  if (extras.includes('strap')) {
    // A bag on a wide strap across the chest.
    const strap = look.extrasColor ?? '#1f1f27';
    trace(model, torso, [[-1.3, up(1.0)], [-0.7, up(0.86)], [0, up(0.52)], [0.8, up(0.2)], [1.6, up(0.06)]], { color: strap, wide: 0.02, thick: 0.007, out: loose + 0.004, line: 0.8, bind: C });
    trace(model, torso, [[-1.3, up(1.0)], [-2.2, up(0.84)], [-PI, up(0.5)], [-PI - 0.8, up(0.2)], [-PI - 1.5, up(0.06)]], { color: strap, wide: 0.02, thick: 0.007, out: loose + 0.004, line: 0.8, bind: C });
    piece(model, spotOn(torso, -0.36, up(0.7), 40), outline.box(0.05, 0.034, 5), { color: '#cfd6e2', out: loose + 0.01, thick: 0.01, shine: METAL, bind: C });
    const [x, y, z] = p(PI / 2, 0.0, 0.05);
    model.add(0, lump(0.075, 0.15, 0.19, 3), strap, { at: [x, y, z - 0.01], turn: [0, 0, 6], bind: C, shine: 0.14, shade: 0.3 });
    model.add(0, lump(0.03, 0.085, 0.16, 3), lighter(strap, 0.14), { at: [x + 0.034, y + 0.026, z - 0.01], turn: [0, 0, 6], bind: C, shine: 0.14 });
    model.add(0, lump(0.016, 0.026, 0.034, 3), GOLD, { at: [x + 0.052, y - 0.008, z - 0.01], turn: [0, 0, 6], bind: C, shine: METAL, line: 0.4 });
  }

  if (extras.includes('balloon')) {
    // Tied to the back, and floats next to the head.
    const rubber = look.extrasColor ?? '#ff3f5e';
    const [kx, ky, kz] = p(PI * 0.86, 0.28, loose + 0.01);
    const at: Triple = [half + 0.27, up(1) + 0.5, -0.24];
    const end: Triple = [at[0], at[1] - 0.24, at[2]];
    model.add(0, ball(0.022, 8), '#ffffff', { at: [kx, ky, kz], bind: C, line: 0.6 });
    model.add(0, sweep([[kx, ky, kz], [half * 0.7, up(0.8), -0.26], [end[0] - 0.05, end[1] - 0.16, end[2] - 0.03], end], [0.005, 0.005, 0.005, 0.005]), '#ffffff', { bind: C, line: 0.4 });
    model.add(0, cone(0.04, 0.05, 10), darker(rubber, 0.15), { at: [end[0], end[1] + 0.02, end[2]], bind: C, shine: 0.8 });
    model.add(0, bend(ball(0.19, 18), (q) => { if (q.y < 0) q.set(q.x * (1 + q.y * 1.1), q.y * 1.12, q.z * (1 + q.y * 1.1)); }), rubber, { at, bind: C, shine: 1, shade: 0.3 });
    model.add(0, ball(0.036, 10), '#ffffff', { at: [at[0] - 0.075, at[1] + 0.09, at[2] + 0.135], size: [0.8, 1.4, 0.5], turn: [0, 0, -30], bind: C, shine: 1, line: 0 });
  }

  if (extras.includes('pouch')) {
    // A small bag on a strap, in front of the hip: two zips, a pocket and a tag.
    const strap = darker(color, 0.12);
    trace(model, torso, [[1.3, up(1.0)], [0.75, up(0.86)], [0.2, up(0.6)], [-0.3, up(0.36)]], { color: strap, wide: 0.018, thick: 0.007, out: loose + 0.006, line: 0.8, bind: C });
    trace(model, torso, [[1.3, up(1.0)], [2.2, up(0.84)], [PI, up(0.5)], [PI + 0.8, up(0.3)], [PI + 1.7, up(0.24)], [PI * 2 - 0.9, up(0.24)]], { color: strap, wide: 0.018, thick: 0.007, out: loose + 0.006, line: 0.8, bind: C });
    const [x, y, z] = p(-0.55, 0.2, loose + 0.04);
    const turn: Triple = [-3, -26, 10];
    model.add(0, lump(half * 1.24, chest * 0.5, 0.075, 3.2), color, { at: [x, y, z], turn, bind: C, shine: 0.16, shade: 0.3 });
    model.add(0, lump(half * 0.98, chest * 0.26, 0.04, 3.2), lighter(color, 0.1), { at: [x - 0.008, y - chest * 0.08, z + 0.034], turn, bind: C, shine: 0.16, shade: 0.2 });
    for (const [high, long] of [[0.15, 0.52], [0.05, 0.42]]) {
      const [dx, dy] = [half * long, half * long * 0.29];
      model.add(0, sweep([[x - dx, y + chest * high + dy, z + 0.03], [x, y + chest * high, z + 0.044], [x + dx, y + chest * high - dy, z + 0.03]], [0.005, 0.006, 0.005]), '#f3e3b0', { bind: C, shine: METAL, line: 0 });
    }
    model.add(0, lump(0.014, 0.04, 0.012, 3), GOLD, { at: [x + half * 0.42, y + chest * 0.02, z + 0.042], turn, bind: C, shine: METAL, line: 0.4 });
  }

  if (extras.includes('belt')) {
    // A champion's belt: leather, a big golden plate with a star, smaller plates and studs.
    const y = hips - 0.035;
    const plate = (a: number, size: number) => {
      const at = spotOn(torso, a, y);
      const oval = outline.box(0.15 * size, 0.118 * size, 2.5);
      piece(model, at, oval, { color: darker(GOLD, 0.24), out: 0.034, thick: 0.014, shine: METAL, bind: torso.bind });
      piece(model, at, outline.box(0.13 * size, 0.1 * size, 2.5), { color: GOLD, out: 0.044, thick: 0.01, dome: 0.008, shine: METAL, line: 0, bind: torso.bind });
      return at;
    };
    wear(model, torso, { color: '#33202c', from: y - 0.034, to: y + 0.034, out: 0.032, thick: 0.02, fade: 0.1, shine: LEATHER });
    for (const h of [-0.028, 0.028]) trace(model, torso, Array.from({ length: 25 }, (_, i): [number, number] => [(i / 24) * PI * 2, y + h]), { color: GOLD, wide: 0.0045, thick: 0.003, out: 0.0335, shine: METAL });
    const middle = plate(0, 1.15);
    piece(model, middle, outline.star(0.05), { color: '#e8344e', out: 0.058, thick: 0.01, dome: 0.004, shine: 0.7, line: 0.3, fine: 1.7, bind: torso.bind });
    for (const s of SIDES) {
      const small = plate(s * 0.86, 0.62);
      piece(model, small, outline.box(0.034, 0.034, 2), { color: '#54d1ff', out: 0.052, thick: 0.01, dome: 0.006, shine: METAL, line: 0, bind: torso.bind });
      for (const a of [1.35, 1.7, 2.05, 2.4]) piece(model, spotOn(torso, s * a, y), outline.box(0.024, 0.024, 2), { color: GOLD, out: 0.034, thick: 0.008, dome: 0.006, shine: METAL, line: 0, fine: 0.5, bind: torso.bind });
    }
  }

  if (extras.includes('silver chains')) {
    const silver = '#a9b4c6';
    for (const [deep, count, size] of [[0.2, 28, 0.0145], [0.42, 38, 0.0095]]) {
      const hang = (a: number): number => 1.03 - deep * max(0, cos(a)) ** 1.4;
      if (!close()) {
        // From far away a chain is a line.
        for (const s of SIDES) trace(model, torso, [0, 0.45, 0.9, 1.4, 2.2, PI].map((a): [number, number] => [a * s, up(hang(a))]), { color: silver, wide: size, thick: size, out: loose + 0.012, shine: METAL, line: 0.5, bind: C });
        continue;
      }
      const links = count;
      for (let i = 0; i < links; i++) {
        const a = (i / links) * PI * 2;
        model.add(0, ball(size, 8), i % 2 ? silver : lighter(silver, 0.35), { at: p(a, hang(a), loose + 0.008), size: [1.3, 1, 0.8], bind: C, shine: METAL, line: 0.6 });
      }
    }
  }

  if (extras.includes('chain')) {
    const links = steps(26, 14);
    for (let i = 0; i < links; i++) {
      const a = (i / links) * PI * 2;
      model.add(0, ring(0.014, 0.0055), GOLD, { at: p(a, 1.0 - 0.36 * max(0, cos(a)) ** 1.5, loose + 0.006), turn: [i % 2 ? 90 : 10, (a * 180) / PI, 0], bind: C, shine: METAL, line: 0.5 });
    }
    piece(model, spotOn(torso, 0, up(0.55)), outline.box(0.07, 0.07, 2), { color: GOLD, out: loose + 0.006, thick: 0.014, shine: METAL, bind: C });
    piece(model, spotOn(torso, 0, up(0.55)), outline.star(0.026), { color: '#fff3bf', out: loose + 0.018, thick: 0.006, shine: METAL, line: 0, fine: 1.6, bind: C });
  }
}

/** Hangs on its own bone, so it can fly behind while running. It has a lining, a border and a collar. */
function buildCape(body: Body, color: ColorRepresentation, p: (a: number, t: number, out?: number) => Triple): void {
  const { model, half, chest, legs, shape } = body;
  const wide = half * widthAt(shape, 0.8);
  const long = chest * 0.95 + legs * 0.62;
  const back = p(PI, 0.82, 0.03)[2];
  const cloth = (inside: boolean) => {
    const [columns, rows] = [steps(26, 12), steps(14, 7)];
    const colors: Color[] = [];
    const base = new Color(inside ? darker(color, 0.42) : color);
    const border = new Color(inside ? darker(color, 0.5) : GOLD);
    const shape = sheet(columns, rows, (u, v) => {
      const side = u * 2 - 1;
      const t = 1 - v;
      const spread = wide * (0.86 + t * 0.62);
      const folds = cos(side * 13) * 0.02 * t + cos(side * 5 + 1) * 0.016 * t;
      const edge = t > 0.93 || abs(side) > 0.95;
      colors.push(tone(edge ? border : base, inside ? 0 : 0.05 + folds * 7 - t * 0.14));
      return new Vector3(side * spread, 0.02 - t * long - (1 - side * side) * 0.03 * t, back - 0.012 - t * 0.075 + side * side * (0.09 - t * 0.02) - folds + (inside ? 0.007 : 0));
    });
    // The good side of the cape is behind, the lining in front.
    const normal = shape.getAttribute('normal');
    let sum = 0;
    for (let i = 0; i < normal.count; i++) sum += normal.getZ(i);
    if (sum > 0 !== inside) turnOver(shape);
    return paint(shape, (_, i) => colors[i]);
  };
  model.add(Bone.Cape, cloth(false), null, { shine: 0.08 });
  model.add(Bone.Cape, cloth(true), null, { shine: 0, line: 0 });
  const C = only(Bone.Chest);
  // Lies around the shoulders and is held by two buttons with a cord.
  model.add(0, sweep([p(0.62, 0.86, 0.036), p(1.2, 0.98, 0.046), p(2.2, 0.98, 0.05), p(PI, 0.98, 0.05), p(-2.2, 0.98, 0.05), p(-1.2, 0.98, 0.046), p(-0.62, 0.86, 0.036)], [0.02, 0.034, 0.04, 0.042, 0.04, 0.034, 0.02], 0.8), color, { bind: C, shine: CLOTH, shade: 0.3 });
  for (const s of SIDES) model.add(0, lump(0.05, 0.05, 0.028, 2.2), GOLD, { at: p(s * 0.6, 0.86, 0.058), turn: [0, s * 30, 0], bind: C, shine: METAL });
  model.add(0, sweep([p(0.6, 0.86, 0.06), p(0, 0.79, 0.07), p(-0.6, 0.86, 0.06)], [0.0065, 0.0065, 0.0065]), GOLD, { bind: C, shine: METAL, line: 0.4 });
}

/** The part of the chest or the back where a number or a drawing goes, seen from the chest bone. */
export function shirtPatch(frame: Frame, behind: boolean, out = 0.02): BufferGeometry {
  const form = torsoForm(frame);
  const [columns, rows] = [14, 10];
  const wide = 0.72;
  const shape = sheet(columns, rows, (u, v) => {
    const a = (u * 2 - 1) * wide + (behind ? PI : 0);
    const spot = form.at(a, frame.hips + frame.chest * (0.26 + v * 0.56), out);
    return spot.setY(spot.y - frame.hips);
  });
  const uv = new Float32Array((columns + 1) * (rows + 1) * 2);
  for (let i = 0; i < uv.length / 2; i++) uv.set([(i % (columns + 1)) / columns, Math.floor(i / (columns + 1)) / rows], i * 2);
  shape.setAttribute('uv', new BufferAttribute(uv, 2));
  const normal = shape.getAttribute('normal');
  if (normal.getZ(Math.floor(normal.count / 2)) > 0 === behind) turnOver(shape);
  return shape;
}
