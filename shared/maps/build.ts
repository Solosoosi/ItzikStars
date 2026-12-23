import { Tile } from '../sim/grid.ts';
import type { GameMap, MapSource, Point } from './types.ts';

const TILE_OF: Record<string, number> = {
  '.': Tile.Floor,
  '#': Tile.Wall,
  '=': Tile.Crate,
  X: Tile.Solid,
  '*': Tile.Bush,
  '~': Tile.Water,
  O: Tile.Box,
  '1': Tile.Floor,
  '2': Tile.Floor,
  P: Tile.Floor,
  S: Tile.Floor,
  B: Tile.Floor,
  G: Tile.Floor,
  g: Tile.Floor,
  V: Tile.Box,
  v: Tile.Box,
};

const reverse = (row: string): string => [...row].reverse().join('');

/** What a letter becomes on the other team's side. */
const swapSides = (row: string): string =>
  row.replace(/[12GgVv]/g, (letter) => ({ '1': '2', '2': '1', G: 'g', g: 'G', V: 'v', v: 'V' })[letter] as string);

function mirrorRows(source: MapSource): string[] {
  const { rows } = source;
  if (source.mirror === 'none') return rows;
  if (source.mirror === 'turn') {
    const bottom = rows
      .slice(0, -1)
      .reverse()
      .map((row) => swapSides(reverse(row)));
    return [...rows, ...bottom];
  }
  const top = rows.map((row) => row + reverse(row));
  return [...top, ...[...top].reverse()];
}

/** Turns the drawn letters into a playable map. Throws a clear message when something is off. */
export function buildMap(source: MapSource): GameMap {
  const fail = (problem: string): never => {
    throw new Error(`Map "${source.id}": ${problem}`);
  };
  const drawnWidth = source.rows[0]?.length ?? 0;
  source.rows.forEach((row, i) => {
    if (row.length !== drawnWidth) fail(`row ${i + 1} has ${row.length} letters, but the first row has ${drawnWidth}`);
    for (const letter of row) if (!(letter in TILE_OF)) fail(`row ${i + 1} has an unknown letter "${letter}"`);
  });
  if (source.mirror === 'turn') {
    const middle = source.rows[source.rows.length - 1];
    if (swapSides(reverse(middle)) !== middle) fail('the last row is the middle of the map, so it must read the same from both ends');
  }

  const rows = mirrorRows(source);
  const width = rows[0].length;
  const height = rows.length;
  const map: GameMap = {
    id: source.id,
    name: source.name,
    hebrew: source.hebrew,
    theme: source.theme,
    modes: source.modes,
    width,
    height,
    tiles: [],
    teamSpawns: [[], []],
    soloSpawns: [],
    boxes: [],
    center: { x: width / 2, y: height / 2 },
    goals: [[], []],
    safes: [null, null],
  };
  rows.forEach((row, y) => {
    [...row].forEach((letter, x) => {
      map.tiles.push(TILE_OF[letter]);
      const point: Point = { x: x + 0.5, y: y + 0.5 };
      if (letter === '1') map.teamSpawns[0].push(point);
      if (letter === '2') map.teamSpawns[1].push(point);
      if (letter === 'P') map.soloSpawns.push(point);
      if (letter === 'O') map.boxes.push(point);
      if (letter === 'S' || letter === 'B') map.center = point;
      if (letter === 'g') map.goals[0].push(point);
      if (letter === 'G') map.goals[1].push(point);
      if (letter === 'v') map.safes[0] = point;
      if (letter === 'V') map.safes[1] = point;
    });
  });
  return map;
}
