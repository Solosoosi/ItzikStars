// The maps that you drew. They live on this device, and travel to your friends with the room.

import { copyOf, type Drawing, buildDrawing, closedIn, MAX_MAP_NAME } from '../../shared/maps/drawn.ts';
import { findMap, mapsFor, sourceOf } from '../../shared/maps/index.ts';
import type { GameMap } from '../../shared/maps/types.ts';
import type { ModeId } from '../../shared/modes/types.ts';
import { mapName, t } from './lang/index.ts';
import { save, saved } from './store.ts';

/** More would only make a very long list. */
const MOST = 30;

const built = new WeakMap<Drawing, GameMap>();
/** The map of a drawing. Built once, because a drawing never changes: you get a new one instead. */
export function mapOfDrawing(drawing: Drawing): GameMap {
  let map = built.get(drawing);
  if (!map) built.set(drawing, (map = buildDrawing(drawing)));
  return map;
}

export const findDrawing = (id: string): Drawing | undefined => saved.drawings.find((d) => d.id === id);

/** One of our maps, or one of yours. */
export function findAnyMap(id: string): GameMap | undefined {
  const drawing = findDrawing(id);
  return drawing ? mapOfDrawing(drawing) : findMap(id);
}

export const drawingsFor = (mode: ModeId): Drawing[] => saved.drawings.filter((d) => mapOfDrawing(d).modes.includes(mode));

/** Nobody can get stuck on it. */
export const isReady = (drawing: Drawing): boolean => closedIn(mapOfDrawing(drawing)).length === 0;

export const isBookFull = (): boolean => saved.drawings.length >= MOST;

const newId = (): string => `own-${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => (b % 36).toString(36)).join('')}`;

/** Puts a drawing into your book, or the new version of it. */
export function keepDrawing(drawing: Drawing): void {
  const known = saved.drawings.some((d) => d.id === drawing.id);
  save({ drawings: known ? saved.drawings.map((d) => (d.id === drawing.id ? drawing : d)) : [drawing, ...saved.drawings].slice(0, MOST) });
}

export const dropDrawing = (id: string): void => save({ drawings: saved.drawings.filter((d) => d.id !== id) });

function freeName(wish: string): string {
  const taken = new Set(saved.drawings.map((d) => d.name));
  for (let n = 1; ; n++) {
    const end = n > 1 ? ` ${n}` : '';
    const name = [...wish].slice(0, MAX_MAP_NAME - end.length).join('').trim() + end;
    if (!taken.has(name)) return name;
  }
}

/** A new drawing: an empty field, or a copy of a map to change. */
export function startDrawing(mode: ModeId, from?: GameMap): Drawing | null {
  const source = sourceOf(from?.id ?? mapsFor(mode)[0].id);
  if (!source) return null;
  return { id: newId(), name: freeName(from ? mapName(from) : t('My map')), theme: source.theme, mode, rows: copyOf(source, mode, !from) };
}

/** The map of a friend, for your own book. */
export const adopt = (drawing: Drawing): void => keepDrawing({ ...drawing, id: newId(), name: freeName(drawing.name) });

const sameAs = (a: Drawing) => (b: Drawing) => a.mode === b.mode && a.theme === b.theme && a.rows.join() === b.rows.join();
export const isKept = (drawing: Drawing): boolean => saved.drawings.some(sameAs(drawing));
