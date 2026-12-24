// One small picture for every gadget, so players see on the green button what it does.
// Drawn by hand on a square of 48. Everything has the same dark line around it.

import type { GadgetLogo } from '../../../shared/brawlers/types.ts';
import { el } from './dom.ts';

const INK = '#1b1430';

/** A part with a color. */
const part = (d: string, fill: string, more = ''): string => `<path d="${d}" fill="${fill}" ${more}/>`;
const dot = (x: number, y: number, r: number, fill: string, more = ''): string => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`;
/** Only a line, in this color. */
const line = (d: string, color = INK, wide = 2.4): string => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${wide}"/>`;
/** A light line with a dark edge: something moves here. */
const trail = (d: string, color = '#ffffff', wide = 2.6): string => line(d, INK, wide + 3.6) + line(d, color, wide);
/** Gives health. */
const plus = (x: number, y: number, size = 1): string => `<path transform="translate(${x} ${y}) scale(${size})" d="M-2.7-7.5h5.4v4.8h4.8v5.4H2.7v4.8h-5.4V2.7h-4.8v-5.4h4.8z" fill="#ffffff"/>`;
/** Points to the right when `turn` is 0. */
const arrow = (x: number, y: number, turn: number, size = 1, fill = '#ffffff'): string => `<path transform="translate(${x} ${y}) rotate(${turn}) scale(${size})" d="M-8-3h7v-5L8 0l-9 8V3h-7z" fill="${fill}"/>`;
/** Somebody gets hit, or sees stars. */
const star = (x: number, y: number, size = 1, fill = '#ffd23f'): string => `<path transform="translate(${x} ${y}) scale(${size})" d="M0-7l2.1 4.5 4.9.6-3.6 3.4.9 4.9L0 4l-4.3 2.4.9-4.9L-7-1.9l4.9-.6z" fill="${fill}"/>`;
const flake = (x: number, y: number, r: number): string => [0, 60, 120].map((turn) => `<g transform="translate(${x} ${y}) rotate(${turn})">${line(`M0 ${-r}V${r}M${-r * 0.3} ${-r * 0.85}L0 ${-r * 0.5}L${r * 0.3} ${-r * 0.85}M${-r * 0.3} ${r * 0.85}L0 ${r * 0.5}L${r * 0.3} ${r * 0.85}`, '#2f8fe0', 2)}</g>`).join('');
const bricks = (x: number, y: number, columns: number, rows: number): string =>
  Array.from({ length: rows }, (_, row) => part(`M${x} ${y + row * 7}h${columns * 11}v7h${-columns * 11}z`, row % 2 ? '#e07a55' : '#c9593f') + line(Array.from({ length: columns }, (__, i) => `M${x + i * 11 + (row % 2 ? 5.5 : 11)} ${y + row * 7}v7`).slice(0, row % 2 ? columns : columns - 1).join(''), INK, 2)).join('');

