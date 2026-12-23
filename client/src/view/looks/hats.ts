import type { Look } from '../../../../shared/brawlers/types.ts';
import { ball, block, cone, darker, lighter, ring, shell, tube } from '../sculpt.ts';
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
      dome(1.17, 0.26);
      put(ring(R * 1.15, 0.022, 360, 28), darker(color, 0.2), { at: [0, R * 0.32, 0], turn: [90, 0, 0] });
      put(tube(0.24, 0.24, 0.032, 20), hat.accent ?? color, { at: [0, R * 0.36, front * R * 1.2], size: [1.02, 1, 1], turn: [front * 9, 0, 0] });
      put(ball(0.035, 8), accent, { at: [0, R * 1.17, 0], size: [1, 0.6, 1] });
      if (front > 0 && hat.accent) put(ball(0.075, 10), accent, { at: [0, R * 0.72, R * 0.98], size: [1, 0.85, 0.3], turn: [-32, 0, 0] });
      return;
    }
    case 'beanie':
      dome(1.16, 0.2, 0, 1.12);
      put(ring(R * 1.13, 0.052, 360, 28), accent, { at: [0, R * 0.3, 0], turn: [90, 0, 0], size: [1.03, 1, 1.15] });
      put(ball(0.09, 10), lighter(color, 0.5), { at: [0, R * 1.42, 0] });
      return;
    case 'bucket':
      put(tube(R * 0.92, R * 1.14, 0.26, 24), color, { at: [0, R * 0.92, 0] });
      put(tube(R * 1.12, R * 1.62, 0.13, 26), darker(color, 0.12), { at: [0, R * 0.42, 0] });
      put(tube(R * 1.15, R * 1.15, 0.04, 24), accent, { at: [0, R * 0.62, 0] });
      return;
    case 'kippah':
      put(shell(R * 1.12, (_x, y) => y - 0.72), color, { turn: [-24, 0, 0], size: [1.04, 1.02, 1.02] });
      put(shell(R * 1.13, (_x, y) => Math.min(y - 0.7, 0.78 - y)), accent, { turn: [-24, 0, 0], size: [1.04, 1.02, 1.02] });
      return;
    case 'chef':
      put(tube(R * 1.08, R * 1.09, 0.17, 24), color, { at: [0, R * 0.66, 0] });
      put(ball(0.26, 16), color, { at: [0, R * 1.3, 0], size: [1.1, 0.62, 1.1] });
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        put(ball(0.145, 10), darker(color, i % 2 ? 0.05 : 0), { at: [Math.sin(angle) * 0.2, R * 1.2, Math.cos(angle) * 0.2] });
      }
      return;
    case 'crown':
      put(tube(R * 1.0, R * 0.92, 0.13, 20), color, { at: [0, R * 0.98, 0] });
      for (let i = 0; i < 7; i++) {
        const angle = (i / 7) * Math.PI * 2;
        const at = (y: number): [number, number, number] => [Math.sin(angle) * R * 0.94, y, Math.cos(angle) * R * 0.94];
        put(cone(0.065, 0.15, 6), color, { at: at(R * 1.36) });
        put(ball(0.03, 8), hat.accent ?? '#ff4f6d', { at: at(R * 1.62) });
      }
      return;
    case 'headband':
      put(shell(R * (bulk + 0.03), (_x, y) => 0.15 - Math.abs(y - 0.41)), color, { size: [1.05, 1, 1.02] });
      for (const side of [-1, 1]) {
        put(block(0.055, 0.2, 0.02, 0.01), darker(color, 0.12), { at: [side * 0.045, R * 0.1, -R * 1.14], turn: [18, 0, side * 16] });
      }
      return;
    case 'headphones':
      put(ring(R * (bulk + 0.08), 0.035, 180, 28), color, { at: [0, R * 0.05, 0], size: [1.16 / (bulk + 0.08), 1, 1] });
      for (const side of [-1, 1]) {
        put(tube(0.105, 0.105, 0.09, 16), color, { at: [side * R * 1.16, 0, 0], turn: [0, 0, 90] });
        put(tube(0.075, 0.075, 0.1, 14), accent, { at: [side * R * 1.2, 0, 0], turn: [0, 0, 90] });
      }
      return;
    case 'helmet':
      dome(1.24, 0.08, 0.01);
      put(ring(R * 1.22, 0.028, 360, 28), accent, { at: [0, R * 0.12, 0], turn: [90, 0, 0] });
      put(block(0.09, 0.035, R * 2.1, 0.015), accent, { at: [0, R * 1.24, 0] });
      return;
    case 'cowboy':
      put(tube(R * 0.86, R * 1.06, 0.27, 20), color, { at: [0, R * 0.98, 0], size: [0.95, 1, 1.08] });
      put(ball(R * 1.75, 22), color, { at: [0, R * 0.52, 0], size: [1.02, 0.13, 0.92] });
      for (const side of [-1, 1]) put(ball(0.2, 12), darker(color, 0.08), { at: [side * R * 1.55, R * 0.68, 0], size: [0.42, 0.5, 1.25], turn: [0, 0, side * 28] });
      put(tube(R * 1.05, R * 1.07, 0.055, 20), accent, { at: [0, R * 0.68, 0], size: [0.97, 1, 1.09] });
      return;
    case 'party':
      put(cone(0.19, 0.46, 18), color, { at: [0, R * 1.62, 0] });
      for (const y of [1.2, 1.62, 2.0]) put(ring(0.19 * (1 - (y - 0.88) / 1.5), 0.018, 360, 16), accent, { at: [0, R * y, 0], turn: [90, 0, 0] });
      put(ball(0.065, 10), hat.accent ?? '#ffffff', { at: [0, R * 2.4, 0] });
      return;
  }
}
