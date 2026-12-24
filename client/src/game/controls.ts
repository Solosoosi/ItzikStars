// Turns touches, keys and the mouse into "walk there" and "attack there".
//
//   Phone      left thumb walks, right thumb drags to aim and lets go to attack.
//              A quick tap aims by itself. Dragging back to the middle cancels.
//   Computer   WASD or arrows walk, the mouse aims, left click attacks,
//              right click or E is the super, F is the gadget, Space attacks
//              the closest enemy.

import type { GadgetLogo } from '../../../shared/brawlers/types.ts';
import { toDeg, wrapDeg } from '../../../shared/math.ts';
import type { Slot } from '../../../shared/sim/fighter.ts';
import { CALM, el, icon } from '../ui/dom.ts';
import { gadgetLogo } from '../ui/logos.ts';

/** How far a stick can be pulled, compared to its size. */
const PULL = 0.44;
/** Smaller movements than this share of the way do not count. For walking a little is enough. */
const DEAD = 0.22;
const DEAD_WALK = 0.12;
/** A walking thumb that slides further than this takes the stick along, so turning around never takes a long way back. */
const LEASH = 1.12;
/** For attacks that keep coming: a tap gives this many, and holding the button this long (in seconds) does not count as one. */
const TAP = 4;
const PATIENCE = 0.16;

export interface Aim {
  slot: Slot;
  /** Heading in the arena, in degrees. */
  angle: number;
  /** For sticks: how far it is pulled, 0 to 1. */
  share?: number;
  /** For the mouse: how far away the pointer is, in tiles. */
  tiles?: number;
}

export interface Request {
  slot: Slot;
  /** null means: pick a target for me. */
  aim: Aim | null;
}

interface Options {
  /** -1 when the camera looks from the other side. */
  side: 1 | -1;
  toGround(x: number, y: number): { x: number; y: number };
  me(): { x: number; y: number };
  superReady(): boolean;
  gadgetReady(): boolean;
  /** What the gadget does, as a picture for its button. */
  logo?: GadgetLogo;
  /** Seconds between two attacks when holding the button keeps them coming, or 0. */
  stream(): number;
  /** Somebody pressed a button that does not work yet. */
  refused(): void;
  onAttack(request: Request): void;
}

class Stick {
  readonly node: HTMLElement;
  private readonly knob = el('i', { class: 'knob' });
  pointer = -1;
  pulled = false;
  /** Direction and strength of the pull, 0 to 1. */
  x = 0;
  y = 0;
  private reach = 50;
  private startX = 0;
  private startY = 0;
  private middle = { x: 0, y: 0 };
  /** The base comes along when the thumb goes too far. */
  private readonly loose: boolean;

  constructor(name: string, ...inside: HTMLElement[]) {
    this.loose = name === 'walk';
    this.knob.append(...inside);
    this.node = el('div', { class: `stick ${name}` }, el('i', { class: 'base' }), this.knob);
  }

  get strength(): number {
    return Math.min(1, Math.hypot(this.x, this.y));
  }

  /** The middle of the stick when nobody touches it. */
  get home(): { x: number; y: number } {
    const box = this.node.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }

  grab(event: PointerEvent, jump: boolean): void {
    const home = this.home;
    this.reach = this.node.offsetWidth * PULL;
    this.pointer = event.pointerId;
    this.pulled = false;
    this.middle = home;
    this.startX = jump ? event.clientX : home.x;
    this.startY = jump ? event.clientY : home.y;
    this.stand();
    this.node.classList.add('held');
    this.pull(event);
  }

  private stand(): void {
    this.node.style.transform = `translate(${this.startX - this.middle.x}px, ${this.startY - this.middle.y}px)`;
  }

  pull(event: PointerEvent): void {
    this.x = (event.clientX - this.startX) / this.reach;
    this.y = (event.clientY - this.startY) / this.reach;
    let long = Math.hypot(this.x, this.y);
    if (this.loose && long > LEASH) {
      const extra = 1 - LEASH / long;
      this.startX += (event.clientX - this.startX) * extra;
      this.startY += (event.clientY - this.startY) * extra;
      this.stand();
      this.x /= long;
      this.y /= long;
      long = 1;
    }
    if (long > 1) {
      this.x /= long;
      this.y /= long;
    }
    if (this.strength > DEAD * 1.3) this.pulled = true;
    this.knob.style.transform = `translate(${this.x * this.reach}px, ${this.y * this.reach}px)`;
    this.node.classList.toggle('cancel', this.pulled && this.strength < DEAD);
  }

