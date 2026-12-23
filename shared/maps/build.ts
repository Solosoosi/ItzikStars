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
  K: Tile.Box,
  k: Tile.Box,
  _: Tile.Ice,
  '^': Tile.Floor,
  v: Tile.Floor,
  '<': Tile.Floor,
  '>': Tile.Floor,
  T: Tile.Floor,
  U: Tile.Floor,
  W: Tile.Floor,
  '-': Tile.Floor,
  '|': Tile.Floor,
};

/** Which way a jump pad throws. */
const PADS: Record<string, [number, number]> = { '^': [0, -1], v: [0, 1], '<': [-1, 0], '>': [1, 0] };

const change = (row: string, letters: Record<string, string>): string => [...row].map((letter) => letters[letter] ?? letter).join('');
/** The row in a mirror that stands next to it. */
export const reverse = (row: string): string => change([...row].reverse().join(''), { '<': '>', '>': '<' });
/** Upside down. */
export const flip = (row: string): string => change(row, { '^': 'v', v: '^' });

/** What a letter becomes on the other team's side. */
export const swapSides = (row: string): string => change(row, { '1': '2', '2': '1', G: 'g', g: 'G', K: 'k', k: 'K' });

function mirrorRows(source: MapSource): string[] {
  const { rows } = source;
  if (source.mirror === 'none') return rows;
  if (source.mirror === 'turn') {
    const bottom = rows
      .slice(0, -1)
      .reverse()
      .map((row) => swapSides(flip(reverse(row))));
    return [...rows, ...bottom];
  }
  const top = rows.map((row) => row + reverse(row));
  return [...top, ...[...top].reverse().map(flip)];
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
    if (swapSides(flip(reverse(middle))) !== middle) fail('the last row is the middle of the map, so it must read the same from both ends');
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
    pads: [],
    portals: [],
    rails: [],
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
      if (letter === 'k') map.safes[0] = point;
      if (letter === 'K') map.safes[1] = point;
      if (letter in PADS) map.pads.push({ ...point, dx: PADS[letter][0], dy: PADS[letter][1] });
      if (/[TUW]/.test(letter)) map.portals.push({ ...point, to: -1, pair: 'TUW'.indexOf(letter) });
    });
  });
  connectPortals(map, fail);
  // Rails go through the whole map. Those in the middle are the same for both teams, so there the train takes turns.
  const lay = (lines: string[], letter: string, across: boolean) => {
    lines.forEach((line, i) => {
      if (!line.includes(letter)) return;
      if ([...line].some((l) => l !== letter && l !== '-' && l !== '|')) fail(`rails (${letter}) have to go from one side to the other`);
      const middle = lines.length / 2;
      map.rails.push({ across, at: i + 0.5, way: i + 0.5 === middle ? 0 : i + 0.5 < middle ? 1 : -1 });
    });
  };
  lay(rows, '-', true);
  lay([...rows[0]].map((_, x) => rows.map((row) => row[x]).join('')), '|', false);
  return map;
}

/** Every teleporter leads to the farthest one with the same letter, and that one leads back. */
function connectPortals({ portals }: GameMap, fail: (problem: string) => never): void {
  for (const portal of portals) {
    let farthest = 0;
    portals.forEach((other, i) => {
      const away = Math.hypot(other.x - portal.x, other.y - portal.y);
      if (other.pair !== portal.pair || away <= farthest) return;
      farthest = away;
      portal.to = i;
    });
  }
  portals.forEach(({ to }, i) => {
    if (portals[to]?.to !== i) fail('every teleporter (T, U or W) needs exactly one partner with the same letter that is the farthest away');
  });
}
