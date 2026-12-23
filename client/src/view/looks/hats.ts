import type { Look } from '../../../../shared/brawlers/types.ts';
import { ball, bend, block, cone, darker, lighter, pill, ring, shell, sweep, type Triple, tube, turned } from '../sculpt.ts';
import type { Put } from './head.ts';
import { HEAD } from './parts.ts';

const R = HEAD;

/** `bulk` tells how thick the hair is that the hat has to go around. */
export function buildHat(hat: NonNullable<Look['hat']>, bulk: number, put: Put): void {
  const { color } = hat;
  const accent = hat.accent ?? darker(color, 0.3);
  /** The round part that sits on the skull. */
  const dome = (thick: number, edge: number, lift = 0, tall = 1) =>
    put(shell(R * thick, (_x, y) => y - edge), color, { at: [0, lift, 0], size: [1.04, tall, 1.02] });

  switch (hat.style) {
    case 'cap':
    case 'backwards cap': {
      const front = hat.style === 'cap' ? 1 : -1;
      const brim = hat.accent ?? darker(color, 0.12);
      dome(1.17, 0.2, 0, 1.04);
      // Seams from the button down.
      for (const angle of [0, 60, 120]) {
        put(ring(R * 1.175, 0.0055, 156), darker(color, 0.22), { turn: [0, angle, 12], size: [1.03, 1.045, 1.03], line: 0, shine: 0 });
      }
      put(ring(R * 1.17, 0.018), darker(color, 0.2), { at: [0, R * 0.22, 0], turn: [90, 0, 0], size: [1.035, 1.02, 1] });
      // A brim that bends down at the sides.
      const shade = bend(tube(0.2, 0.2, 0.026, 24), (p) => {
        const z = p.z > 0 ? p.z * 1.35 : p.z;
        p.set(p.x * 1.38, p.y - (p.x / 0.2) ** 2 * 0.055 - Math.max(0, z) * 0.12, z);
      });
      put(shade, brim, { at: [0, R * 0.38, front * R * 0.98], turn: [0, front > 0 ? 0 : 180, 0], shine: 0.25 });
      put(ball(0.034), accent, { at: [0, R * 1.215, 0], size: [1, 0.55, 1] });
      if (front > 0 && hat.accent) put(ball(0.08), accent, { at: [0, R * 0.8, R * 0.905], size: [1, 0.85, 0.24], turn: [-40, 0, 0], line: 0.6 });
      return;
    }
    case 'beanie':
      dome(1.17, 0.16, 0, 1.14);
      for (let i = 0; i < 6; i++) put(ring(R * 1.175, 0.008, 160), darker(color, 0.12), { turn: [0, i * 30, 10], size: [1.03, 1.145, 1.03], line: 0, shine: 0 });
      put(ring(R * 1.13, 0.054), accent, { at: [0, R * 0.28, 0], turn: [90, 0, 0], size: [1.03, 1, 1.25] });
      for (let i = 0; i < 9; i++) {
        const [a, b] = [i * 2.4, Math.acos(1 - (2 * (i + 0.5)) / 9)];
        put(ball(0.05), lighter(color, i % 2 ? 0.5 : 0.62), { at: [Math.cos(a) * Math.sin(b) * 0.055, R * 1.45 + Math.cos(b) * 0.055, Math.sin(a) * Math.sin(b) * 0.055] });
      }
      return;
    case 'bucket':
      put(turned([[0, R * 1.16], [0.1, R * 1.1], [0.2, R * 1.02], [0.26, R * 0.9], [0.285, R * 0.6], [0.29, 0.01]]), color, { at: [0, R * 0.46, 0] });
      put(turned([[0, R * 1.6], [0.012, R * 1.62], [0.03, R * 1.58], [0.1, R * 1.3], [0.15, R * 1.14]]), darker(color, 0.1), { at: [0, R * 0.12, 0], shade: 0.1 });
      put(turned([[0.004, R * 1.58], [0.075, R * 1.29], [0.13, R * 1.1]]), darker(color, 0.4), { at: [0, R * 0.12 - 0.012, 0], line: 0, shine: 0 });
      put(ring(R * 1.13, 0.016), accent, { at: [0, R * 0.62, 0], turn: [90, 0, 0], size: [1, 1, 1.4] });
      for (const z of [-0.05, 0.05]) put(ball(0.012), accent, { at: [R * 1.05, R * 0.9, z], line: 0, shine: 0.8 });
      return;
    case 'kippah':
      put(shell(R * 1.12, (_x, y) => y - 0.72), color, { turn: [-24, 0, 0], size: [1.04, 1.02, 1.02] });
      put(shell(R * 1.13, (_x, y) => Math.min(y - 0.7, 0.78 - y)), accent, { turn: [-24, 0, 0], size: [1.04, 1.02, 1.02] });
      return;
    case 'knitted cap': {
      // Knitted in rows, with a pattern that runs around it.
      const [low, tall] = [0.43, 1.3];
      dome(1.13, low, 0, tall);
      /** Points on the cap: `y` from 0 (middle of the head) to 1 (the top). */
      const on = (a: number, y: number, out = 0): Triple => {
        const wide = Math.sqrt(1 - y * y) * R * 1.13 + out;
        return [Math.sin(a) * wide * 1.04, y * R * 1.13 * tall, Math.cos(a) * wide * 1.02];
      };
      const rows = (y: number, thick: number, tint: string, line: number) =>
        put(sweep(Array.from({ length: 25 }, (_, i) => on((i / 24) * Math.PI * 2, y, 0.001)), Array(25).fill(thick), 0.8), tint, { shine: 0, shade: 0.1, line });
      rows(low + 0.012, 0.0165, color, 0.8);
      for (const y of [0.52, 0.785, 0.88, 0.95]) rows(y, 0.0045, darker(color, 0.12).getStyle(), 0);
      // Dashes, corners and dots between two lines.
      for (let i = 0; i < 14; i++) {
        const a = ((i + 0.5) / 14) * Math.PI * 2;
        const strokes: [number, number][][] = [
          [[-0.1, 0.57], [-0.1, 0.72], [0.08, 0.72]],
          [[-0.09, 0.72], [0.09, 0.57]],
          [[-0.1, 0.57], [0.08, 0.57], [0.08, 0.72]],
        ];
        const path = strokes[i % 3].map(([dx, y]) => on(a + dx, y, 0.002));
        put(sweep(path, path.map(() => 0.0115), 0.5), accent, { shine: 0, shade: 0, line: 0 });
      }
      return;
    }
    case 'chef':
      put(turned([[-0.09, R * 1.11], [-0.05, R * 1.12], [0.06, R * 1.12], [0.1, R * 1.08]]), color, { at: [0, R * 0.62, 0] });
      put(ball(0.26), color, { at: [0, R * 1.42, 0], size: [1.12, 0.66, 1.12], shade: 0.1 });
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        put(ball(0.13), darker(color, i % 2 ? 0.05 : 0.01), { at: [Math.sin(angle) * 0.225, R * 1.24, Math.cos(angle) * 0.225], size: [1, 1.15, 1], shade: 0.16 });
      }
      return;
    case 'crown': {
      // Sits on top of the hair, a bit crooked.
      const top = R * (bulk > 1.03 ? bulk * 0.98 + 0.13 : 0.92);
      const lean = (x: number, y: number, z: number): Triple => [x * 0.86 + y * 0.1, top + y * 0.92 - x * 0.1, z * 0.86 - R * 0.1];
      put(turned([[-0.07, R * 0.95], [-0.05, R * 0.98], [0.05, R * 1.04], [0.07, R * 1.02]]), color, { at: lean(0, 0, 0), turn: [0, 0, -6], size: 0.86, shine: 1 });
      put(tube(R * 0.95, R * 0.9, 0.02, 20), darker(color, 0.4), { at: lean(0, 0.03, 0), turn: [0, 0, -6], size: 0.86, shine: 0, line: 0 });
      for (let i = 0; i < 7; i++) {
        const angle = (i / 7) * Math.PI * 2;
        const at = (y: number, out = 1): Triple => lean(Math.sin(angle) * R * 0.98 * out, y, Math.cos(angle) * R * 0.98 * out);
        put(cone(0.066, 0.15, 6), color, { at: at(0.12), turn: [0, 0, -6], shine: 1 });
        put(ball(0.03), hat.accent ?? '#ff4f6d', { at: at(0.215), shine: 1, line: 0.6 });
        put(ball(0.026), i % 2 ? '#5fd0ff' : (hat.accent ?? '#ff4f6d'), { at: at(0, 1.05), shine: 1, line: 0.4 });
      }
      return;
    }
    case 'captain': {
      // A white top that is wider than its dark band, a shiny visor and a golden badge.
      const y = R * 0.62 * Math.min(1.25, bulk);
      const band = R * 1.08 * Math.max(1, bulk * 0.94);
      put(turned([[-0.05, band], [0.05, band * 1.02], [0.055, band * 0.9]]), accent, { at: [0, y, 0], shine: 0.3 });
      put(turned([[0.04, band * 0.98], [0.085, band * 1.28], [0.12, band * 1.3], [0.16, band * 1.02], [0.175, 0.01]]), color, { at: [0, y, 0], turn: [-7, 0, 0], shade: 0.12 });
      put(bend(tube(0.2, 0.2, 0.024, 24), (p) => p.set(p.x * 1.3, p.y - (p.x / 0.2) ** 2 * 0.04 - Math.max(0, p.z) * 0.2, p.z)), '#17171f', { at: [0, y - 0.045, band * 0.78], shine: 1 });
      put(ring(band * 1.01, 0.012), '#ffcf3f', { at: [0, y - 0.03, 0], turn: [90, 0, 0], shine: 1 });
      put(ball(0.05), '#ffcf3f', { at: [0, y + 0.045, band * 1.12], size: [1, 1.1, 0.5], shine: 1 });
      put(ball(0.022), '#d93636', { at: [0, y + 0.045, band * 1.2], shine: 1, line: 0 });
      return;
    }
    case 'headband':
      put(shell(R * (bulk + 0.03), (_x, y) => 0.15 - Math.abs(y - 0.41)), color, { size: [1.05, 1, 1.02] });
      put(ball(0.04), darker(color, 0.1), { at: [0, R * 0.36, -R * (bulk + 0.03)], size: [1.2, 0.9, 0.7] });
      for (const side of [-1, 1]) {
        put(sweep([[side * 0.01, R * 0.36, -R * (bulk + 0.03)], [side * 0.06, R * 0.12, -R * (bulk + 0.16)], [side * 0.08, -R * 0.28, -R * (bulk + 0.1)]], [0.02, 0.032, 0.036], 0.35), darker(color, 0.12));
      }
      return;
    case 'headphones': {
      // Big hair pushes them outwards.
      const ear = R * (bulk > 1.3 ? bulk * 0.93 : 1.18);
      put(ring(R * (bulk + 0.1), 0.034, 180), color, { at: [0, R * 0.05, 0], size: [ear / R / (bulk + 0.1), 1, 1.1], shine: 0.8 });
      for (const side of [-1, 1]) {
        put(ball(0.115), color, { at: [side * ear, 0, 0], size: [0.5, 1, 1], shine: 0.8 });
        put(ring(0.092, 0.034), darker(color, 0.35), { at: [side * (ear - 0.03), 0, 0], turn: [0, 90, 0], shine: 0.1 });
        put(ball(0.066), accent, { at: [side * (ear + 0.04), 0, 0], size: [0.5, 1, 1], shine: 0.8, line: 0.4 });
      }
      return;
    }
    case 'helmet':
      dome(1.24, 0.24, 0.01);
      put(ring(R * 1.21, 0.026), accent, { at: [0, R * 0.32, 0], turn: [90, 0, 0], size: [1.03, 1.01, 1] });
      put(ring(R * 1.25, 0.024, 156), accent, { turn: [12, 90, 0], size: [1.01, 1, 1.8], shine: 0.7 });
      for (const side of [-1, 1]) put(ball(0.035), accent, { at: [side * R * 1.22, R * 0.5, 0], size: [0.5, 1, 1], shine: 1 });
      return;
    case 'cowboy':
      put(turned([[0, R * 1.1], [0.1, R * 1.02], [0.2, R * 0.94], [0.27, R * 0.86], [0.3, R * 0.6], [0.285, R * 0.3], [0.27, 0.01]]), color, { at: [0, R * 0.52, 0], size: [0.94, 1, 1.08] });
      put(
        bend(turned([[-0.014, R * 0.9], [-0.012, R * 1.7], [0, R * 1.78], [0.014, R * 1.7], [0.016, R * 0.9]]), (p) => {
          const side = Math.abs(p.x) / (R * 1.78);
          p.set(p.x * 0.98, p.y + side ** 2.4 * 0.2 - (p.z / (R * 1.78)) ** 2 * 0.05, p.z * 1.02);
        }),
        color,
        { at: [0, R * 0.52, 0], shade: 0.1 },
      );
      put(ring(R * 1.06, 0.022), accent, { at: [0, R * 0.62, 0], turn: [90, 0, 0], size: [0.95, 1.08, 1.5] });
      return;
    case 'straw hat': {
      const y = R * 0.52;
      put(turned([[0, R * 1.1], [0.09, R * 1.08], [0.17, R * 0.98], [0.215, R * 0.74], [0.225, 0.01]]), color, { at: [0, y, 0], shade: 0.08 });
      put(
        bend(turned([[-0.012, R * 0.9], [-0.012, R * 1.9], [0, R * 1.98], [0.012, R * 1.9], [0.014, R * 0.9]]), (p) => p.set(p.x, p.y - ((p.x * p.x + p.z * p.z) / (R * 1.98) ** 2) * 0.05 + Math.sin(Math.atan2(p.z, p.x) * 3) * 0.012, p.z)),
        color,
        { at: [0, y, 0], shade: 0.08 },
      );
      // Straw goes round and round.
      for (const [r, up] of [[1.3, 0.004], [1.55, -0.008], [1.78, -0.024]]) put(ring(R * r, 0.006), darker(color, 0.18), { at: [0, y + up + 0.012, 0], turn: [90, 0, 0], line: 0, shine: 0 });
      for (const [r, up] of [[1.07, 0.13], [0.99, 0.175]]) put(ring(R * r, 0.006), darker(color, 0.18), { at: [0, y + up, 0], turn: [90, 0, 0], line: 0, shine: 0 });
      put(turned([[0.004, R * 1.115], [0.03, R * 1.13], [0.07, R * 1.115]]), accent, { at: [0, y, 0], shine: 0.2 });
      return;
    }
    case 'top hat': {
      const y = R * 0.58;
      const lean = { turn: [-4, 0, -5] as Triple };
      put(turned([[0, R * 0.98], [0.06, R * 0.95], [0.26, R * 1.0], [0.335, R * 1.06], [0.345, R * 1.0], [0.345, 0.01]]), color, { at: [0, y, 0], ...lean, shine: 0.45 });
      put(bend(turned([[-0.014, R * 0.85], [-0.012, R * 1.45], [0.004, R * 1.52], [0.016, R * 1.45], [0.014, R * 0.85]]), (p) => p.set(p.x, p.y + Math.abs(p.x) ** 2 * 0.22, p.z)), color, { at: [0, y, 0], ...lean, shine: 0.45 });
      put(turned([[0.012, R * 0.985], [0.05, R * 0.99], [0.095, R * 0.975]]), accent, { at: [0, y, 0], ...lean, shine: 0.3 });
      return;
    }
    case 'wizard': {
      const y = R * 0.52;
      // The top hangs over to one side.
      const lazy = bend(turned([[0, R * 1.06], [0.1, R * 0.9], [0.24, R * 0.66], [0.38, R * 0.42], [0.5, R * 0.22], [0.6, 0.012]]), (p) => {
        const up = Math.max(0, p.y - 0.2);
        p.set(p.x + up * up * 0.95, p.y - up * up * 0.45, p.z - up * 0.18);
      });
      put(lazy, color, { at: [0, y, 0], shade: 0.12 });
      put(bend(turned([[-0.012, R * 0.9], [-0.01, R * 1.72], [0, R * 1.8], [0.012, R * 1.72], [0.014, R * 0.9]]), (p) => p.set(p.x, p.y + Math.sin(Math.atan2(p.z, p.x) * 2) * 0.03, p.z)), color, { at: [0, y, 0], shade: 0.1 });
      put(turned([[0.006, R * 1.075], [0.035, R * 1.05], [0.075, R * 0.985]]), accent, { at: [0, y, 0], shine: 0.7 });
      put(block(0.09, 0.075, 0.03, 0.012), lighter(accent, 0.35), { at: [0, y + 0.042, R * 1.05], shine: 1 });
      for (const [a, h, size] of [[-32, 0.17, 0.034], [28, 0.25, 0.028], [-8, 0.33, 0.026], [150, 0.2, 0.034], [215, 0.28, 0.028]]) {
        const r = (a * Math.PI) / 180;
        const wide = R * (1.02 - h * 1.55) + 0.006;
        // Little stars out of two crossed diamonds.
        for (const turn of [0, 45]) put(block(size * 1.5, size * 1.5, 0.012, 0.004), accent, { at: [Math.sin(r) * wide, y + h, Math.cos(r) * wide], turn: [-28 * Math.cos(r), a, turn], line: 0, shine: 0.8 });
      }
      return;
    }
    case 'viking': {
      dome(1.2, 0.26, 0.005, 1.02);
      put(ring(R * 1.185, 0.034), accent, { at: [0, R * 0.32, 0], turn: [90, 0, 0], size: [1.03, 1.01, 1.3], shine: 0.7 });
      put(ring(R * 1.2, 0.024, 160), accent, { turn: [10, 90, 0], size: [1.01, 1.02, 1.9], shine: 0.7 });
      for (let i = 0; i < 10; i++) {
        const a = ((i + 0.5) / 10) * Math.PI * 2;
        put(ball(0.02), lighter(accent, 0.4), { at: [Math.sin(a) * R * 1.32, R * 0.32, Math.cos(a) * R * 1.3], shine: 1, line: 0 });
      }
      for (const side of [-1, 1]) {
        put(tube(0.075, 0.088, 0.07, 16), accent, { at: [side * R * 1.16, R * 0.62, 0], turn: [0, 0, side * -68], shine: 0.7 });
        put(sweep([[side * R * 1.2, R * 0.64, 0], [side * R * 1.68, R * 0.78, 0], [side * R * 1.96, R * 1.2, 0.01], [side * R * 1.9, R * 1.72, 0.03]], [0.07, 0.062, 0.042, 0.008]), '#f6ecd6', { shine: 0.5 });
      }
      return;
    }
    case 'spartan': {
      // Metal with an opening for the face, and a crest of stiff red hair.
      put(shell(R * 1.2, (x, y, z) => (z < 0 ? y + 0.42 : Math.max(y - 0.3, Math.abs(x) - 0.64 + Math.min(0, y + 0.3) * 0.2)) + (y < -0.62 ? -1 : 0)), color, { size: [1.05, 1.03, 1.04], shine: 0.9 });
      put(ring(R * 1.21, 0.02, 180), lighter(color, 0.3), { at: [0, R * 0.32, 0], turn: [90, 0, 0], size: [1.05, 1.03, 1], shine: 1 });
      for (let i = 0; i <= 14; i++) {
        const a = ((-30 + i * 12.5) * Math.PI) / 180;
        put(block(0.075, 0.15, 0.085, 0.02), i % 2 ? accent : darker(accent, 0.12), { at: [0, Math.cos(a) * R * 1.48, -Math.sin(a) * R * 1.44], turn: [(-a * 180) / Math.PI, 0, 0], shine: 0.1 });
      }
      put(ring(R * 1.25, 0.022, 200), darker(color, 0.25), { turn: [-34, 90, 0], size: [1, 1.02, 1.2], shine: 0.6 });
      return;
    }
    case 'pirate': {
      const y = R * 0.6;
      put(turned([[0, R * 1.08], [0.1, R * 1.02], [0.19, R * 0.82], [0.215, 0.01]]), color, { at: [0, y, 0] });
      // The brim is folded up in front and behind.
      const fold = (p: { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown }) => {
        const out = Math.max(0, Math.hypot(p.x, p.z) / R - 0.95);
        const face = Math.abs(p.z) / Math.max(0.001, Math.hypot(p.x, p.z));
        p.set(p.x * (1 + out * 0.16), p.y + out * face ** 0.7 * 0.36, p.z * (1 - out * 0.36 * face));
      };
      put(bend(turned([[-0.012, R * 0.92], [-0.012, R * 1.4], [-0.01, R * 1.84], [0, R * 1.9], [0.012, R * 1.84], [0.014, R * 1.4], [0.014, R * 0.92]]), fold), color, { at: [0, y, 0], shade: 0.12 });
      put(bend(ring(R * 1.88, 0.016), (p) => {
        // A ring stands upright, so it lies down first.
        p.set(p.x, p.z, p.y);
        fold(p);
      }), accent, { at: [0, y, 0], shine: 0.6, line: 0.5 });
      // A friendly skull with two crossed carrots of bone.
      const at = (x: number, up: number): Triple => [x, y + 0.2 + up, R * 1.37];
      for (const turn of [58, -58]) put(pill(0.013, 0.15), '#fbf8ee', { at: at(0, -0.035), turn: [0, 0, turn], line: 0.4 });
      put(ball(0.05), '#fbf8ee', { at: at(0, 0.015), size: [1.05, 0.95, 0.5], line: 0.5 });
      for (const side of [-1, 1]) put(ball(0.014), '#241a2e', { at: [side * 0.02, y + 0.215, R * 1.37 + 0.024], line: 0, shine: 0 });
      return;
    }
    case 'space helmet': {
      // Open in front, with the golden glass pushed up.
      put(shell(R * 1.42, (x, y, z) => Math.max(-z - 0.12, Math.hypot(x / 0.8, (y + 0.02) / 0.74) - 1)), color, { size: [1.02, 1.02, 1.02], shine: 0.6 });
      put(shell(R * 1.47, (x, y, z) => Math.min(z - 0.1, y - 0.6, 0.93 - y, 0.86 - Math.abs(x))), '#ffb92e', { size: [1.02, 1.02, 1.02], shine: 1 });
      put(turned([[-0.05, R * 0.98], [-0.02, R * 1.1], [0.03, R * 1.1], [0.06, R * 0.98]]), accent, { at: [0, -R * 1.12, 0], shine: 0.6 });
      for (const side of [-1, 1]) {
        put(tube(0.1, 0.11, 0.07, 18), accent, { at: [side * R * 1.44, 0, 0], turn: [0, 0, 90], shine: 0.6 });
        put(ball(0.045), lighter(accent, 0.4), { at: [side * R * 1.56, 0, 0], size: [0.5, 1, 1], shine: 0.8, line: 0 });
      }
      put(tube(0.011, 0.014, 0.2, 8), darker(color, 0.3), { at: [-R * 1.42, R * 0.62, 0], line: 0.5 });
      put(ball(0.036), '#ff4b4b', { at: [-R * 1.42, R * 0.98, 0], shine: 1 });
      return;
    }
    case 'ninja': {
      // Only the eyes look out.
      const cloth = bend(shell(R * 1.13, (x, y, z) => (z < 0 ? 1 : Math.max(Math.abs(y - 0.09) - 0.21, Math.abs(x) - 0.74, 0.1 - z)), 34), (p) => {
        // Room for the nose and the chin.
        const bump = (wide: number, y: number, tall: number) => Math.exp(-((p.x / R / wide) ** 2) - ((p.y / R - y) / tall) ** 2) * R;
        if (p.z > 0) p.z += bump(0.36, -0.3, 0.26) * 0.24 + bump(0.6, -0.78, 0.34) * 0.3;
      });
      put(cloth, color, { size: [1.0, 1.14, 1.01], shine: 0.05, shade: 0.1 });
      put(shell(R * 1.17, (_x, y) => 0.11 - Math.abs(y - 0.42)), accent, { size: [1.01, 1.07, 1.02], shine: 0.2 });
      put(block(0.17, 0.085, 0.03, 0.014), '#c9d0dc', { at: [0, R * 0.46, R * 1.1], turn: [-22, 0, 0], shine: 1 });
      put(ball(0.045), darker(accent, 0.1), { at: [0, R * 0.42, -R * 1.2], size: [1.2, 0.9, 0.8] });
      for (const side of [-1, 1]) put(sweep([[side * 0.01, R * 0.42, -R * 1.2], [side * 0.09, R * 0.3, -R * 1.5], [side * 0.13, -R * 0.12, -R * 1.62]], [0.02, 0.036, 0.04], 0.3), accent);
      return;
    }
    case 'bear hood':
    case 'bunny ears': {
      if (hat.style === 'bear hood') {
        put(shell(R * 1.21, (x, y, z) => Math.max(-z + 0.04, Math.hypot(x / 0.8, (y + 0.14) / 0.72) - 1), 30), color, { size: [1.04, 1.08, 1.04], shine: 0.02, shade: 0.08 });
        for (const side of [-1, 1]) {
          put(ball(0.115), color, { at: [side * R * 0.86, R * 1.06, 0], size: [1, 1, 0.6], shine: 0.02 });
          put(ball(0.075), accent, { at: [side * R * 0.87, R * 1.07, 0.045], size: [1, 1, 0.5], shine: 0.02, line: 0 });
        }
        // The snout and two eyes on the forehead.
        put(ball(0.075), accent, { at: [0, R * 0.95, R * 0.88], size: [1.25, 0.85, 0.8], line: 0.5 });
        put(ball(0.026), '#241a2e', { at: [0, R * 1.03, R * 1.09], size: [1.3, 0.9, 0.8], line: 0, shine: 1 });
        for (const side of [-1, 1]) put(ball(0.022), '#241a2e', { at: [side * 0.1, R * 1.13, R * 0.72], line: 0, shine: 1 });
        return;
      }
      const top = R * (bulk + 0.02);
      put(ring(top, 0.026, 140), color, { turn: [0, 0, 20], size: [1.04, 1, 1.5] });
      for (const side of [-1, 1]) {
        // One of them is bent.
        const tip: Triple[] = side < 0 ? [[-0.1, top + 0.16, 0], [-0.13, top + 0.36, -0.01], [-0.11, top + 0.52, 0]] : [[0.1, top + 0.16, 0], [0.14, top + 0.33, 0.01], [0.24, top + 0.36, 0.08]];
        const path: Triple[] = [[side * 0.08, top - 0.02, 0], ...tip];
        put(sweep(path, [0.045, 0.078, 0.07, 0.022], 0.5), color, { shine: 0.05 });
        put(sweep(path.map(([x, y, z]): Triple => [x, y, z + 0.026]), [0.012, 0.042, 0.036, 0.008], 0.4), accent, { line: 0, shine: 0.05 });
      }
      return;
    }
    case 'flower crown': {
      const wide = R * (Math.max(1.05, bulk) + 0.04);
      const y = R * 0.5;
      put(ring(wide * 0.93, 0.02), '#4f9d4a', { at: [0, y, 0], turn: [80, 0, 0], size: [1.04, 1.02, 1] });
      const tints = [color, accent, '#ffffff', '#ffd23f'];
      const count = 11;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const [sx, cz] = [Math.sin(a), Math.cos(a)];
        const tint = tints[i % tints.length];
        const center: Triple = [sx * wide * 0.96, y + cz * 0.045, cz * wide * 0.95];
        for (let k = 0; k < 5; k++) {
          const b = (k / 5) * Math.PI * 2;
          put(ball(0.034, 8), tint, { at: [center[0] + Math.cos(b) * 0.036 * cz + sx * 0.012, center[1] + Math.sin(b) * 0.036, center[2] - Math.cos(b) * 0.036 * sx + cz * 0.012], line: 0.35, shine: 0.1 });
        }
        put(ball(0.024, 8), tint === '#ffd23f' ? '#ff8a3d' : '#ffd23f', { at: [center[0] + sx * 0.036, center[1], center[2] + cz * 0.036], line: 0, shine: 0.2 });
      }
      return;
    }
    case 'party':
      put(cone(0.19, 0.46, 24), color, { at: [0, R * 1.62, 0] });
      for (const y of [1.2, 1.62, 2.0]) put(ring(0.19 * (1 - (y - 0.88) / 1.5), 0.018), accent, { at: [0, R * y, 0], turn: [90, 0, 0] });
      put(ball(0.065), hat.accent ?? '#ffffff', { at: [0, R * 2.4, 0] });
      return;
  }
}