  /** A ring jumps out of the button. */
  ripple(): void {
    if (CALM || !this.node.offsetWidth) return;
    const ring = el('i', { class: 'ripple' });
    this.node.append(ring);
    ring.animate([{ transform: 'scale(0.5)', opacity: 0.9 }, { transform: 'scale(1.25)', opacity: 0 }], { duration: 320, easing: 'ease-out' }).onfinish = () => ring.remove();
    this.knob.animate([{ scale: '0.78' }, { scale: '1.12', offset: 0.55 }, { scale: '1' }], { duration: 260, easing: 'ease-out' });
  }

  /** Not yet: the button shakes its head. */
  refuse(): void {
    this.node.animate([{ translate: '0' }, { translate: '-6px' }, { translate: '5px' }, { translate: '-3px' }, { translate: '0' }], { duration: 240 });
  }

  release(): void {
    this.pointer = -1;
    this.x = this.y = 0;
    this.pulled = false;
    this.node.classList.remove('held', 'cancel');
    this.node.style.transform = this.knob.style.transform = '';
  }
}

export class Controls {
  readonly node = el('div', { class: 'controls' });
  /** Turns on with the first touch, so a computer never shows the sticks. */
  touch = matchMedia('(pointer: coarse)').matches;
  private readonly options: Options;
  private readonly walk = new Stick('walk');
  private readonly attack = new Stick('attack', icon('target'));
  private readonly badge = el('span', { class: 'which' });
  private readonly special = new Stick('super', icon('bolt'), this.badge);
  private readonly uses = el('b');
  private readonly gadget: Stick;
  private readonly keys = new Set<string>();
  private readonly mouse = { x: 0, y: 0, known: false, down: false, next: 0 };
  /** The super or the gadget, while its key or mouse button is down. */
  private aiming: 1 | 4 | null = null;
  /** For attacks that keep coming: when the button was pressed, when the next one goes, and how many a tap still gives. */
  private heldSince = 0;
  private nextOne = 0;
  private more = 0;
  private streamed = false;
  private readonly off = new AbortController();

  constructor(options: Options) {
    this.options = options;
    this.gadget = new Stick('gadget', options.logo ? gadgetLogo(options.logo) : icon('gadget'));
    this.attack.node.append(el('div', { class: 'ring' }));
    this.gadget.node.append(this.uses);
    this.node.append(this.walk.node, this.attack.node, this.special.node, this.gadget.node);
    this.node.classList.toggle('touch', this.touch);

    const { node } = this;
    const { signal } = this.off;
    node.addEventListener('pointerdown', (e) => this.down(e), { signal });
    node.addEventListener('pointermove', (e) => this.moved(e), { signal });
    node.addEventListener('pointerup', (e) => this.up(e), { signal });
    node.addEventListener('pointercancel', (e) => this.up(e, true), { signal });
    node.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    // Stops double-tap zoom and the pull-down menu on phones.
    node.addEventListener('touchstart', (e) => e.preventDefault(), { signal, passive: false });
    addEventListener('keydown', (e) => this.key(e, true), { signal });
    addEventListener('keyup', (e) => this.key(e, false), { signal });
    addEventListener('blur', () => this.letGo(), { signal });
  }

  /** Walking direction in the arena in whole degrees, or -1. */
  get move(): number {
    let x = 0;
    let y = 0;
    if (this.walk.pointer >= 0) {
      if (this.walk.strength > DEAD_WALK) ({ x, y } = this.walk);
    } else {
      const on = (...codes: string[]) => (codes.some((code) => this.keys.has(code)) ? 1 : 0);
      x = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
      y = on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp');
    }
    return x || y ? Math.round(this.heading(x, y)) % 360 : -1;
  }

