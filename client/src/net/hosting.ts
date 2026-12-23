// The link of somebody who opened a room on their own device: the room runs right here,
// and friends come in through the door.

import { TICK_RATE } from '../../../shared/config.ts';
import { type ClientMessage, CODE_LENGTH, type Setup } from '../../../shared/protocol.ts';
import { Host, type HostOptions, type Wire } from '../../../shared/room/host.ts';
import type { ModeId } from '../../../shared/modes/types.ts';
import type { Link, Listener } from './link.ts';
import { Door } from './peers.ts';

/** The meeting point is for everybody in the world. This keeps our names apart from other games. */
const OURS = 'itzikstars-v1';
/** Where a room with a code waits for friends. */
export const roomName = (code: string): string => `${OURS}-${code}`;
/** Where somebody waits who wants to play this mode with anyone. */
export const openName = (mode: ModeId): string => `${OURS}-open-${mode}`;

/** Seconds until we say that the meeting point cannot be reached. */
const GIVE_UP = 25;

/** Friends need some time: they may still be looking at the message with the invite. */
export const FRIENDS = { first: 40, later: 85, dial: 17 };
/** Nobody waits long for strangers, and once they are gone, their room cannot be found again. */
export const STRANGERS = { first: 12, later: -1, dial: 17, nobody: true };

const randomCode = (): string => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10 ** CODE_LENGTH).padStart(CODE_LENGTH, '0');
const newKey = (): string => crypto.getRandomValues(new Uint32Array(4)).join('-');

export interface HostingOptions {
  me: HostOptions['me'];
  setup: Partial<Setup> & { mode: ModeId };
  /** A room for friends that was here before the page was loaded again. */
  again?: { code: string; key: string } | null;
  /** The version of the game. Friends with another one load the page again first. */
  build: string;
  /** A room for anyone who wants to play the same mode. */
  open?: boolean;
  listener: Listener;
  /** The room is there, and friends can find it. */
  opened(code: string, key: string): void;
  /** Only for open rooms: somebody else already waits. */
  taken(): void;
}

export class HostLink implements Link {
  readonly ping = 0;
  private readonly options: HostingOptions;
  private host: Host | null = null;
  private door: Door | null = null;
  private clock: Worker | null = null;
  private timer = 0;
  private last = performance.now();
  private readonly early: Wire[] = [];
  private readonly key: string;
  private readonly patience: number;

  constructor(options: HostingOptions) {
    this.options = options;
    this.key = options.again?.key ?? newKey();
    this.patience = window.setTimeout(() => !this.host && options.listener.state?.('failed'), GIVE_UP * 1000);
    this.look(options.again?.code ?? randomCode());
  }

  /** How many friends would be sent home if this room closed now. */
  get friends(): number {
    return this.host?.friends ?? 0;
  }

  private look(code: string): void {
    const { open, setup, taken } = this.options;
    const back = code === this.options.again?.code;
    this.door = new Door(open ? openName(setup.mode) : roomName(code), this.key, back, {
      open: () => this.begin(open ? '' : code),
      taken: () => {
        // Once the room is running, its name is only lost for a moment.
        if (this.host) return true;
        this.door?.close();
        if (open) taken();
        else this.look(randomCode());
        return false;
      },
      moved: () => this.options.listener.state?.('taken-over'),
      guest: (wire) => (this.host ? this.host.connect(wire) : this.early.push(wire)),
    });
  }

  private begin(code: string): void {
    if (this.host) return;
    clearTimeout(this.patience);
    const { me, setup, open, build, listener, opened } = this.options;
    listener.state?.('open');
    opened(code, this.key);
    this.host = new Host({
      code,
      kind: open ? 'public' : 'friends',
      setup,
      build,
      me,
      hear: (message) => {
        // Whoever comes now has to find another room.
        if (open && message.t === 'match') this.door?.close();
        listener.message(message);
      },
    });
    for (const wire of this.early.splice(0)) this.host.connect(wire);
    this.last = performance.now();
    this.wind();
  }

  /** Browsers slow down the clocks of pages in the background, but not those of workers. */
  private wind(): void {
    const beat = 1000 / TICK_RATE / 2;
    try {
      const address = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${beat})`], { type: 'text/javascript' }));
      this.clock = new Worker(address);
      this.clock.onmessage = () => this.step();
      URL.revokeObjectURL(address);
    } catch {
      this.timer = window.setInterval(() => this.step(), beat);
    }
  }

  private step(): void {
    const now = performance.now();
    const dt = (now - this.last) / 1000;
    this.last = now;
    this.host?.tick(dt);
  }

  send(message: ClientMessage): void {
    if (message.t !== 'leave') this.host?.handle(message);
  }

  tick(): void {}

  close(): void {
    clearTimeout(this.patience);
    this.clock?.terminate();
    clearInterval(this.timer);
    this.door?.close();
    this.host?.close();
    this.host = null;
  }
}
