import type { Look } from '../../../../shared/brawlers/types.ts';
import { ball, bend, cone, darker, lighter, ring, shell, sweep, type Triple, tube, turned } from '../sculpt.ts';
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
    case 'party':
      put(cone(0.19, 0.46, 24), color, { at: [0, R * 1.62, 0] });
      for (const y of [1.2, 1.62, 2.0]) put(ring(0.19 * (1 - (y - 0.88) / 1.5), 0.018), accent, { at: [0, R * y, 0], turn: [90, 0, 0] });
      put(ball(0.065), hat.accent ?? '#ffffff', { at: [0, R * 2.4, 0] });
      return;
  }
}
