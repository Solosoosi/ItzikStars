// The map maker. You pick something and paint with one finger. Two fingers move and zoom.
// Only a part of the map is yours to draw. The rest is a copy, so both sides are fair.

import { boardFor, closedIn, type Drawing, fillClosedIn, isMovable, isPiece, letterAt, MAX_MAP_NAME, movePiece, paint, partOf, THEME_IDS, wholeOf } from '../../../shared/maps/drawn.ts';
import { buildMap } from '../../../shared/maps/build.ts';
import type { ThemeId } from '../../../shared/maps/types.ts';
import { cleanText } from '../../../shared/text.ts';
import type { App } from '../app.ts';
import { keepDrawing, mapOfDrawing } from '../drawings.ts';
import { t, type Text } from '../lang/index.ts';
import { THEMES } from '../view/themes.ts';
import { el, icon } from './dom.ts';
import { button, iconButton, mapPicture, onEnter, windowBox } from './parts.ts';

interface Tool {
  /** Tapping the tool again changes to the next one. */
  letters: string;
  name: Text;
  tip: Text;
  /** Only in Last One Standing. */
  alone?: true;
}

const TOOLS: Tool[] = [
  { letters: '#', name: 'Wall', tip: 'Some supers break it' },
  { letters: '=', name: 'Crate', tip: 'A wall made of wood' },
  { letters: 'X', name: 'Hard wall', tip: 'Nothing breaks it' },
  { letters: '*', name: 'Bush', tip: 'To hide in' },
  { letters: '~', name: 'Water', tip: 'Shots fly over it' },
  { letters: '_', name: 'Ice', tip: 'You slide on it' },
  { letters: '^>v<', name: 'Jump pad', tip: 'Tap again to turn it' },
  { letters: 'TUW', name: 'Teleporter', tip: 'Tap again for another color' },
  { letters: '-|', name: 'Train', tip: 'Tap again to turn it' },
  { letters: 'O', name: 'Power box', tip: 'Break it and get stronger', alone: true },
  { letters: '.', name: 'Eraser', tip: 'Takes things away' },
];

const STEPS = 80;

/** What you are drawing. It stays while you try the map in a match. */
interface Desk {
  id: string;
  drawing: Drawing;
  past: Drawing[];
  future: Drawing[];
  tool: Tool;
  /** The chosen letter of every tool. */
  letters: Map<Tool, string>;
  whole: boolean;
}
let desk: Desk | null = null;

/** A small picture of what a tool paints. */
function sample(letter: string, theme: ThemeId): HTMLElement {
  // Teleporters need a partner, and rails go all the way. The tile above is there because walls stick out.
  const row = 'TUW'.includes(letter) ? `${letter}...${letter}` : letter;
  const rows = [letter === '|' ? '|' : '.'.repeat(row.length), row];
  const picture = mapPicture(buildMap({ id: 'sample', name: '', theme, modes: [], mirror: 'none', rows }), 40);
  const canvas = el('canvas', { attrs: { width: 40, height: 52, 'aria-hidden': 'true' } });
  canvas.getContext('2d')?.drawImage(picture, 0, -28);
  return canvas;
}

