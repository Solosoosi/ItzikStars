import type { ThemeId } from '../../../shared/maps/types.ts';

export interface Theme {
  ground: [string, string];
  speckle: string[];
  /** Everything outside the arena. */
  outside: string;
  wall: { side: string; top: string };
  solid: { side: string; top: string };
  crate: { side: string; top: string };
  bush: [string, string, string];
  water: { deep: string; light: string };
  sky: string;
  light: { sky: string; bounce: string; sun: string; strength: number };
}

/** Your own team is always blue on your screen, whichever side you play on. */
export const TEAM_COLORS = { mine: '#2f9bff', theirs: '#ff4b4b', me: '#4ade5b' } as const;

/** One for each pair of teleporters. */
export const PORTAL_COLORS = ['#b45cff', '#ff9a3d', '#35d6c0'];

export const THEMES: Record<ThemeId, Theme> = {
  desert: {
    ground: ['#f0c27c', '#e9b86f'],
    speckle: ['#dba458', '#f8d79c', '#d59a50'],
    outside: '#cf9450',
    wall: { side: '#c4633f', top: '#e98a5c' },
    solid: { side: '#7f5a68', top: '#a97a86' },
    crate: { side: '#a86a35', top: '#d79a55' },
    bush: ['#2f8f5b', '#43ad68', '#7bcf6d'],
    water: { deep: '#2f9fd0', light: '#8fe6f2' },
    sky: '#cf9450',
    light: { sky: '#fff6e6', bounce: '#d79a68', sun: '#fff0cf', strength: 1 },
  },
  park: {
    ground: ['#9ad66f', '#8fce65'],
    speckle: ['#7fc058', '#b4e58a', '#f6f3a8'],
    outside: '#5fa552',
    wall: { side: '#8792a8', top: '#bcc6d6' },
    solid: { side: '#5d6b8c', top: '#8494b8' },
    crate: { side: '#a86a35', top: '#dba25c' },
    bush: ['#1f7f59', '#2f9c66', '#5dc07a'],
    water: { deep: '#3a94e0', light: '#a5e4ff' },
    sky: '#5fa552',
    light: { sky: '#ffffff', bounce: '#9fce86', sun: '#fff6dc', strength: 1 },
  },
  night: {
    ground: ['#6d6fae', '#6567a5'],
    speckle: ['#5b5d9a', '#8587c6', '#ffcf6b'],
    outside: '#3d3c72',
    wall: { side: '#3f4a86', top: '#6f83d6' },
    solid: { side: '#2c2b57', top: '#514f94' },
    crate: { side: '#8a4c7e', top: '#c978b0' },
    bush: ['#137a78', '#1fa08f', '#5fd6a8'],
    water: { deep: '#2b5fd9', light: '#7fc4ff' },
    sky: '#3d3c72',
    light: { sky: '#dfe0ff', bounce: '#7a6fc0', sun: '#ffe2c2', strength: 0.95 },
  },
  snow: {
    ground: ['#e9f3fc', '#dcebf9'],
    speckle: ['#c5dcf2', '#ffffff', '#b5d0ec'],
    outside: '#9fc3e4',
    wall: { side: '#5f86b8', top: '#a9cdf2' },
    solid: { side: '#4a5f8c', top: '#7f9acb' },
    crate: { side: '#a3633a', top: '#e0a566' },
    bush: ['#1d6b5a', '#2f8f74', '#d8f3ec'],
    water: { deep: '#3f8fd6', light: '#c9f0ff' },
    sky: '#9fc3e4',
    light: { sky: '#f4faff', bounce: '#b9d3ee', sun: '#fff3df', strength: 0.92 },
  },
  beach: {
    ground: ['#ffe2a3', '#fbd993'],
    speckle: ['#eec577', '#fff2cb', '#ff9f80'],
    outside: '#3fb6d6',
    wall: { side: '#d9764f', top: '#ffb27d' },
    solid: { side: '#2f7f9e', top: '#5cb7d2' },
    crate: { side: '#b9763f', top: '#efb870' },
    bush: ['#1c8a62', '#2fb277', '#8be08b'],
    water: { deep: '#19a7d4', light: '#a8f4f4' },
    sky: '#3fb6d6',
    light: { sky: '#fffaf0', bounce: '#e8c58a', sun: '#fff2cf', strength: 1 },
  },
  mall: {
    ground: ['#f3dfe4', '#e6cfe0'],
    speckle: ['#d9bfd6', '#fff4f6', '#c9a9cf'],
    outside: '#7a4f8e',
    wall: { side: '#7d56b8', top: '#b48bea' },
    solid: { side: '#4c3a78', top: '#7760b0' },
    crate: { side: '#d1487c', top: '#ff86ab' },
    bush: ['#25804e', '#3aa862', '#a0e07a'],
    water: { deep: '#3a9be0', light: '#b6f0ff' },
    sky: '#7a4f8e',
    light: { sky: '#fff8ff', bounce: '#c9a3cc', sun: '#fff0dc', strength: 0.96 },
  },
};
