// Building blocks that several menu screens share.

import { BRAWLERS, findBrawler } from '../../../shared/brawlers/index.ts';
import { MAX_NAME_LENGTH } from '../../../shared/config.ts';
import { dress, WINS_FOR } from '../../../shared/skins.ts';
import type { GearId } from '../../../shared/gears.ts';
import type { GameMap } from '../../../shared/maps/types.ts';
import { findMode } from '../../../shared/modes/index.ts';
import type { ModeDef, ModeId } from '../../../shared/modes/types.ts';
import { Tile } from '../../../shared/sim/grid.ts';
import type { App } from '../app.ts';
import { modeGoal, modeName, t } from '../lang/index.ts';
import { saved } from '../store.ts';
import { PORTAL_COLORS, THEMES } from '../view/themes.ts';
import { el, icon, type IconName } from './dom.ts';

export const MODE_ICONS: Record<ModeId, IconName> = { starGrab: 'star', football: 'ball', knockout: 'burst', safe: 'safe', hill: 'flag', starGrab5: 'star', football5: 'ball', knockout5: 'burst', showdown: 'crown', duos: 'pair', trios: 'trio', training: 'target' };
/** Every mode has its own color, so you find it without reading. */
export const MODE_COLORS: Record<ModeId, string> = {
  starGrab: '#9a45f5',
  football: '#22a455',
  knockout: '#f2612c',
  safe: '#d99a12',
  hill: '#2f7df0',
  starGrab5: '#7a2fd0',
  football5: '#0e8a5f',
  knockout5: '#d6352f',
  showdown: '#0f97ad',
  duos: '#e0408f',
  trios: '#3f63e0',
  training: '#c98a2b',
};

export const GEAR_ICONS: Record<GearId, IconName> = { shield: 'shield', healing: 'heart', damage: 'fist', reload: 'clock', super: 'bolt', grass: 'grass', eyes: 'eye', boots: 'boot' };

