// Names, health bars and damage numbers. They are normal page elements that
// follow the 3D characters around, so text stays sharp on every screen.

import { findGear } from '../../../shared/gears.ts';
import { CALM, el, icon, nameOf } from '../ui/dom.ts';
import type { Stage } from './stage.ts';

/** What a whole blue shield holds. */
const FULL_SHIELD = findGear('shield')?.perk.shield?.hp ?? 1;

/** More attacks than this are shown as one long bar instead of a slot for each. */
const MOST_SLOTS = 8;

export type Relation = 'me' | 'mate' | 'enemy';

/** Changes the page only when something is different from last time. */
class Watched<T> {
  private last: T | undefined;
  private readonly write: (value: T) => void;
  constructor(write: (value: T) => void) {
    this.write = write;
  }
  set(value: T): void {
    if (value === this.last) return;
    this.last = value;
    this.write(value);
  }
}

export class Plate {
  readonly node: HTMLElement;
  private readonly bubble = el('div', { class: 'bubble', attrs: { dir: 'auto' } });
  /** When the bubble showed up. */
  private said = 0;
  private bubbleTimer = 0;
  private readonly shown: Watched<boolean>;
  private readonly health: Watched<number>;
  private readonly share: Watched<number>;
  private readonly shield: Watched<number>;
  private readonly stars: Watched<number>;
  private readonly power: Watched<number>;
  private readonly ammo: Watched<number> | null = null;
  private readonly bar: HTMLElement;
  private readonly slots: HTMLElement[] = [];
  /** The last health it showed, to notice a hit. */
  private hp = -1;

  /** `magazine`: how many attacks fit in. Only shown for yourself. */
  constructor(name: string | null, relation: Relation, magazine: number) {
    const fill = el('i', { class: 'fill' });
    const ghost = el('i', { class: 'ghost' });
    const number = el('b');
    const blue = el('i');
    const shield = el('div', { class: 'shield' }, blue);
    shield.hidden = true;
    const starCount = el('span');
    const powerCount = el('span');
    const starBadge = el('div', { class: 'badge stars' }, icon('star'), starCount);
    const powerBadge = el('div', { class: 'badge power' }, icon('power'), powerCount);
    starBadge.hidden = powerBadge.hidden = true;
    this.bar = el('div', { class: 'bar' }, ghost, fill, number);
    this.node = el(
      'div',
      { class: `plate ${relation}` },
      this.bubble,
      el('div', { class: 'badges' }, starBadge, powerBadge),
      name !== null && nameOf(name),
      shield,
      this.bar,
    );
    if (relation === 'me') {
      // So many small ones that nobody can count them become one long bar.
      const count = magazine > MOST_SLOTS ? 1 : magazine;
      const slots = Array.from({ length: count }, () => el('i'));
      this.slots = slots.map((slot) => el('span', {}, slot));
      this.node.append(el('div', { class: `ammo ${count > 4 ? 'many' : ''}` }, ...this.slots));
      this.ammo = new Watched((hundredths) => {
        slots.forEach((slot, i) => {
          const full = Math.max(0, Math.min(1, (hundredths / 100) * (count / magazine) - i));
          slot.style.transform = `scaleX(${full})`;
          const loaded = full >= 1 || (count === 1 && hundredths >= 100);
          // One more attack is ready: a little hop.
          if (loaded && slot.className !== 'full' && count > 1 && !CALM) this.slots[i].animate([{ transform: 'scale(1.18, 1.7)', filter: 'brightness(1.7)' }, { transform: 'none', filter: 'none' }], { duration: 230, easing: 'ease-out' });
          slot.className = loaded ? 'full' : '';
        });
      });
    }
    this.shown = new Watched((on) => {
      this.node.style.visibility = on ? 'visible' : 'hidden';
    });
    this.health = new Watched((hp) => {
      number.textContent = String(hp);
    });
    this.share = new Watched((share) => {
      fill.style.transform = ghost.style.transform = `scaleX(${share})`;
      this.node.classList.toggle('low', share < 0.35);
    });
    this.shield = new Watched((share) => {
      shield.hidden = share === 0;
      blue.style.transform = `scaleX(${share})`;
    });
    this.stars = new Watched((count) => {
      starBadge.hidden = count === 0;
      starCount.textContent = String(count);
    });
    this.power = new Watched((count) => {
      powerBadge.hidden = count === 0;
      powerCount.textContent = String(count);
    });
  }

  show(visible: boolean): void {
    this.shown.set(visible);
  }

  move(x: number, y: number): void {
    this.node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
  }

  set(facts: { hp: number; maxHp: number; shield?: number; stars?: number; power?: number; ammo?: number }): void {
    if (facts.hp < this.hp) this.shiver((this.hp - facts.hp) / facts.maxHp);
    this.hp = facts.hp;
    this.health.set(facts.hp);
    this.share.set(Math.round((facts.hp / facts.maxHp) * 200) / 200);
    this.shield.set(Math.ceil(((facts.shield ?? 0) / FULL_SHIELD) * 40) / 40);
    this.stars.set(facts.stars ?? 0);
    this.power.set(facts.power ?? 0);
    if (facts.ammo !== undefined) this.ammo?.set(Math.floor(facts.ammo * 20) * 5);
  }

