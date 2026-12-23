// Building blocks that several menu screens share.

import { BRAWLERS, findBrawler } from '../../../shared/brawlers/index.ts';
import { MAX_NAME_LENGTH } from '../../../shared/config.ts';
import type { GearId } from '../../../shared/gears.ts';
import type { GameMap } from '../../../shared/maps/types.ts';
import { MODES } from '../../../shared/modes/index.ts';
import type { ModeDef, ModeId } from '../../../shared/modes/types.ts';
import { Tile } from '../../../shared/sim/grid.ts';
import type { App } from '../app.ts';
import { modeGoal, modeName, t } from '../lang/index.ts';
import { saved } from '../store.ts';
import { THEMES } from '../view/themes.ts';
import { el, icon, type IconName } from './dom.ts';

export const MODE_ICONS: Record<ModeId, IconName> = { starGrab: 'star', football: 'ball', knockout: 'burst', showdown: 'crown', duos: 'pair', trios: 'trio' };
/** Every mode has its own color, so you find it without reading. */
export const MODE_COLORS: Record<ModeId, string> = { starGrab: '#9a45f5', football: '#22a455', knockout: '#f2612c', showdown: '#0f97ad', duos: '#e0408f', trios: '#3f63e0' };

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

export const face = (app: App, brawler: string): HTMLElement => {
  const def = findBrawler(brawler) ?? BRAWLERS[0];
  return el('img', { class: 'face', vars: { card: def.color }, attrs: { src: app.portraits.get(brawler), alt: '', draggable: 'false' } });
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

/** All game modes as small tiles. The chosen one shines. */
export function modeTiles(chosen: ModeId, pick: (mode: ModeId) => void, locked = false): HTMLElement {
  return el(
    'div',
    { class: 'modes', attrs: { role: 'group', 'aria-label': t('Game mode') } },
    ...MODES.map((mode) => {
      const tile = el(
        'button',
        { class: 'mode', vars: { mode: MODE_COLORS[mode.id] }, tap: () => pick(mode.id), attrs: { 'aria-pressed': String(mode.id === chosen) } },
        icon(MODE_ICONS[mode.id]),
        el('span', { text: modeName(mode) }),
      );
      tile.disabled = locked;
      return tile;
    }),
  );
}

/** A wide card for one game mode, with the rule in one line. */
export const modeCard = (mode: ModeDef, tap: () => void, ...more: (HTMLElement | false)[]): HTMLButtonElement =>
  el(
    'button',
    { class: 'mode-card', vars: { mode: MODE_COLORS[mode.id] }, tap },
    icon(MODE_ICONS[mode.id], 'icon sign'),
    el('span', { class: 'words' }, el('b', { text: modeName(mode) }), el('small', { text: modeGoal(mode) })),
    ...more,
  );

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

/** A little drawing of a map, made from its letters. */
export function mapPicture(map: GameMap): HTMLCanvasElement {
  const unit = 8;
  const canvas = el('canvas', { class: 'map-picture', attrs: { width: map.width * unit, height: map.height * unit, 'aria-hidden': 'true' } });
  const pen = canvas.getContext('2d');
  if (!pen) return canvas;
  const theme = THEMES[map.theme];
  const at = (x: number, y: number) => map.tiles[y * map.width + x];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      pen.fillStyle = theme.ground[(x + y) % 2];
      pen.fillRect(x * unit, y * unit, unit, unit);
      const box = (top: string, side: string) => {
        pen.fillStyle = side;
        pen.fillRect(x * unit, y * unit, unit, unit);
        pen.fillStyle = top;
        pen.fillRect(x * unit, y * unit - 2, unit, unit - 1);
      };
      switch (at(x, y)) {
        case Tile.Wall:
          box(theme.wall.top, theme.wall.side);
          break;
        case Tile.Crate:
          box(theme.crate.top, theme.crate.side);
          break;
        case Tile.Solid:
          box(theme.solid.top, theme.solid.side);
          break;
        case Tile.Box:
          box('#ffc93c', '#7a42ea');
          break;
        case Tile.Water:
          pen.fillStyle = theme.water.deep;
          pen.fillRect(x * unit, y * unit, unit, unit);
          break;
        case Tile.Bush:
          pen.fillStyle = theme.bush[1];
          pen.beginPath();
          pen.arc((x + 0.5) * unit, (y + 0.5) * unit, unit * 0.62, 0, 7);
          pen.fill();
          break;
        default:
      }
    }
  }
  const dots = (spots: { x: number; y: number }[], color: string) => {
    for (const { x, y } of spots) {
      pen.fillStyle = color;
      pen.fillRect(Math.floor(x) * unit, Math.floor(y) * unit, unit, unit);
    }
  };
  dots(map.goals[0], '#2f9bff');
  dots(map.goals[1], '#ff4b4b');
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
