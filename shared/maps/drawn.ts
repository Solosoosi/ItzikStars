// Maps that players draw themselves in the game. The screen where they draw and the room where
// they play use the same rules, so nobody can send a map that breaks a match.
//
// You draw a part of the map, and the game copies the rest, like for all other maps. The letters
// are the same, too (see `types.ts`). Some of them always have to be there, for example the
// places where the teams start. You can move them, but you can't take them away.

import { BODY_RADIUS } from '../config.ts';
import type { ModeId } from '../modes/types.ts';
import { blocksWalking, Grid } from '../sim/grid.ts';
import { connect } from '../sim/machines.ts';
import { distancesTo } from '../sim/paths.ts';
import { cleanText } from '../text.ts';
import { buildMap, flip, reverse, swapSides } from './build.ts';
import type { GameMap, MapSource, ThemeId } from './types.ts';

/** A map that somebody drew. Small enough to send along with everything else. */
export interface Drawing {
  /** Starts with `own-`. */
  id: string;
  name: string;
  theme: ThemeId;
  mode: ModeId;
  /** Only the part that people draw. */
  rows: string[];
}

export interface Board {
  /** Size of the part that people draw, in tiles. */
  wide: number;
  tall: number;
  /** 'turn': the upper half with the row in the middle. 'quarter': one of four corners. */
  mirror: 'turn' | 'quarter';
  /** What has to be there, and how often. */
  needs: Record<string, number>;
}

const half = (wide: number, tall: number, needs: Record<string, number>): Board => ({ wide, tall, mirror: 'turn', needs: { '2': 5, ...needs } });
const corner = (size: number, starts: number): Board => ({ wide: size, tall: size, mirror: 'quarter', needs: { P: starts } });

const BOARDS: Partial<Record<ModeId, Board>> = {
  safe: half(21, 17, { K: 1 }),
  hill: half(21, 17, {}),
  starGrab: half(21, 17, { S: 1 }),
  football: half(21, 17, { B: 1, G: 5 }),
  knockout: half(21, 17, {}),
  starGrab5: half(27, 21, { S: 1 }),
  football5: half(27, 18, { B: 1, G: 7 }),
  knockout5: half(27, 21, {}),
  showdown: corner(20, 4),
  duos: corner(20, 4),
  trios: corner(27, 3),
};

export const boardFor = (mode: ModeId): Board | undefined => BOARDS[mode];

export const THEME_IDS: ThemeId[] = ['desert', 'park', 'night', 'snow', 'beach', 'mall'];
export const MAX_MAP_NAME = 16;

/** The letters that people paint with. Boxes only make sense in Last One Standing. */
const PAINT = '.#=X*~_^v<>TUW-|O';
/** The letters that have to stay on the map. */
const PIECES = '2PSBGK';
/** Nobody walks over these. */
const BLOCKS = '#=X~O';
/** The same map works for both of them. */
const TOGETHER: ModeId[] = ['showdown', 'duos'];

/** On the whole map. */
const MOST = { boxes: 48, pads: 40, portals: 12, rails: 4 };

export const isPiece = (letter: string): boolean => PIECES.includes(letter);
/** These you can pull to another place. The others always stand in the middle, or are the goal. */
export const isMovable = (letter: string): boolean => '2PK'.includes(letter);
const isRail = (letter: string): boolean => letter === '-' || letter === '|';

/** The size of the whole map. */
export const wholeOf = ({ wide, tall, mirror }: Board): { width: number; height: number } =>
  mirror === 'turn' ? { width: wide, height: tall * 2 - 1 } : { width: wide * 2, height: tall * 2 };

/** Where something on the whole map stands in the drawn part, and which letter it has there. The other way around, too. */
export function partOf(board: Board, x: number, y: number, letter: string): { x: number; y: number; letter: string } {
  const { width, height } = wholeOf(board);
  if (board.mirror === 'turn') return y < board.tall ? { x, y, letter } : { x: width - 1 - x, y: height - 1 - y, letter: swapSides(flip(reverse(letter))) };
  const [right, low] = [x >= board.wide, y >= board.tall];
  if (right) letter = reverse(letter);
  if (low) letter = flip(letter);
  return { x: right ? width - 1 - x : x, y: low ? height - 1 - y : y, letter };
}

/** What stands somewhere on the whole map. */
export function letterAt(board: Board, rows: string[], x: number, y: number): string {
  const spot = partOf(board, x, y, '.');
  return partOf(board, x, y, rows[spot.y][spot.x]).letter;
}

/** Close to a safe or the star fountain, and in the circle of King of the Hill, there is nothing in the way. */
function staysFree(mode: ModeId, rows: string[], x: number, y: number, letter: string): boolean {
  const { mirror, tall, wide } = BOARDS[mode] as Board;
  const next = (piece: string, far: number) => rows.some((row, r) => Math.abs(r - y) <= far && [...row].some((l, c) => l === piece && Math.abs(c - x) <= far));
  if (next('K', 1)) return letter !== '*' && letter !== '_' && letter !== '.';
  if (!BLOCKS.includes(letter)) return false;
  if (mode === 'hill') return Math.hypot(x - (wide - 1) / 2, y - (tall - 1)) <= 3.1;
  // The middle row is next to its own copy.
  return mirror === 'turn' && next('S', 1);
}

