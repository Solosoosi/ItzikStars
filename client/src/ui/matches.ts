// Where and what you play: the kinds of matches on top, the maps for them below, and the
// chosen map big next to it.

import { findMap, mapsFor } from '../../../shared/maps/index.ts';
import type { GameMap } from '../../../shared/maps/types.ts';
import { findMode, MODES } from '../../../shared/modes/index.ts';
import type { ModeDef, ModeId } from '../../../shared/modes/types.ts';
import type { App } from '../app.ts';
import { mapName, modeGoal, t, type Text } from '../lang/index.ts';
import { el, icon } from './dom.ts';
import { button, iconButton, mapPicture, MODE_COLORS, MODE_ICONS, plainName, sizeSign } from './parts.ts';

interface Kind {
  name: Text;
  has(mode: ModeDef): boolean;
}

const KINDS: Kind[] = [
  { name: '3 against 3', has: (mode) => mode.teams && !mode.size },
  { name: '5 against 5', has: (mode) => mode.size === 5 },
  { name: 'Last one standing', has: (mode) => !mode.teams },
];

/** The pictures are drawn once. */
const pictures = new Map<string, HTMLCanvasElement>();
function pictureOf(map: GameMap): HTMLElement {
  let picture = pictures.get(map.id);
  if (!picture) pictures.set(map.id, (picture = mapPicture(map)));
  const copy = el('canvas', { class: 'map-picture', attrs: { width: picture.width, height: picture.height, 'aria-hidden': 'true' } });
  copy.getContext('2d')?.drawImage(picture, 0, 0);
  return copy;
}

/** A question mark on the colors of the mode: another map every time. */
const surprise = (): HTMLElement => el('div', { class: 'map-picture surprise', attrs: { 'aria-hidden': 'true' } }, el('b', { class: 'inked', text: '?' }));

/** The map, or a question mark when it is a surprise. */
export const mapOrSurprise = (id: string): { picture: HTMLElement; name: string } => {
  const map = findMap(id);
  return map ? { picture: pictureOf(map), name: mapName(map) } : { picture: surprise(), name: t('Surprise map') };
};

export function matchesScreen(app: App): HTMLElement {
  const now = app.match;
  let mode = findMode(now.mode) ?? MODES[0];
  /** What is chosen for every mode that you looked at. */
  const wishes = new Map<ModeId, string>([[mode.id, now.map]]);
  const mapOf = () => wishes.get(mode.id) ?? app.wishFor(mode.id);

  const kinds = el('div', { class: 'tabs kinds', attrs: { role: 'group' } });
  const modes = el('div', { class: 'mode-row', attrs: { role: 'group', 'aria-label': t('Game mode') } });
  const maps = el('div', { class: 'maps', attrs: { role: 'group', 'aria-label': t('Map') } });
  const preview = el('section', { class: 'preview' });
  const screen = el(
    'main',
    { class: 'matches' },
    el('header', { class: 'bar' }, iconButton('back', t('Back'), () => app.leavePicker(), 'flip'), el('h1', { class: 'inked', text: t('Choose a match') }), kinds),
    modes,
    maps,
    preview,
    button(t('Choose'), { icon: 'check', look: 'sun', big: true, tap: () => app.pickMatch(mode.id, mapOf()) }),
  );

  const fill = (fresh: boolean) => {
    screen.style.setProperty('--mode', MODE_COLORS[mode.id]);
    const kind = KINDS.find((k) => k.has(mode)) ?? KINDS[0];
    kinds.replaceChildren(
      ...KINDS.map((k) =>
        el('button', {
          text: t(k.name),
          attrs: { 'aria-pressed': String(k === kind) },
          tap: () => {
            if (k === kind) return;
            mode = MODES.find((m) => k.has(m)) ?? mode;
            fill(true);
          },
        }),
      ),
    );
    modes.replaceChildren(
      ...MODES.filter((m) => kind.has(m)).map((m) =>
        el(
          'button',
          {
            class: 'mode-pick',
            vars: { mode: MODE_COLORS[m.id] },
            attrs: { 'aria-pressed': String(m === mode) },
            tap: () => {
              mode = m;
              fill(true);
            },
          },
          icon(MODE_ICONS[m.id]),
          el('span', { text: plainName(m) }),
        ),
      ),
    );
    const map = mapOf();
    const place = (id: string) => {
      const { picture, name } = mapOrSurprise(id);
      return el(
        'button',
        {
          class: 'map-card',
          attrs: { 'aria-pressed': String(id === map) },
          tap: () => {
            wishes.set(mode.id, id);
            fill(false);
          },
        },
        picture,
        el('span', { class: 'map-name inked', text: name, attrs: { dir: 'auto' } }),
      );
    };
    const cards = ['', ...mapsFor(mode.id).map((m) => m.id)].map(place);
    maps.replaceChildren(...cards);
    if (fresh) maps.scrollTo(0, 0);
    const { picture, name } = mapOrSurprise(map);
    preview.replaceChildren(
      picture,
      el(
        'div',
        { class: 'words' },
        el('h2', { class: 'inked', text: name, attrs: { dir: 'auto' } }),
        el('p', { class: 'kind' }, icon(MODE_ICONS[mode.id]), el('span', { text: plainName(mode) }), sizeSign(mode)),
        el('p', { text: map ? modeGoal(mode) : `${modeGoal(mode)}. ${t('Another map every time.')}` }),
      ),
    );
  };
  fill(true);
  return screen;
}