  /** The bar shakes when health goes away, more for more of it. */
  private shiver(share: number): void {
    if (CALM) return;
    const far = Math.min(0.32, 0.08 + share * 0.9);
    const at = (x: number, y: number, size = 1) => ({ transform: `translate(${x * far}em, ${y * far}em) scale(${size})` });
    this.bar.animate([at(0, 0, 1 + far * 0.5), at(-1, 0.4, 1 + far * 0.4), at(0.8, -0.4, 1 + far * 0.2), at(-0.4, 0.2), at(0, 0)], { duration: 220, easing: 'ease-out' });
  }

  /** Nothing is loaded yet. */
  refuse(): void {
    for (const slot of this.slots) slot.animate([{ transform: 'none', borderColor: '#ff4d4d', background: '#ff4d4d' }, { transform: 'translateX(-2px)' }, { transform: 'translateX(2px)' }, { transform: 'none' }], { duration: 200 });
  }

  /** Yells a few words. False when they still hang in the air. */
  shout(words: string): boolean {
    // Somebody who yells the same thing again and again keeps their bubble.
    if (this.bubble.classList.contains('talking') && this.bubble.textContent === words && performance.now() - this.said < 1500) return false;
    this.say(words, true);
    return true;
  }

  /** Shows an emoji above the head for a moment. */
  say(emoji: string, loud = false): void {
    this.said = performance.now();
    this.bubble.textContent = emoji;
    this.bubble.classList.toggle('loud', loud);
    this.bubble.classList.remove('talking');
    // Reading the size makes the browser start the animation again.
    void this.bubble.offsetWidth;
    this.bubble.classList.add('talking');
    clearTimeout(this.bubbleTimer);
    this.bubbleTimer = window.setTimeout(() => this.bubble.classList.remove('talking'), 2200);
  }

  remove(): void {
    clearTimeout(this.bubbleTimer);
    this.node.remove();
  }
}

export type NumberKind = 'dealt' | 'taken' | 'heal' | 'super';

interface Popped {
  node: HTMLElement;
  x: number;
  y: number;
  left: number;
  /** What it counts, when it can still grow. */
  sum?: { id: number; kind: NumberKind; amount: number };
}

/** Hits this close after each other, in seconds, are counted together. */
const QUICK = 0.32;
/** Damage from here on is shown big and yellow. */
const BIG = 2000;
/** How big a number is, from small hits to big ones. */
const sizeOf = (amount: number): number => 0.82 + Math.min(0.4, amount / 3500);

/** Everything that floats above the arena. */
export class Plates {
  readonly layer = el('div', { class: 'plates' });
  private readonly stage: Stage;
  private popped: Popped[] = [];

  constructor(stage: Stage) {
    this.stage = stage;
  }

  add(name: string | null, relation: Relation, magazine = 0): Plate {
    const plate = new Plate(name, relation, magazine);
    this.layer.append(plate.node);
    return plate;
  }

  /** Puts a plate above a spot in the arena. */
  place(plate: Plate, x: number, height: number, y: number): void {
    const at = this.stage.toScreen(x, height, y);
    plate.move(at.x, at.y);
  }

  /** The same for one of many plates that stand still: those outside the screen cost nothing. */
  placeFixed(plate: Plate, x: number, height: number, y: number): void {
    const at = this.stage.toScreen(x, height, y);
    const inside = this.stage.isInside(at, 60);
    plate.show(inside);
    if (inside) plate.move(at.x, at.y);
  }

  /** `size`: 1 is normal, more damage is bigger. */
  number(x: number, y: number, text: string, kind: NumberKind, size = 1): void {
    if (this.popped.length > 24) return;
    const node = el('div', { class: `number ${kind}` }, el('span', { text }));
    if (size !== 1) node.style.setProperty('--size', size.toFixed(2));
    node.style.setProperty('--drift', `${Math.round(Math.random() * 40 - 20)}px`);
    this.layer.append(node);
    this.popped.push({ node, x: x + Math.random() * 0.4 - 0.2, y, left: 0.8 });
  }

  /** Damage or healing of somebody. Many small hits in a row add up in one number, instead of a pile of them. */
  count(id: number, x: number, y: number, amount: number, kind: 'dealt' | 'taken' | 'heal'): void {
    const sign = kind === 'taken' ? '-' : kind === 'heal' ? '+' : '';
    const last = this.popped.find((n) => n.sum?.id === id && n.sum.kind === kind && n.left > 0.8 - QUICK);
    if (!last?.sum) {
      this.number(x, y, sign + amount, kind === 'dealt' && amount >= BIG ? 'super' : kind, sizeOf(amount));
      const added = this.popped.at(-1);
      if (added) added.sum = { id, kind, amount };
      return;
    }
    last.sum.amount += amount;
    last.left = 0.8;
    const span = el('span', { text: sign + last.sum.amount, class: 'more' });
    last.node.replaceChildren(span);
    last.node.style.setProperty('--size', sizeOf(last.sum.amount).toFixed(2));
    if (kind === 'dealt' && last.sum.amount >= BIG) last.node.className = 'number super';
  }

  update(dt: number): void {
    this.popped = this.popped.filter((n) => {
      n.left -= dt;
      if (n.left <= 0) {
        n.node.remove();
        return false;
      }
      const at = this.stage.toScreen(n.x, 1.8, n.y);
      n.node.style.transform = `translate3d(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px, 0)`;
      return true;
    });
  }

  dispose(): void {
    this.layer.remove();
    this.popped = [];
  }
}
