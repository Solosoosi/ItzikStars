// Signs at the edge of the screen: that way to the ball, or to your partners. They only show
// while the thing itself is outside of the picture.

import { el } from '../ui/dom.ts';
import type { Screen, Stage } from './stage.ts';

/** Free space for the score, the buttons and the thumbs, in pixels. */
const EDGE = { side: 30, top: 74, bottom: 34 };
/** Far away spots can be behind the camera. The way to them is the same from here, in tiles. */
const NEAR = 6;

interface Pointer {
  node: HTMLElement;
  shown: boolean;
}

export class Pointers {
  readonly layer = el('div', { class: 'pointers', attrs: { 'aria-hidden': 'true' } });
  private readonly stage: Stage;
  private readonly screen: Screen;
  private readonly all = new Map<string, Pointer>();

  constructor(stage: Stage, screen: Screen) {
    this.stage = stage;
    this.screen = screen;
  }

  /** `from` is where you look at, `to` the thing. Without `to` the sign disappears. */
  point(name: string, from: { x: number; y: number }, to: { x: number; y: number } | null, picture: () => HTMLElement): void {
    let pointer = this.all.get(name);
    const spot = to && this.edge(from, to);
    if (!spot) {
      if (pointer?.shown) pointer.node.hidden = !(pointer.shown = false);
      return;
    }
    if (!pointer) {
      const node = el('div', { class: `pointer ${name.split(' ')[0]}` }, el('i'), picture());
      this.layer.append(node);
      this.all.set(name, (pointer = { node, shown: true }));
    }
    if (!pointer.shown) pointer.node.hidden = !(pointer.shown = true);
    pointer.node.style.transform = `translate3d(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px, 0)`;
    pointer.node.style.setProperty('--turn', `${spot.turn.toFixed(2)}rad`);
  }

  /** Where the line to it leaves the screen, or nothing when you can see it anyway. */
  private edge(from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number; turn: number } | null {
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const away = Math.hypot(dx, dy);
    if (away < 1) return null;
    if (away < NEAR * 2.5) {
      const at = this.stage.toScreen(to.x, 0.6, to.y);
      if (this.stage.isInside(at, 4)) return null;
    }
    const start = this.stage.toScreen(from.x, 0.6, from.y);
    const near = this.stage.toScreen(from.x + (dx / away) * NEAR, 0.6, from.y + (dy / away) * NEAR);
    const [wx, wy] = [near.x - start.x, near.y - start.y];
    const { width, height } = this.screen;
    const [cx, cy] = [width / 2, height / 2];
    const reach = Math.min(
      (wx > 0 ? width - EDGE.side - cx : cx - EDGE.side) / Math.max(0.01, Math.abs(wx)),
      (wy > 0 ? height - EDGE.bottom - cy : cy - EDGE.top) / Math.max(0.01, Math.abs(wy)),
    );
    return { x: cx + wx * reach, y: cy + wy * reach, turn: Math.atan2(wy, wx) };
  }
}