const put = (row: string, x: number, letter: string): string => row.slice(0, x) + letter + row.slice(x + 1);

/** Takes a train away: half rails make no sense. */
function withoutRail(board: Board, rows: string[], x: number, y: number): string[] {
  const down = (column: number) => rows.some((row) => row[column] === '|');
  const across = (row: number) => rows[row].includes('-');
  // Where two rails cross both of them go.
  const [goesAcross, goesDown] = [across(y), down(x)];
  let next = rows;
  if (goesAcross) next = next.map((row, r) => (r === y ? [...row].map((l, c) => (down(c) ? '|' : isRail(l) ? '.' : l)).join('') : row));
  if (goesDown) {
    for (const column of board.mirror === 'turn' ? [x, board.wide - 1 - x] : [x]) next = next.map((row, r) => (row[column] === '|' ? put(row, column, across(r) && r !== y ? '-' : '.') : row));
  }
  return next;
}

/**
 * Puts a letter on a tile of the whole map and gives back the new drawing. The same rows come back
 * when that is not possible there. `-` and `|` lay rails from one side of the map to the other.
 */
export function paint(mode: ModeId, rows: string[], wholeX: number, wholeY: number, wanted: string): string[] {
  const board = BOARDS[mode] as Board;
  const { x, y, letter } = partOf(board, wholeX, wholeY, wanted);
  const now = rows[y]?.[x];
  if (now === undefined || now === letter || !PAINT.includes(letter)) return rows;
  if (letter === 'O' && !('P' in board.needs)) return rows;

  if (letter === '-') {
    if ([...rows[y]].some((l, c) => isPiece(l) || staysFree(mode, rows, c, y, letter))) return rows;
    return fits(mode, rows.map((row, r) => (r === y ? '-'.repeat(board.wide) : row)), rows);
  }
  if (letter === '|') {
    const columns = board.mirror === 'turn' ? [x, board.wide - 1 - x] : [x];
    if (rows.some((row, r) => columns.some((c) => isPiece(row[c]) || staysFree(mode, rows, c, r, letter)))) return rows;
    return fits(mode, rows.map((row) => columns.reduce((line, c) => put(line, c, '|'), row)), rows);
  }

  if (isPiece(now) || staysFree(mode, rows, x, y, letter)) return rows;
  let next = isRail(now) ? withoutRail(board, rows, x, y) : rows;
  // Every color of teleporters has one pair.
  if ('TUW'.includes(letter)) next = next.map((row) => row.replaceAll(letter, '.'));
  // The row in the middle is its own copy.
  if (board.mirror === 'turn' && y === board.tall - 1) {
    const other = board.wide - 1 - x;
    const copy = swapSides(flip(reverse(letter)));
    if (other === x && (copy !== letter || 'TUW'.includes(letter))) return rows;
    if (isPiece(next[y][other])) return rows;
    next = next.map((row, r) => (r === y ? put(row, other, copy) : row));
  }
  return fits(mode, next.map((row, r) => (r === y ? put(row, x, letter) : row)), rows);
}

/** Moves a starting place or a safe. The same rows come back when it can't go there. */
export function movePiece(mode: ModeId, rows: string[], fromX: number, fromY: number, toX: number, toY: number): string[] {
  const board = BOARDS[mode] as Board;
  const from = partOf(board, fromX, fromY, '.');
  const to = partOf(board, toX, toY, '.');
  const piece = rows[from.y]?.[from.x];
  const there = rows[to.y]?.[to.x];
  if (!piece || !there || !isMovable(piece) || isPiece(there) || isRail(there)) return rows;
  if (board.mirror === 'turn' && to.y === board.tall - 1) return rows;
  let next = rows.map((row, r) => (r === from.y ? put(row, from.x, '.') : row));
  if (staysFree(mode, next, to.x, to.y, '#')) return rows;
  if (piece === 'K') {
    if (to.x < 1 || to.y < 1 || to.x > board.wide - 2 || to.y > board.tall - 4) return rows;
    const close = (r: number, c: number) => Math.abs(r - to.y) <= 1 && Math.abs(c - to.x) <= 1;
    if (next.some((row, r) => [...row].some((l, c) => close(r, c) && (isRail(l) || isPiece(l))))) return rows;
    next = next.map((row, r) => [...row].map((l, c) => (close(r, c) && l !== '*' && l !== '_' ? '.' : l)).join(''));
  }
  return next.map((row, r) => (r === to.y ? put(row, to.x, piece) : row));
}

/** Not too many machines and boxes: every one of them costs something, on the server and on phones. */
function fits(mode: ModeId, next: string[], before: string[]): string[] {
  const map = tryToBuild({ id: 'own-draft', name: '', theme: 'desert', mode, rows: next });
  return map && !isTooMuch(map) ? next : before;
}