  /** What is being aimed at right now, for the picture on the ground. */
  get aim(): (Aim & { sure: boolean }) | null {
    for (const [slot, stick] of [[4, this.gadget], [1, this.special], [0, this.attack]] as const) {
      const aim = this.stickAim(slot, stick);
      if (aim) return { ...aim, sure: true };
    }
    if (this.touch || !this.mouse.known) return null;
    if (this.aiming && this.ready(this.aiming)) return { ...this.mouseAim(this.aiming), sure: true };
    return { ...this.mouseAim(0), sure: this.mouse.down };
  }

  /** Shows how full the super is. */
  setCharge(share: number): void {
    const node = this.special.node;
    const percent = Math.floor(share * 100);
    if (node.dataset.charge === String(percent)) return;
    node.dataset.charge = String(percent);
    node.style.setProperty('--charge', `${percent}%`);
    node.classList.toggle('ready', share >= 1);
  }

  /** Shows how many attacks are loaded, as a ring around the red button. */
  setAmmo(ammo: number, magazine: number): void {
    const node = this.attack.node;
    const percent = Math.floor((ammo / magazine) * 50) * 2;
    if (node.dataset.ammo === String(percent)) return;
    node.dataset.ammo = String(percent);
    node.style.setProperty('--ammo', `${percent}%`);
    node.classList.toggle('empty', ammo < 1);
  }

  /** For those who never know which super comes next: shows it on the button. */
  setBadge(badge = ''): void {
    if (this.badge.textContent !== badge) this.badge.textContent = badge;
    this.special.node.classList.toggle('varies', badge !== '');
  }

  /** Shows how often the gadget still works. `wait` runs from 1 to 0 until it does. */
  setGadget(uses: number, wait: number): void {
    const { node } = this.gadget;
    const percent = Math.round((1 - wait) * 50) * 2;
    const state = `${uses} ${percent}`;
    if (node.dataset.state === state) return;
    node.dataset.state = state;
    this.uses.textContent = String(uses);
    node.style.setProperty('--wait', `${percent}%`);
    node.classList.toggle('ready', uses > 0 && wait <= 0);
    node.classList.toggle('empty', uses < 1);
  }

  /** Something left your hands, or the super just got ready: the button shows that it heard you. */
  answer(slot: Slot): void {
    (slot === 1 ? this.special : slot === 4 ? this.gadget : this.attack).ripple();
  }

  /** Locks the super and the gadget. */
  setHacked(on: boolean): void {
    this.node.classList.toggle('hacked', on);
  }

  /** Call once per game step: keeps attacking while the mouse button is held, or any button for whoever never stops. */
  repeat(now: number): void {
    const stream = this.options.stream();
    if (this.mouse.down && now > this.mouse.next) {
      this.mouse.next = now + (stream || 0.25);
      this.options.onAttack({ slot: 0, aim: this.mouseAim(0) });
    }
    if (!stream) {
      this.more = 0;
      return;
    }
    const { attack } = this;
    const held = attack.pointer >= 0;
    // Pulled back to the middle means "stop".
    const aim = held ? this.stickAim(0, attack) : null;
    const on = held ? (attack.pulled ? aim !== null : now > this.heldSince + PATIENCE) : this.keys.has('Space') || this.more > 0;
    if (!on || now < this.nextOne) return;
    this.nextOne = now + stream;
    if (held) this.streamed = true;
    else if (this.more > 0) this.more--;
    this.options.onAttack({ slot: 0, aim });
  }

  /** Forgets an attack that is being aimed. Walking goes on. */
  dropAim(): void {
    this.aiming = null;
    for (const stick of [this.attack, this.special, this.gadget]) if (stick.pointer >= 0) stick.release();
  }

  letGo(): void {
    this.keys.clear();
    this.mouse.down = false;
    this.aiming = null;
    this.more = 0;
    for (const stick of [this.walk, this.attack, this.special, this.gadget]) if (stick.pointer >= 0) stick.release();
  }

  dispose(): void {
    this.off.abort();
    this.node.remove();
  }

  // ----------------------------------------------------------------- inside

  /** From a direction on the screen to a direction in the arena. */
  private heading(x: number, y: number): number {
    return wrapDeg(toDeg(Math.atan2(y * this.options.side, x * this.options.side)));
  }