const LOGOS: Record<GadgetLogo, string> = {
  // ---------------------------------------------------------- the first ones
  sandwich:
    part('M5 27c0-10 8-17 17-17s17 7 17 17z', '#f0b25c') + part('M4 27h36l-3 5-4-3-5 4-5-4-5 4-5-4-5 3z', '#6cbf3f') + part('M6 33h32c0 5-4 8-8 8H14c-4 0-8-3-8-8z', '#e0973f') +
    line('M15 17l1.5 1.5M23 14.5v2M29 18l-1.5 1.5', '#fff3d6', 2.2) + plus(38, 13, 1.05),
  head:
    trail('M5 40c1-9 4-15 9-19M12 43c1-6 3-10 6-13') +
    part('M17 26c-4-2-5-8-1-11-1-5 4-9 8-7 2-4 9-5 11-1 5-1 9 4 7 8 4 3 3 9-1 10 0 8-6 13-12 13s-12-4-12-12z', '#7a4f2b') + part('M20 24c2-4 6-4 9-6 3 3 6 4 9 4 1 9-3 14-9 14s-9-5-9-12z', '#f1c7a0', 'stroke-width="2"') +
    dot(25.5, 26, 1.7, INK, 'stroke="none"') + dot(33, 26, 1.7, INK, 'stroke="none"') + line('M26 31c2 1.5 4 1.5 6 0'),
  music:
    part('M18 9l22-5v24a6 5 0 1 1-5-5V13l-12 3v18a6 5 0 1 1-5-5z', '#ff5da2') + plus(38, 38, 0.95),
  confetti:
    part('M5 43l9-25 16 16z', '#ffc93c') + line('M11 27l10 10M8.5 34l5 5', '#ff4f7d', 3) + part('M14 18c5-1 17 11 16 16-5 1-17-11-16-16z', '#ffffff') +
    line('M25 17c-2-5 2-7 0-12M31 24c5 2 7-2 12 0', '#ff4f7d', 3) + dot(36, 12, 3, '#3fd0ff') + dot(33, 5, 2.2, '#ffd23f') + dot(43, 17, 2.2, '#8f5bff') + dot(17, 9, 2.2, '#5fcf5a') + dot(41, 34, 2.5, '#ff8a2b'),
  bat:
    part('M7 40l4-4 4 4-4 4a2.8 2.8 0 0 1-4-4z', '#2b2b38') + part('M12 33L31 8c2-3 6-3 9 0s3 7 0 9L15 36z', '#eac58a') + part('M22 20l7 7-5 4-6-6z', '#e5384b', 'stroke-width="1.5"') + dot(38, 34, 5.5, '#ffffff') + line('M36 31c2 1 3 3 3 6', '#e5384b', 1.8) + trail('M27 41l-3 3M44 24l1-4', '#ffffff', 2.2),
  shield:
    part('M24 4c5 4 11 5 17 5 0 17-5 29-17 35C12 38 7 26 7 9c6 0 12-1 17-5z', '#ffc93c') + part('M24 11c3 2 7 3 11 3.5-1 11-4 18-11 23z', '#ff9f1c', 'stroke="none"') + part('M21 13h6l-1 13h-4z', '#ffffff') + dot(24, 32.5, 3, '#ffffff'),
  pistol:
    part('M5 16h27v10H21l-3 14H8l3-14H5z', '#5b6b80') + part('M5 16h27v4H5z', '#8d9db5', 'stroke-width="1.5"') + line('M21 26c1 4-1 6-3 6', INK, 2.2) + [13, 21, 29].map((y) => trail(`M37 ${y}h6`, '#ffd23f', 3)).join(''),
  pull:
    dot(24, 24, 8, '#ff7a5a') + dot(24, 24, 3.2, '#ffffff') + arrow(9, 9, 45, 0.85) + arrow(39, 9, 135, 0.85) + arrow(39, 39, 225, 0.85) + arrow(9, 39, 315, 0.85),
  kick:
    trail('M2 12h7M2 34h7M1 23h5') +
    [[13, 3], [17, 24]].map(([x, y]) => `<g transform="translate(${x} ${y})">${part('M0 0h11l3 6 9 2c4 1 6 3 6 7H0z', '#5fa8ff')}${part('M0 14h29v4.5H0z', '#ffffff')}${line('M14 5l-4 2M17 7l-3 3', '#ffffff', 2.2)}</g>`).join(''),
  wall: bricks(7, 20, 3, 3) + part('M14 20c0-7 4-11 10-11s10 4 10 11z', '#f1c7a0') + part('M13 16c1-7 5-10 11-10s10 3 11 10c-7-3-15-3-22 0z', '#5a3422') + dot(20.5, 18, 1.6, INK, 'stroke="none"') + dot(27.5, 18, 1.6, INK, 'stroke="none"'),
  aura:
    Array.from({ length: 10 }, (_, i) => `<path transform="rotate(${i * 36} 24 24)" d="M21 9l3-7 3 7z" fill="#ffd23f"/>`).join('') + dot(24, 24, 14, '#ffe45c') + part('M16 20h6.5v4.5H17zM25.5 20H32l-1 4.5h-5.5z', INK, 'stroke-width="1.5"') + line('M22 21h4', INK, 2) + line('M19 30c3 2.5 7 2.5 10-.5', INK, 2.4),
  lightning:
    part('M12 25c-5 0-8-4-7-8 1-4 4-5 7-5 2-6 8-9 14-7 4 1 6 4 7 6 6-1 10 3 10 7s-3 7-8 7z', '#e8f0ff') + part('M25 18l-11 14h8l-4 13 14-17h-8l5-10z', '#ffd23f'),
  muscle:
    part('M10 42c-4-5-5-13-3-20L10 9c1-4 8-4 9-1 1 3-1 6-4 6l1 8c4-5 11-6 16-3 7 2 11 8 10 14-1 7-9 10-17 10-6 0-11 1-15-1z', '#f1b58a') + line('M20 30c3-4 8-5 12-3', INK, 2.2) + arrow(36, 9, 270, 0.95, '#ffd23f'),
  reload:
    trail('M39 24a15 15 0 1 1-5-11', '#ffffff', 4) + part('M41 5l1 13-12-3z', '#ffffff') + [17, 24, 31].map((x) => part(`M${x - 2.5} 31V22c0-3 2-4 2.5-5 .5 1 2.5 2 2.5 5v9z`, '#ffc93c', 'stroke-width="2"')).join(''),
  crown:
    part('M6 14l9 8 9-15 9 15 9-8-4 24H10z', '#ffd23f') + part('M10 38h28v5H10z', '#ff9f1c') + dot(24, 7, 3, '#ff4f7d') + dot(6, 14, 3, '#3fd0ff') + dot(42, 14, 3, '#3fd0ff') + part('M24 25l4 4-4 4-4-4z', '#ff4f7d', 'stroke-width="2"'),
  climb:
    bricks(7, 27, 3, 2) + part('M11 26V10h12v8l12 3c3 1 4 3 4 5z', '#5fa8ff') + part('M11 23h28v3.5H11z', '#ffffff', 'stroke-width="2"') + line('M23 14h-4M24 18l-3 2', '#ffffff', 2.4) + arrow(37, 10, 270, 0.85),
  dreidel:
    part('M22 3h4v9h-4z', '#ffc93c') + part('M11 12h26v14c0 6-7 11-13 17-6-6-13-11-13-17z', '#5b8cff') + part('M11 12h26v5H11z', '#8fb4ff', 'stroke-width="1.5"') + line('M19 22h9v8M20 25v5', '#ffffff', 2.8) + trail('M4 30c2 5 5 8 9 10M44 30c-2 5-5 8-9 10'),
  teleport:
    `<ellipse cx="13" cy="25" rx="8" ry="17" fill="#2fb8ff"/><ellipse cx="13" cy="25" rx="3.5" ry="10" fill="#c9f3ff" stroke-width="1.5"/><ellipse cx="36" cy="25" rx="8" ry="17" fill="#ff8a2b"/><ellipse cx="36" cy="25" rx="3.5" ry="10" fill="#ffe3bd" stroke-width="1.5"/>` + arrow(25, 25, 0, 1.05),
  leap:
    part('M20 42c-2-6 3-10 7-10 1-5 9-6 11-1 5 0 8 6 6 11z', '#ffffff') + trail('M7 40C6 20 14 8 25 9c5 1 7 5 8 9', '#9fdcff', 3.4) + part('M26 17l13-3-4 13z', '#9fdcff') + flake(12, 10, 7),
  bowling:
    part('M33 5c4 0 5 4 4 8-1 3 0 5 2 9 3 7 2 15-1 20H28c-3-5-4-13-1-20 2-4 3-6 2-9-1-4 0-8 4-8z', '#ffffff') + line('M29 14h8M28.5 17.5h9', '#e5384b', 2.4) + dot(16, 30, 13, '#7a5bff') + dot(13, 24, 1.8, INK, 'stroke="none"') + dot(18.5, 22.5, 1.8, INK, 'stroke="none"') + dot(19, 28, 1.8, INK, 'stroke="none"'),
  boomerang:
    part('M8 6c3-3 7-2 8 1l5 15 16 7c4 2 5 6 3 9s-6 3-9 2L13 33c-3-1-4-3-5-6L6 12c0-3 0-4 2-6z', '#ff8a2b') + line('M8.5 14l8-3M31 38l4-8.5', '#ffffff', 3) + trail('M29 6c8 2 13 8 14 16M27 13c5 1 8 4 9 8'),
  parkour:
    bricks(13, 24, 2, 3) + trail('M4 42C4 18 12 8 24 8s18 7 19 20', '#9fdcff', 3.6) + part('M37 26h12l-6 12z', '#9fdcff') + dot(24, 9, 6.5, '#ffd23f') + dot(22, 8, 1.3, INK, 'stroke="none"') + dot(26, 8, 1.3, INK, 'stroke="none"') + line('M21.5 11.5c1.5 1.5 3.5 1.5 5 0', INK, 1.8),
  melon:
    part('M4 18c3 14 13 22 24 20 8-2 13-8 14-16z', '#3f9a45') + part('M8 18c3 11 11 17 20 15.5 6-1 9-5 10-11z', '#ffffff', 'stroke="none"') + part('M9 18c3 10 10 14 18 13 5-1 8-4 9-8.7z', '#ff4f5e', 'stroke="none"') + line('M4 18l38 4', INK, 2.6) + line('M17 23l1 2M24 25v2.5M30 25l-1 2', INK, 2.4) + plus(37, 10, 0.95),
  twin:
    part('M24 3c9 0 15 7 15 15 0 9-8 16-15 16S9 27 9 18C9 10 15 3 24 3z', '#ff5d6d') + part('M20 38l4-5 4 5z', '#ff5d6d') + line('M24 38c-3 3 3 4 0 7', INK, 2.2) + dot(19, 16, 2, INK, 'stroke="none"') + dot(29, 16, 2, INK, 'stroke="none"') + line('M18 22c3 4 9 4 12 0', INK, 2.4) + line('M14 13c1-3 3-4 5-5', '#ffffff', 2.4),
  undo:
    part('M6 8h36a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V12a4 4 0 0 1 4-4z', '#8d9db5') + part('M8 10h32a3 3 0 0 1 3 3v18a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3z', '#ffffff', 'stroke-width="1.8"') + part('M18 11v5h8c5 0 8 3 8 7.5S31 31 26 31H15v-4.5h11c2 0 3-1 3-3s-1-3-3-3h-8v5l-8-7.2z', '#3fae5a', 'stroke-width="1.8"'),
  hands:
    trail('M3 17h9M2 25h8M3 33h9') + part('M17 29c-2-3 1-6 4-4l3 2V12c0-3 5-3 5 0V9c0-3 5-3 5 0v3c0-3 5-3 5 0v5c0-3 5-2 5 0v13c0 8-5 13-12 13-6 0-9-3-11-7z', '#f3c9ae') + line('M29 12v10M34 12v10M39 16v7', INK, 2),
  water:
    part('M19 3h10v6c0 4 4 5 4 10v22c0 2-1 4-4 4H19c-3 0-4-2-4-4V19c0-5 4-6 4-10z', '#c9f0ff') + part('M15 25h18v11H15z', '#3fa7e8', 'stroke-width="1.8"') + part('M18 2h12v5H18z', '#3fa7e8') + plus(38, 14, 1),
  jump: bricks(18, 29, 1, 2) + trail('M6 40C8 16 18 6 30 11c7 3 9 9 10 16', '#ffffff', 4) + part('M33 26h14l-7 12z', '#ffffff'),
  // --------------------------------------------------------- the second ones
  fart:
    part('M12 38c-6 0-9-4-8-8 1-3 3-5 6-5-1-6 4-10 9-9 3-6 12-6 14 1 5-1 9 4 7 9 4 1 5 6 2 9-2 3-6 3-9 3z', '#a7d64f') + line('M17 24c-2 2-1 5 2 5M27 21c3 0 4 4 1 5M25 32c2 1 5 0 5-2', '#5f8f22', 2.4) + trail('M29 8h14M34 3h8', '#ffffff', 2.4),
  disguise:
    dot(14, 18, 9, '#cfe8ff') + dot(34, 18, 9, '#cfe8ff') + line('M23 17c1-1 2-1 2 0M5 16l-3-3M43 16l3-3', INK, 3) + part('M24 17c3 5 5 9 0 10-5-1-3-5 0-10z', '#f3c9ae') + part('M24 30c4-4 9-3 12 0 2 2 5 2 7 0-1 8-9 11-15 8-2-1-3-2-4-4-1 2-2 3-4 4-6 3-14 0-15-8 2 2 5 2 7 0 3-3 8-4 12 0z', '#5a3422') + line('M9 9c3-2 6-2 9-1M30 8c3-1 6-1 9 1', INK, 3),
  cancel:
    part('M9 5h30c3 0 5 2 5 5v20c0 3-2 5-5 5H24L12 45V35H9c-3 0-5-2-5-5V10c0-3 2-5 5-5z', '#ffffff') + trail('M16 12l16 16M32 12L16 28', '#ff3b3b', 4.4),
  smash:
    dot(20, 19, 15, '#e5384b') + part('M30 29l4 4 9 8c2 2-2 6-4 4l-9-9-4-4z', '#d9a866') + line('M11 14c2-4 5-6 9-6', '#ff8b96', 2.8) + dot(39, 12, 5, '#ffffff') + trail('M34 25l5 3M44 22v1', '#ffffff', 2),
  cake:
    part('M5 27h38v15H5z', '#c98a52') + part('M5 32h38v5H5z', '#8a5a3a', 'stroke-width="1.8"') + part('M4 27c0-6 5-8 20-8s20 2 20 8c0 4-4 4-5 1-1 5-7 5-8 0-1 4-6 4-7 0-1 4-6 4-7 0-1 5-7 5-8 0-1 3-5 3-5-1z', '#fff4de') + dot(24, 14, 5.5, '#e5243b') + line('M25 9c0-3 2-5 5-5', '#3f9a45', 2.6),
  anchor:
    dot(24, 9, 4.5, '#8d9db5') + dot(24, 9, 1.4, INK, 'stroke="none"') + part('M21.5 14h5v3.5H34v4.5h-7.5v15c5-1 8-4 9-8l-4 1 6-9 6 9-4-1c-1 9-8 13-15.5 14C16 43 9 39 8 30l-4 1 6-9 6 9-4-1c1 4 5 7 9.5 8V22H14v-4.5h7.5z', '#8d9db5'),
  foam:
    `<g transform="rotate(38 24 24)">${part('M17 24c0-4 3-5 3-9h8c0 4 3 5 3 9v17c0 2-1 3-3 3h-8c-2 0-3-1-3-3z', '#f5b81c')}${part('M17 28h14v9H17z', '#fff1d6', 'stroke-width="1.8"')}</g>` + dot(37, 6, 3, '#fffaf0') + dot(43, 14, 3, '#fffaf0') + part('M28 17c-3-2-2-6 1-6 0-4 6-4 7-1 4 0 5 5 2 6 0 4-5 5-7 3z', '#fffaf0') + dot(26, 5, 2.2, '#fffaf0') + dot(44, 23, 2.2, '#fffaf0'),
  guitar:
    part('M37 4l7 7-3 3-3-1-12 12-3-3 12-12-1-3z', '#8a5a3a') + part('M26 20c3 2 4 5 2 7 0 3 2 4 1 8-1 6-7 10-13 9C9 43 4 38 5 31c0-6 5-10 10-10 3 0 4-1 5-3 2-1 4 0 6 2z', '#e0632f') + dot(18, 30, 4, INK) + line('M11 38l5 3M10 35l8 6', '#ffe0a3', 2) + line('M31 18l-8 8', '#ffe0a3', 1.6),
  garland:
    Array.from({ length: 8 }, (_, i) => {
      const turn = (i / 8) * Math.PI * 2;
      const [x, y] = [24 + Math.cos(turn) * 15, 24 + Math.sin(turn) * 15].map((n) => Math.round(n * 10) / 10);
      return dot(x, y, 6.3, ['#ff7ab8', '#ffffff', '#ffb02e', '#ff5d5d'][i % 4]) + dot(x, y, 2, i % 4 === 1 ? '#ffb02e' : '#fff3a8', 'stroke="none"');
    }).join(''),
  stomp:
    part('M13 3h13v15l12 4c4 1 5 4 5 7H13z', '#ff7a5a') + part('M12 28h32v5H12z', '#ffffff') + line('M26 9h-4M26 14h-4', '#ffffff', 2.4) + line('M20 37l-5 4 2 4M29 37v4l4 4M38 37l5 5M11 36l-6 2', INK, 2.8),
  snowman:
    dot(24, 34, 11.5, '#ffffff') + dot(24, 18, 8.5, '#ffffff') + part('M17 3h14v7H17z', '#3b3550') + line('M12 10.5h24', INK, 3.6) + part('M24 18l9 2-9 2z', '#ff8a2b', 'stroke-width="1.8"') + dot(21, 16, 1.4, INK, 'stroke="none"') + dot(27, 16, 1.4, INK, 'stroke="none"') + trail('M16.5 25.5c5 2 10 2 15 0', '#e5384b', 2.6) + dot(24, 32, 1.5, INK, 'stroke="none"') + dot(24, 38, 1.5, INK, 'stroke="none"') + line('M12.5 31L4 24M35.5 31L44 24', '#7a4f2b', 3),
  hammer:
    part('M20 20l5 5L10 43c-3 3-8-2-5-5z', '#c98f4e') + part('M17 10L27 3l17 16-7 10z', '#b9c6da') + part('M17 10L27 3l5 5-9 8z', '#e4ecf8', 'stroke-width="1.8"') + line('M8 14l-5-3M12 6L10 1M5 21H1', '#ffffff', 0.01) + star(12, 11, 0.95),
  clothes:
    part('M15 5l-11 7 5 10 5-3v23h20V19l5 3 5-10-11-7c-1 5-17 5-18 0z', '#ff7ab8') + star(24, 27, 0.9) + line('M15 5c1 5 17 5 18 0', '#ffffff', 0.01),
  avner:
    part('M9 24c-1-12 6-19 15-19s16 7 15 19c0 11-7 18-15 18S9 35 9 24z', '#f3c9ae') + part('M8 23C6 9 14 3 24 3s18 6 16 20c-3-5-5-8-8-10-6 3-13 3-17 1-3 3-5 5-7 9z', '#6a4526') + trail('M15 21l6 3M33 21l-6 3', INK, 0.4) + dot(18.5, 27, 2.2, INK, 'stroke="none"') + dot(29.5, 27, 2.2, INK, 'stroke="none"') + part('M18 35c3-4 9-4 12 0z', '#ffffff', 'stroke-width="2"'),
  boycott:
    part('M5 20l6-2 20-11v31L11 28l-6-1z', '#ff7a3d') + part('M10 28l6 2 3 11h-7z', '#ffffff') + part('M31 7c4 0 7 7 7 15.5S35 38 31 38s-5-7-5-15.5S28 7 31 7z', '#ffd9c4') + trail('M41 13l5-4M43 22h4M41 31l5 4'),
  rocket:
    `<g transform="rotate(45 24 24)">${part('M19 38h10l-2 8-3-3-3 3z', '#ffb02e')}${part('M17 28l-7 7v6l8-4zM31 28l7 7v6l-8-4z', '#3fa7e8')}${part('M24 1c6 5 8 12 8 20 0 7-1 12-3 17H19c-2-5-3-10-3-17 0-8 2-15 8-20z', '#ffffff')}${part('M24 1c3 3 5 6 6.5 10h-13C19 7 21 4 24 1z', '#e5384b')}${dot(24, 20, 4, '#3fd0ff')}</g>`,
  shake:
    part('M8 14h26l-3 27c0 2-2 3-4 3H15c-2 0-4-1-4-3z', '#f4efff') + part('M9.5 24c4-3 7 2 11.5-.5S29 22 33 24l-2 16.5c0 2-2 3-4 3H15c-2 0-4-1-4-3z', '#8a5cff', 'stroke="none"') + line('M8 14h26l-3 27c0 2-2 3-4 3H15c-2 0-4-1-4-3z') +
    part('M6 9h30v6H6z', '#e5384b') + part('M22 9l2-7h8l1 7z', '#e5384b') + line('M10 9c0-6 9-6 9 0', INK, 3) + line('M25 29h5M25 34h4', '#ffffff', 2.4) + plus(39, 35, 1.05),
  life:
    part('M24 42C10 33 4 26 4 17 4 10 9 6 14.5 6c4 0 7 2 9.5 6 2.5-4 5.5-6 9.5-6C39 6 44 10 44 17c0 9-6 16-20 25z', '#ff4f6d') + line('M11 15c0-2 2-3 4-3', '#ffffff', 3) + `<text x="24" y="31" text-anchor="middle" direction="ltr" font-family="Lilita One, Arial Black, sans-serif" font-weight="900" font-size="17" fill="#ffffff" stroke-width="4" paint-order="stroke">+1</text>`,
  tractor:
    part('M9 9h15v14H9z', '#cfeaff') + part('M7 5h19v5H7z', '#3f9a45') + part('M22 19h19c2 0 3 1 3 3v12H6V22h16z', '#4cb556') + line('M36 19V9', INK, 5.5) + line('M36 18v-8', '#8d9db5', 2.4) + dot(14, 33, 10.5, '#3b3550') + dot(14, 33, 4.8, '#ffc93c') + dot(37, 37, 6.8, '#3b3550') + dot(37, 37, 2.8, '#ffc93c'),
  firewall:
    [[2, 17, 0.8], [16, 5, 1.05], [33, 17, 0.8]].map(([x, y, size]) => `<g transform="translate(${x} ${y}) scale(${size})">${part('M8 0c1 6 9 10 9 19 0 6-4 10-8.5 10S0 25 0 19c0-4 2-6 3-9 1 2 2 3 3 3 1-4 0-8 2-13z', '#ff6a1f')}${part('M9 14c1 3 4 5 4 8.5 0 3-2 5-4.5 5S4 25 4 22c0-3 4-4 5-8z', '#ffd23f', 'stroke="none"')}</g>`).join('') + part('M2 39h44v6H2z', '#c9593f') + line('M13 39v6M24 39v6M35 39v6', INK, 2),
  avalanche:
    part('M2 44L20 26l26 18z', '#9fc4ee') + dot(29, 20, 15, '#ffffff') + line('M22 15c2-3 5-4 8-4M35 26c-2 2-4 3-7 3', '#a9cbef', 3) + trail('M4 9l7 3M2 18l8 1', '#ffffff', 2.6),
  tackle:
    part('M7 9l11-4 5 10 13 3c5 1 8 4 8 8L15 32c-4 1-6-1-6-5z', '#3bdc8a') + part('M12 31l32-6v5l-30 6c-2 0-3-3-2-5z', '#ffffff') + line('M17 36.5v4M26 35v4M35 33v4', INK, 4) + line('M22 16l-4 2M25 19l-4 3', '#ffffff', 2.4) + trail('M2 44h26', '#ffffff', 2.4),
  pouch:
    `<g transform="rotate(180 24 15)">${part('M6 12h36v11c0 4-3 6-7 6H13c-4 0-7-2-7-6z', '#5b6b80')}${part('M4 7h40v7H4z', '#3b3550')}${part('M20 18h8v6h-8z', '#ffc93c', 'stroke-width="1.8"')}</g>` + part('M8 31l8 3-3 8-8-3z', '#ffffff') + dot(24, 38, 5, '#5fcf5a') + part('M33 32l9 2-7 10z', '#ff8a2b') + line('M24 27v3M12 25v2M37 25v3', '#ffffff', 2.2),
  listen:
    part('M10 5h28c4 0 6 2 6 6v17c0 4-2 6-6 6H26L15 44V34h-5c-4 0-6-2-6-6V11c0-4 2-6 6-6z', '#5fa8ff') + part('M21 9h6l-1 13h-4z', '#ffffff') + dot(24, 28, 3, '#ffffff') + star(41, 38, 0.95) + star(7, 40, 0.7),
  helium:
    part('M20 2c8 0 13 6 13 13 0 8-7 14-13 14S7 23 7 15C7 8 12 2 20 2z', '#ff5d5d') + line('M12 12c1-3 3-4 5-5', '#ffffff', 2.8) + part('M17 33l3-4.5L23 33z', '#ff5d5d', 'stroke-width="2"') + line('M20 33c-4 4 4 7 0 12', INK, 2.4) + arrow(38, 21, 270, 1.15) + arrow(38, 38, 270, 0.8),
  pocket:
    part('M6 12h36v18c0 8-8 11-18 15C14 41 6 38 6 30z', '#4a6c8c') + part('M4 6h40v9H4z', '#8fa6bb') + line('M11 20v10c0 5 5 7 13 10 8-3 13-5 13-10V20', '#ffd84a', 1.8) + `<text x="24" y="35" text-anchor="middle" font-family="Lilita One, Arial Black, sans-serif" font-weight="900" font-size="22" fill="#ffd84a" stroke-width="4" paint-order="stroke">?</text>`,
};

/** For the page that shows all of them. */
export const LOGO_NAMES = Object.keys(LOGOS) as GadgetLogo[];

/** The picture of a gadget. */
export function gadgetLogo(name: GadgetLogo, className = 'icon'): HTMLElement {
  const holder = el('span', { class: `${className} drawn`, attrs: { 'aria-hidden': 'true' } });
  holder.innerHTML = `<svg viewBox="-1 -1 50 50" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">${LOGOS[name]}</svg>`;
  return holder;
}