const isTooMuch = (map: GameMap): boolean =>
  map.boxes.length > MOST.boxes || map.pads.length > MOST.pads || map.portals.length > MOST.portals || map.rails.length > MOST.rails;

/** The map to play on. */
export function buildDrawing(drawing: Drawing): GameMap {
  const { id, name, theme, mode, rows } = drawing;
  const { mirror } = BOARDS[mode] as Board;
  return { ...buildMap({ id, name, theme, modes: TOGETHER.includes(mode) ? TOGETHER : [mode], mirror, rows }), drawn: drawing };
}

function tryToBuild(drawing: Drawing): GameMap | null {
  try {
    return buildDrawing(drawing);
  } catch {
    return null;
  }
}

/** The tiles where somebody would be stuck: there is no way out of there. */
export function closedIn(map: GameMap): number[] {
  const grid = new Grid(map.width, map.height, map.tiles);
  connect(grid, map);
  const [home] = [...map.teamSpawns[0], ...map.soloSpawns];
  if (!home) return [];
  const steps = distancesTo(grid, Math.floor(home.y) * map.width + Math.floor(home.x));
  return [...steps.keys()].filter((tile) => steps[tile] === Infinity && !blocksWalking(grid.tiles[tile]));
}

/** Fills all places where somebody would be stuck with walls. */
export function fillClosedIn(drawing: Drawing): string[] {
  const board = BOARDS[drawing.mode] as Board;
  const map = buildDrawing(drawing);
  let { rows } = drawing;
  for (const tile of closedIn(map)) rows = paint(drawing.mode, rows, tile % map.width, Math.floor(tile / map.width), '#');
  return rows.length === board.tall ? rows : drawing.rows;
}

/** Checks a drawing that somebody sent. Null when it is not one, or when nobody can play on it. */
export function readDrawing(raw: unknown): Drawing | null {
  const drawing = readDraft(raw);
  return drawing && closedIn(buildDrawing(drawing)).length === 0 ? drawing : null;
}

/** The same, but places without a way out are fine. For drawings that are not finished. */
export function readDraft(raw: unknown): Drawing | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { id, name, theme, mode, rows } = raw as Partial<Record<keyof Drawing, unknown>>;
  if (typeof id !== 'string' || !/^own-[a-z0-9]{4,20}$/.test(id)) return null;
  const look = THEME_IDS.find((known) => known === theme);
  const board = typeof mode === 'string' && Object.hasOwn(BOARDS, mode) ? BOARDS[mode as ModeId] : undefined;
  if (!look || !board || !Array.isArray(rows) || rows.length !== board.tall) return null;
  const letters = PAINT + Object.keys(board.needs).join('');
  if (!rows.every((row): row is string => typeof row === 'string' && row.length === board.wide && [...row].every((l) => letters.includes(l)))) return null;

  const all = rows.join('');
  const count = (letter: string) => all.split(letter).length - 1;
  if (Object.entries(board.needs).some(([letter, needed]) => count(letter) !== needed)) return null;
  // The ball and the stars come out in the middle, and the goal is at the very top.
  if (/[SB]/.test(all) && !/[SB]/.test(rows[board.tall - 1][(board.wide - 1) / 2])) return null;
  if (rows.slice(1).some((row) => row.includes('G'))) return null;
  if (count('O') > 0 && !('P' in board.needs)) return null;
  const drawing: Drawing = { id, name: cleanText(name, MAX_MAP_NAME) || 'Map', theme: look, mode: mode as ModeId, rows: [...rows] };
  if (rows.some((row, y) => [...row].some((letter, x) => !isPiece(letter) && staysFree(drawing.mode, rows, x, y, letter)))) return null;
  const map = tryToBuild(drawing);
  if (!map || isTooMuch(map)) return null;
  // Whoever starts somewhere has to fit there.
  const grid = new Grid(map.width, map.height, map.tiles);
  return [...map.teamSpawns.flat(), ...map.soloSpawns].every(({ x, y }) => grid.fits(x, y, BODY_RADIUS)) ? drawing : null;
}

/** Makes one of our own maps into a drawing, to change it. `bare` leaves only what has to be there. */
export function copyOf(source: MapSource, mode: ModeId, bare = false): string[] {
  const board = BOARDS[mode] as Board;
  const middle = 'S' in board.needs ? 'S' : 'B' in board.needs ? 'B' : null;
  let rows = source.rows.map((row, y) =>
    [...row]
      .map((letter, x) => {
        if (middle && y === board.tall - 1 && x === (board.wide - 1) / 2) return middle;
        if (letter in board.needs) return letter;
        // The line next to the goal is a wall.
        if (bare && !(letter === 'X' && y === 0)) return '.';
        return PAINT.includes(letter) ? letter : '.';
      })
      .join(''),
  );
  rows = rows.map((row, y) => [...row].map((letter, x) => (!isPiece(letter) && staysFree(mode, rows, x, y, letter) ? '.' : letter)).join(''));
  return rows;
}