export function drawScreen(app: App): HTMLElement {
  const start = app.drawing;
  const board = start && boardFor(start.mode);
  if (!start || !board) return el('main');
  if (desk?.id !== start.id) desk = { id: start.id, drawing: start, past: [], future: [], tool: TOOLS[0], letters: new Map(TOOLS.map((tool) => [tool, tool.letters[0]])), whole: false };
  const now = desk;
  const { mode } = start;
  const { width, height } = wholeOf(board);

  // ------------------------------------------------------------- the picture

  const unit = Math.min(40, Math.floor(Math.sqrt(1_600_000 / (width * height))));
  const canvas = el('canvas', { attrs: { width: width * unit, height: height * unit } });
  const field = el('div', { class: 'field-view', attrs: { role: 'application', 'aria-label': t('Map') } }, canvas);
  /** Where the map is in the window, and how big a tile is, in pixels. */
  const view = { x: 0, y: 0, tile: 10 };
  /** Somebody zoomed, so the size stays as they like it. */
  let zoomed = false;
  let stuck = new Set<number>();
  let under: { x: number; y: number } | null = null;

  const place = () => {
    const { clientWidth: w, clientHeight: h } = field;
    // At least the middle of the window shows some map.
    view.x = Math.min(w / 2, Math.max(w / 2 - width * view.tile, view.x));
    view.y = Math.min(h / 2, Math.max(h / 2 - height * view.tile, view.y));
    canvas.style.width = `${width * unit}px`;
    canvas.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.tile / unit})`;
  };
  const fit = () => {
    const { clientWidth: w, clientHeight: h } = field;
    if (!w || !h) return;
    const [seenX, seenY] = now.whole ? [width, height] : board.mirror === 'turn' ? [width, board.tall] : [board.wide, board.tall];
    const edge = 6;
    view.tile = Math.min((w - edge * 2) / seenX, (h - edge * 2) / seenY);
    view.x = (w - seenX * view.tile) / 2;
    // A tall window shows some of the other half, too.
    view.y = Math.max(edge, (h - Math.max(seenY, Math.min(height, (h - edge * 2) / view.tile)) * view.tile) / 2);
    zoomed = false;
    place();
  };
  new ResizeObserver(() => (zoomed ? place() : fit())).observe(field);

  let picture: HTMLCanvasElement | null = null;
  const show = () => {
    const pen = canvas.getContext('2d');
    if (!pen || !picture) return;
    pen.drawImage(picture, 0, 0);
    // The copy is a little darker.
    pen.fillStyle = 'rgb(20 16 60 / 0.2)';
    if (board.mirror === 'turn') pen.fillRect(0, board.tall * unit, width * unit, (height - board.tall) * unit);
    else {
      pen.fillRect(board.wide * unit, 0, board.wide * unit, height * unit);
      pen.fillRect(0, board.tall * unit, board.wide * unit, board.tall * unit);
    }
    pen.fillStyle = 'rgb(255 40 60 / 0.55)';
    for (const tile of stuck) pen.fillRect((tile % width) * unit, Math.floor(tile / width) * unit, unit, unit);
    if (!under) return;
    pen.strokeStyle = '#fff';
    pen.lineWidth = unit * 0.12;
    pen.strokeRect(under.x * unit, under.y * unit, unit, unit);
  };
  let waiting = 0;
  const redraw = (fresh = true) => {
    if (fresh) picture = null;
    cancelAnimationFrame(waiting);
    waiting = requestAnimationFrame(() => {
      picture ??= mapPicture(mapOfDrawing(now.drawing), unit);
      show();
    });
  };

  // ------------------------------------------------------------- what you do

  const undo = iconButton('undo', t('Undo'), () => travel(now.past, now.future), 'turns');
  const redo = iconButton('undo', t('Redo'), () => travel(now.future, now.past), 'turns again');
  const tip = el('p', { class: 'tool-tip', attrs: { 'aria-live': 'polite' } });
  const say = (title: string, words: string) => tip.replaceChildren(el('b', { text: title }), ' ', words);
  const sayTool = () => say(t(now.tool.name), t(now.tool.tip));

  const changed = () => {
    undo.disabled = now.past.length === 0;
    redo.disabled = now.future.length === 0;
    stuck = new Set();
    app.drawing = now.drawing;
    redraw();
  };
  /** One more step in the book. It is saved right away, so nothing gets lost. */
  const commit = (before: Drawing) => {
    if (now.drawing === before) return;
    now.past.push(before);
    if (now.past.length > STEPS) now.past.shift();
    now.future.length = 0;
    keepDrawing(now.drawing);
    changed();
  };
  const travel = (from: Drawing[], to: Drawing[]) => {
    const step = from.pop();
    if (!step) return;
    to.push(now.drawing);
    now.drawing = step;
    keepDrawing(step);
    nameInput.value = step.name;
    fillThemes();
    fillTools();
    changed();
  };
  const setRows = (rows: string[]): boolean => {
    if (rows === now.drawing.rows) return false;
    now.drawing = { ...now.drawing, rows };
    redraw();
    return true;
  };

  // ------------------------------------------------------------- fingers

  const fingers = new Map<number, { x: number; y: number }>();
  let stroke: { before: Drawing; from: { x: number; y: number }; letter: string; piece: boolean; tap: boolean; same: boolean } | null = null;
  /** Two fingers, or the right button of a mouse. */
  let pinch: { far: number; x: number; y: number } | null = null;

  const tileAt = ({ x, y }: { x: number; y: number }) => {
    const box = field.getBoundingClientRect();
    return { x: Math.floor((x - box.left - view.x) / view.tile), y: Math.floor((y - box.top - view.y) / view.tile) };
  };
  const isOn = ({ x, y }: { x: number; y: number }) => x >= 0 && y >= 0 && x < width && y < height;
  const spread = () => {
    const [a, b = a] = [...fingers.values()];
    return { far: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  const zoom = (by: number, x: number, y: number) => {
    const box = field.getBoundingClientRect();
    const tile = Math.min(90, Math.max(5, view.tile * by));
    const [px, py] = [x - box.left, y - box.top];
    view.x = px - ((px - view.x) * tile) / view.tile;
    view.y = py - ((py - view.y) * tile) / view.tile;
    view.tile = tile;
    zoomed = true;
  };
  /** Paints every tile between two places, so a quick finger leaves no holes. */
  const paintTo = (to: { x: number; y: number }) => {
    if (!stroke) return;
    const { from } = stroke;
    const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), 1);
    let { rows } = now.drawing;
    let refused = false;
    for (let i = 0; i <= steps; i++) {
      const [x, y] = [Math.round(from.x + ((to.x - from.x) * i) / steps), Math.round(from.y + ((to.y - from.y) * i) / steps)];
      if (!isOn({ x, y })) continue;
      const next = paint(mode, rows, x, y, stroke.letter);
      refused ||= next === rows && letterAt(board, rows, x, y) !== stroke.letter;
      rows = next;
    }
    if (!setRows(rows) && refused) say(t('Not here!'), t('Something else needs this place'));
    stroke.from = to;
  };

  field.addEventListener('contextmenu', (e) => e.preventDefault());
  field.addEventListener('pointerdown', (e) => {
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    field.setPointerCapture(e.pointerId);
    if (fingers.size > 1 || e.button > 0) {
      // That was no stroke, but the first of two fingers.
      if (stroke) now.drawing = stroke.before;
      stroke = null;
      under = null;
      pinch = spread();
      redraw();
      return;
    }
    const at = tileAt({ x: e.clientX, y: e.clientY });
    if (!isOn(at)) return;
    const letter = now.letters.get(now.tool) ?? '.';
    const spot = partOf(board, at.x, at.y, '.');
    const there = now.drawing.rows[spot.y][spot.x];
    stroke = { before: now.drawing, from: at, letter, piece: isMovable(there), tap: true, same: letterAt(board, now.drawing.rows, at.x, at.y) === letter };
    under = at;
    if (stroke.piece) say(t('Pull it'), t('This has to be on the map, but you can move it'));
    else if (isPiece(there)) say(t('Not here!'), t('This always stays in its place'));
    else {
      sayTool();
      if (!stroke.same) paintTo(at);
    }
    redraw(false);
  });
  field.addEventListener('pointermove', (e) => {
    const finger = fingers.get(e.pointerId);
    if (!finger) {
      // A mouse shows where it would paint.
      if (e.pointerType !== 'mouse') return;
      const at = tileAt({ x: e.clientX, y: e.clientY });
      if (at.x === under?.x && at.y === under?.y) return;
      under = isOn(at) ? at : null;
      return redraw(false);
    }
    [finger.x, finger.y] = [e.clientX, e.clientY];
    if (pinch) {
      const next = spread();
      if (pinch.far > 0 && next.far > 0) zoom(next.far / pinch.far, next.x, next.y);
      view.x += next.x - pinch.x;
      view.y += next.y - pinch.y;
      zoomed = true;
      pinch = next;
      return place();
    }
    if (!stroke) return;
    const at = tileAt(finger);
    if (at.x === stroke.from.x && at.y === stroke.from.y) return;
    stroke.tap = false;
    under = isOn(at) ? at : null;
    if (!stroke.piece) paintTo(at);
    else if (isOn(at)) {
      const { rows } = now.drawing;
      if (setRows(movePiece(mode, rows, stroke.from.x, stroke.from.y, at.x, at.y))) stroke.from = at;
      else say(t('Not here!'), t('Something else needs this place'));
    }
    redraw(false);
  });
  const lift = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    if (pinch) {
      // One finger left: it does not paint until it comes down again.
      pinch = fingers.size ? spread() : null;
      return;
    }
    if (!stroke) return;
    // A tap on something that is already there takes it away.
    if (stroke.tap && stroke.same && !stroke.piece && stroke.letter !== '.') setRows(paint(mode, now.drawing.rows, stroke.from.x, stroke.from.y, '.'));
    const { before } = stroke;
    stroke = null;
    if (e.pointerType !== 'mouse') under = null;
    if (now.drawing !== before) app.click('pick');
    commit(before);
    redraw(false);
  };
  field.addEventListener('pointerup', lift);
  field.addEventListener('pointercancel', lift);
  field.addEventListener('pointerleave', () => {
    if (fingers.size || !under) return;
    under = null;
    redraw(false);
  });
  field.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY);
      place();
    },
    { passive: false },
  );

  // ------------------------------------------------------------- buttons

  const rack = el('div', { class: 'rack', attrs: { role: 'group', 'aria-label': t('What to draw') } });
  const fillTools = () =>
    rack.replaceChildren(
      ...TOOLS.filter((tool) => !tool.alone || 'P' in board.needs).map((tool) =>
        el(
          'button',
          {
            class: 'tool',
            attrs: { 'aria-pressed': String(tool === now.tool), 'aria-label': t(tool.name), title: t(tool.name) },
            tap: () => {
              const { letters } = tool;
              const letter = now.letters.get(tool) ?? letters[0];
              if (tool === now.tool) now.letters.set(tool, letters[(letters.indexOf(letter) + 1) % letters.length]);
              now.tool = tool;
              app.click('pick');
              sayTool();
              fillTools();
            },
          },
          tool.letters === '.' ? icon('eraser') : sample(now.letters.get(tool) ?? tool.letters[0], now.drawing.theme),
          tool.letters.length > 1 && el('i', { class: 'more' }, icon('turn')),
        ),
      ),
    );

  const themes = el('div', { class: 'looks', attrs: { role: 'group', 'aria-label': t('Colors') } });
  const fillThemes = () =>
    themes.replaceChildren(
      ...THEME_IDS.map((id) => {
        const { ground, wall, bush } = THEMES[id];
        return el('button', {
          vars: { ground: ground[0], wall: wall.top, bush: bush[1] },
          attrs: { 'aria-pressed': String(id === now.drawing.theme), 'aria-label': `${t('Colors')} ${THEME_IDS.indexOf(id) + 1}` },
          tap: () => {
            if (id === now.drawing.theme) return;
            const before = now.drawing;
            now.drawing = { ...before, theme: id };
            app.click('pick');
            fillThemes();
            fillTools();
            commit(before);
          },
        });
      }),
    );

  const nameInput = el('input', {
    class: 'map-title',
    attrs: { type: 'text', value: now.drawing.name, maxlength: MAX_MAP_NAME, dir: 'auto', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': t('Name of the map') },
  });
  nameInput.addEventListener('change', () => {
    const before = now.drawing;
    const name = cleanText(nameInput.value, MAX_MAP_NAME) || before.name;
    nameInput.value = name;
    if (name === before.name) return;
    now.drawing = { ...before, name };
    commit(before);
  });
  onEnter(nameInput, () => {});

  const whole = iconButton(now.whole ? 'shrink' : 'expand', t('Whole map'), () => {
    now.whole = !now.whole;
    whole.replaceChildren(icon(now.whole ? 'shrink' : 'expand'));
    fit();
  });

  /** Goes on only when nobody can get stuck. */
  const check = (then: () => void) => {
    const holes = closedIn(mapOfDrawing(now.drawing));
    if (holes.length === 0) {
      keepDrawing(now.drawing);
      return then();
    }
    stuck = new Set(holes);
    now.whole = true;
    whole.replaceChildren(icon('shrink'));
    fit();
    redraw(false);
    app.open(
      windowBox(
        app,
        t('Somebody would be stuck'),
        el('p', { text: t('There is no way out of the red places. Open them, or fill them with walls.') }),
        el(
          'div',
          { class: 'row' },
          button(t('Draw on'), { icon: 'pencil', tap: () => app.closeWindow() }),
          button(t('Fill them'), {
            icon: 'check',
            look: 'sun',
            tap: () => {
              app.closeWindow();
              const before = now.drawing;
              setRows(fillClosedIn(before));
              commit(before);
            },
          }),
        ),
      ),
    );
  };

  fillTools();
  fillThemes();
  changed();
  if (now.past.length) sayTool();
  else say(t('Start drawing!'), t('The other side is copied by itself, so it is fair.'));

  return el(
    'main',
    { class: 'drawing' },
    el('header', { class: 'bar' }, iconButton('back', t('Back'), () => app.leaveDrawing(), 'flip'), undo, redo, whole),
    el('section', { class: 'about-map' }, nameInput, themes),
    field,
    tip,
    rack,
    el(
      'footer',
      {},
      button(t('Try'), { icon: 'target', look: 'ink', tap: () => check(() => app.tryDrawing(now.drawing)) }),
      button(t('Done'), { icon: 'check', look: 'sun', big: true, tap: () => check(() => app.finishDrawing(now.drawing)) }),
    ),
  );
}