  private ready(slot: 1 | 4): boolean {
    return slot === 1 ? this.options.superReady() : this.options.gadgetReady();
  }

  private stickAim(slot: Slot, stick: Stick): Aim | null {
    if (stick.pointer < 0 || !stick.pulled || stick.strength < DEAD) return null;
    return { slot, angle: this.heading(stick.x, stick.y), share: 0.12 + ((stick.strength - DEAD) / (1 - DEAD)) * 0.88 };
  }

  private mouseAim(slot: Slot): Aim {
    const me = this.options.me();
    const spot = this.options.toGround(this.mouse.x, this.mouse.y);
    const [dx, dy] = [spot.x - me.x, spot.y - me.y];
    return { slot, angle: wrapDeg(toDeg(Math.atan2(dy, dx))), tiles: Math.hypot(dx, dy) };
  }

  private down(e: PointerEvent): void {
    if (e.pointerType === 'mouse') {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.known = true;
      if (e.button === 0) {
        this.mouse.down = true;
        this.mouse.next = 0;
      }
      if (e.button === 2) this.aiming = 1;
      return;
    }
    if (!this.touch) {
      this.touch = true;
      this.node.classList.add('touch');
    }
    this.node.setPointerCapture(e.pointerId);
    // The one whose middle is closest, because the two are next to each other.
    const near = ([[1, this.special], [4, this.gadget]] as const)
      .map(([slot, stick]) => ({ slot, stick, off: Math.hypot(e.clientX - stick.home.x, e.clientY - stick.home.y) - stick.node.offsetWidth / 2 }))
      .filter(({ stick, off }) => stick.pointer < 0 && off < 9)
      .sort((a, b) => a.off - b.off)[0];
    if (near) {
      if (this.ready(near.slot)) near.stick.grab(e, false);
      else {
        near.stick.refuse();
        this.options.refused();
      }
      return;
    }
    if (e.clientX < innerWidth * 0.45) {
      if (this.walk.pointer < 0) this.walk.grab(e, true);
    } else if (this.attack.pointer < 0) {
      this.attack.grab(e, true);
      this.heldSince = performance.now() / 1000;
      this.streamed = false;
    }
  }

  private moved(e: PointerEvent): void {
    if (e.pointerType === 'mouse') {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.known = true;
      return;
    }
    for (const stick of [this.walk, this.attack, this.special, this.gadget]) if (stick.pointer === e.pointerId) stick.pull(e);
  }

  private up(e: PointerEvent, cancelled = false): void {
    if (e.pointerType === 'mouse') {
      if (e.button === 0) this.mouse.down = false;
      if (e.button === 2) this.releaseKey(1);
      return;
    }
    for (const [slot, stick] of [[0, this.attack], [1, this.special], [4, this.gadget]] as const) {
      if (stick.pointer !== e.pointerId) continue;
      const aim = this.stickAim(slot, stick);
      // Pulled out and brought back to the middle means "never mind".
      const stream = slot === 0 && this.options.stream() > 0;
      if (stream && !cancelled && !this.streamed && !stick.pulled) this.more = TAP;
      else if (!stream && !cancelled && (aim || !stick.pulled)) this.options.onAttack({ slot, aim });
      stick.release();
    }
    if (this.walk.pointer === e.pointerId) this.walk.release();
  }

  private releaseKey(slot: 1 | 4): void {
    if (this.aiming !== slot) return;
    this.aiming = null;
    if (this.ready(slot)) this.options.onAttack({ slot, aim: this.mouse.known ? this.mouseAim(slot) : null });
  }

  private key(e: KeyboardEvent, down: boolean): void {
    if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(Key[WASDEQF]|Arrow.*|Space)$/.test(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'KeyE' || e.code === 'KeyQ') {
      if (down) this.aiming = 1;
      else this.releaseKey(1);
    } else if (e.code === 'KeyF') {
      if (down) this.aiming = 4;
      else this.releaseKey(4);
    } else if (e.code === 'Space') {
      if (down) this.keys.add(e.code);
      else this.keys.delete(e.code);
      if (down && !this.options.stream()) this.options.onAttack({ slot: 0, aim: null });
    } else if (down) this.keys.add(e.code);
    else this.keys.delete(e.code);
  }
}