/** 12345 is 12k and 1234567 is 1.2M. */
export const short = (n: number): string => (n >= 999_500 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 9950 ? 0 : 1)}k` : String(n));

export type Look = 'sun' | 'blue' | 'green' | 'red' | 'ink';

export function button(
  text: string,
  options: { tap: () => void; icon?: IconName; look?: Look; big?: boolean; disabled?: boolean },
): HTMLButtonElement {
  const node = el(
    'button',
    { class: `btn ${options.look ?? 'blue'}${options.big ? ' big' : ''}`, tap: options.tap },
    options.icon && icon(options.icon),
    el('span', { text }),
  );
  node.disabled = options.disabled ?? false;
  return node;
}

/** A button that is only a picture. `label` is for people who listen to their screen. */
export const iconButton = (name: IconName, label: string, tap: () => void, className = ''): HTMLButtonElement =>
  el('button', { class: `chip ${className}`, tap, attrs: { 'aria-label': label, title: label } }, icon(name));

export const face = (app: App, brawler: string, skin = 0): HTMLElement => {
  const def = dress(findBrawler(brawler) ?? BRAWLERS[0], skin);
  const node = app.portraits.image(brawler, skin, 'face');
  node.style.setProperty('--card', def.color);
  return node;
};

/** Runs something when Enter is pressed. (Forms do not work inside embedded pages.) */
export function onEnter(input: HTMLInputElement, action: () => void): void {
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    input.blur();
    action();
  });
}

export function nameField(app: App): HTMLElement {
  const input = el('input', {
    class: 'your-name',
    attrs: {
      type: 'text',
      value: saved.name,
      placeholder: t('Your name'),
      maxlength: MAX_NAME_LENGTH,
      dir: 'auto',
      autocomplete: 'off',
      spellcheck: 'false',
      enterkeyhint: 'done',
      'aria-label': t('Your name'),
    },
  });
  input.addEventListener('change', () => app.rename(input.value));
  onEnter(input, () => {});
  return input;
}

/** The name without the size: a sign next to it says that. */
export const plainName = (mode: ModeDef): string => modeName(findMode(mode.id.replace(/5$/, '')) ?? mode);

/** How many play together, like 3v3. */
export const sizeSign = (mode: ModeDef): HTMLElement => {
  const size = mode.teams ? (mode.size ?? 3) : (mode.group?.size ?? 1);
  return el('span', { class: 'size-sign', text: mode.teams ? `${size}v${size}` : mode.group ? `${mode.group.teams}×${size}` : '8×1', attrs: { dir: 'ltr' } });
};

/** What is played and where, on one wide card with the map behind. A tap leads to the screen where you choose. */
export const matchCard = (mode: ModeDef, map: { art: HTMLElement; name: string }, tap: () => void, ...more: (HTMLElement | false)[]): HTMLButtonElement =>
  el(
    'button',
    { class: 'match-card', vars: { mode: MODE_COLORS[mode.id] }, tap, attrs: { title: modeGoal(mode) } },
    map.art,
    el('span', { class: 'badge' }, icon(MODE_ICONS[mode.id])),
    el(
      'span',
      { class: 'words' },
      el('b', { class: 'inked', text: plainName(mode) }),
      el('small', { class: 'where' }, sizeSign(mode), el('bdi', { text: map.name })),
    ),
    ...more,
  );

/** The next outfit of a brawler: how many wins you have, and how many you need. */
export function nextOutfit(brawler: string): { wins: number; needed: number; share: number } | null {
  const wins = saved.stats.brawlers[brawler]?.wins ?? 0;
  const needed = WINS_FOR.find((n) => n > wins);
  if (!needed) return null;
  return { wins, needed, share: wins / needed };
}

/** Pick one of a few words. */
export function choice<T extends string>(
  label: string,
  options: [value: T, text: string][],
  chosen: T,
  pick: (value: T) => void,
  locked = false,
): HTMLElement {
  return el(
    'div',
    { class: 'setting' },
    el('span', { class: 'label', text: label }),
    el(
      'div',
      { class: 'choice', attrs: { role: 'group', 'aria-label': label } },
      ...options.map(([value, text]) => {
        const node = el('button', { text, tap: () => pick(value), attrs: { 'aria-pressed': String(value === chosen) } });
        node.disabled = locked && value !== chosen;
        return node;
      }),
    ),
  );
}

/**
 * A small painting of a map from above. Things that touch grow together. `unit` is the size of a
 * tile: big maps get smaller ones, so every picture costs about the same.
 */
export function mapPicture(map: GameMap, unit = map.width > 30 ? 8 : 12): HTMLCanvasElement {
  const canvas = el('canvas', { attrs: { width: map.width * unit, height: map.height * unit } });
  const pen = canvas.getContext('2d');
  if (!pen) return canvas;
  const theme = THEMES[map.theme];
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= map.width || y >= map.height ? -1 : map.tiles[y * map.width + x]);
  const each = (kind: number, paint: (x: number, y: number) => void) => {
    for (const [i, tile] of map.tiles.entries()) if (tile === kind) paint(i % map.width, Math.floor(i / map.width));
  };
  const disc = (x: number, y: number, r: number, color: string) => {
    pen.fillStyle = color;
    pen.beginPath();
    pen.arc(x * unit, y * unit, r * unit, 0, 7);
    pen.fill();
  };
  /** A tile that is only round where nothing of the same kind stands next to it. */
  const tile = (x: number, y: number, kind: number, color: string, lift = 0) => {
    const same = (dx: number, dy: number) => at(x + dx, y + dy) === kind;
    const r = unit * 0.34;
    const corner = (dx: number, dy: number) => (same(dx, 0) || same(0, dy) ? 0 : r);
    pen.fillStyle = color;
    pen.beginPath();
    pen.roundRect(x * unit, y * unit - lift, unit, unit, [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]);
    pen.fill();
  };

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      pen.fillStyle = theme.ground[(x + y) % 2];
      pen.fillRect(x * unit, y * unit, unit, unit);
    }
  }
  each(Tile.Water, (x, y) => tile(x, y, Tile.Water, theme.water.deep));
  each(Tile.Water, (x, y) => {
    // The shore above the water is light.
    if (at(x, y - 1) === Tile.Water) return;
    pen.fillStyle = theme.water.light;
    pen.fillRect(x * unit, y * unit, unit, unit * 0.2);
  });
  each(Tile.Ice, (x, y) => tile(x, y, Tile.Ice, (x + y) % 2 ? '#b9e4f8' : '#a9dcf5'));
  for (const { across, at: middle } of map.rails) {
    const long = across ? map.width : map.height;
    const bar = (along: number, side: number, length: number, wide: number, color: string) => {
      pen.fillStyle = color;
      if (across) pen.fillRect(along * unit, (middle + side) * unit, length * unit, wide * unit);
      else pen.fillRect((middle + side) * unit, along * unit, wide * unit, length * unit);
    };
    for (let i = 0; i < long; i += 0.75) bar(i + 0.15, -0.5, 0.35, 1, '#7d4f33');
    for (const side of [-0.36, 0.18]) bar(0, side, long, 0.18, '#e4e7ef');
  }
  for (const { x, y, dx, dy } of map.pads) {
    disc(x, y, 0.56, '#2f7df0');
    pen.fillStyle = '#ffd23f';
    pen.beginPath();
    pen.moveTo((x + dx * 0.45) * unit, (y + dy * 0.45) * unit);
    pen.lineTo((x - dx * 0.25 + dy * 0.36) * unit, (y - dy * 0.25 + dx * 0.36) * unit);
    pen.lineTo((x - dx * 0.25 - dy * 0.36) * unit, (y - dy * 0.25 - dx * 0.36) * unit);
    pen.fill();
  }
  for (const { x, y, pair } of map.portals) {
    disc(x, y, 0.72, '#4a4468');
    disc(x, y, 0.52, PORTAL_COLORS[pair]);
    disc(x, y, 0.22, '#ffffff');
  }
  for (const [team, color] of ['#2f9bff', '#ff4b4b'].entries()) {
    for (const { x, y } of map.goals[team]) {
      pen.fillStyle = color;
      pen.fillRect(Math.floor(x) * unit, Math.floor(y) * unit, unit, unit);
    }
    for (const { x, y } of map.teamSpawns[team]) {
      disc(x, y, 0.62, '#ffffff');
      disc(x, y, 0.44, color);
    }
  }
  for (const { x, y } of map.soloSpawns) {
    disc(x, y, 0.72, '#ffffff');
    disc(x, y, 0.5, '#4ade5b');
  }
  const lift = Math.round(unit * 0.3);
  const solids: [number, { top: string; side: string }][] = [
    [Tile.Wall, theme.wall],
    [Tile.Crate, theme.crate],
    [Tile.Solid, theme.solid],
    [Tile.Box, { top: '#ffc93c', side: '#7a42ea' }],
  ];
  // All shadows lie under all walls.
  for (const [kind] of solids) {
    each(kind, (x, y) => {
      pen.fillStyle = 'rgb(27 20 48 / 0.22)';
      pen.fillRect(x * unit + unit * 0.18, y * unit + unit * 0.28, unit, unit);
    });
  }
  for (const [kind, { top, side }] of solids) {
    each(kind, (x, y) => tile(x, y, kind, side));
    each(kind, (x, y) => tile(x, y, kind, top, lift));
  }
  each(Tile.Bush, (x, y) => disc(x + 0.5, y + 0.58, 0.68, theme.bush[0]));
  each(Tile.Bush, (x, y) => disc(x + 0.5, y + 0.44, 0.6, theme.bush[1]));
  each(Tile.Bush, (x, y) => disc(x + 0.4, y + 0.3, 0.2, theme.bush[2]));
  // What everybody wants stands in the middle.
  if (map.modes.some((mode) => mode.startsWith('starGrab'))) {
    disc(map.center.x, map.center.y, 1.35, '#6a2fd0');
    disc(map.center.x, map.center.y, 0.85, '#ffc93c');
  } else if (map.goals[0].length) disc(map.center.x, map.center.y, 0.62, '#ffffff');
  if (map.modes.includes('hill')) {
    pen.beginPath();
    pen.arc(map.center.x * unit, map.center.y * unit, 2.8 * unit, 0, Math.PI * 2);
    pen.fillStyle = 'rgb(255 255 255 / 0.28)';
    pen.fill();
    pen.lineWidth = 0.34 * unit;
    pen.strokeStyle = '#ffffff';
    pen.stroke();
  }
  for (const [team, color] of ['#2f9bff', '#ff4b4b'].entries()) {
    const spot = map.safes[team];
    if (!spot) continue;
    pen.fillStyle = color;
    pen.fillRect((spot.x - 1) * unit, (spot.y - 1) * unit, 2 * unit, 2 * unit);
    disc(spot.x, spot.y, 0.62, '#ffc93c');
  }
  return canvas;
}

/** The box around everything that opens on top of a screen. */
export function windowBox(app: App, title: string, ...content: (HTMLElement | string | null | false)[]): HTMLElement {
  return el(
    'div',
    { class: 'window', attrs: { role: 'dialog', 'aria-label': title } },
    el('header', {}, el('h2', { text: title }), iconButton('close', t('Close'), () => app.closeWindow(), 'close')),
    ...content,
  );
}
