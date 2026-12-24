// The line between your screen and the place where the match runs. For online play
// that is a server. For a match against bots it is a room inside this very page.

import { DT, PROTOCOL_VERSION } from '../../../shared/config.ts';
import type { Kit } from '../../../shared/kit.ts';
import type { ClientMessage, ServerMessage, Setup } from '../../../shared/protocol.ts';
import type { Wire } from '../../../shared/room/host.ts';
import { Room } from '../../../shared/room/room.ts';
import { socketAddress } from './address.ts';
import { BLOCKED, NOBODY } from './peers.ts';

export interface Link {
  send(message: ClientMessage): void;
  /** Call every frame with the seconds that passed. */
  tick(dt: number): void;
  close(): void;
  /** Seconds a message needs to the server and back. */
  readonly ping: number;
  /** Only when the match runs in this very page: so many seconds ago was the step that you hear about right now. */
  readonly behind?: number;
}

export type LinkState =
  /** Trying to reach the server for the first time. */
  | 'connecting'
  | 'open'
  /** The connection broke. It keeps trying to come back. */
  | 'lost'
  /** Gave up, or the game was opened in another place. */
  | 'failed'
  | 'taken-over';

export interface Listener {
  message(message: ServerMessage): void;
  state?(state: LinkState): void;
}

/** Most seconds that a match makes up for after a pause. */
export const LONGEST = 0.25;
/** So that rounding never costs a whole picture. */
export const TINY = 1e-6;

export class SoloLink implements Link {
  readonly ping = 0;
  private readonly room: Room;
  behind = 0;

  constructor(player: { name: string; brawler: string; kit: Kit }, setup: Partial<Setup>, listener: Listener) {
    this.room = new Room({ code: '', kind: 'solo', setup });
    this.room.join({ id: 'me', ...player, send: (message) => listener.message(message) });
  }

  send(message: ClientMessage): void {
    this.room.handle('me', message);
  }

  tick(dt: number): void {
    // After a long pause (another app was open) just go on from here. The match on the screen counts in the same way.
    this.behind = Math.min(this.behind + dt, LONGEST);
    while (this.behind >= DT - TINY) {
      this.behind -= DT;
      this.room.step();
    }
  }

  close(): void {
    this.room.leave('me');
  }
}

/** Seconds between attempts to get the connection back. */
const RETRY = [0.2, 0.6, 1.2, 2, 3, 4];
/** Stop trying after this long. The server keeps your place for 90 seconds. */
const GIVE_UP = 85;
/** Servers on free plans fall asleep and need a while to wake up. */
const FIRST_TRY = 100;

export interface Patience {
  /** Seconds until it gives up: the very first time, and after a line that worked before. */
  first: number;
  later: number;
  /** Seconds that a new line may take when it worked before. */
  dial: number;
  /** Give up at once when nobody is there at the first call. */
  nobody?: boolean;
}
const PING_EVERY = 2;
/** This many seconds without a word from the server mean the line is dead. */
const SILENCE = 7;

/** A line to a server. */
export const socketTo = (site: string) => (): Wire => new WebSocket(socketAddress(site)) as unknown as Wire;

export class OnlineLink implements Link {
  ping = 0;
  /** The other side is there, but the two networks do not let each other in. */
  blocked = false;
  private readonly dial: () => Wire;
  private readonly patience: Patience;
  private readonly hello: () => Extract<ClientMessage, { t: 'hello' }>;
  private readonly listener: Listener;
  private socket: Wire | null = null;
  private outbox: ClientMessage[] = [];
  private state: LinkState = 'connecting';
  private everOpen = false;
  private attempts = 0;
  private troubleSince = performance.now();
  private retry = 0;
  private readonly heart: number;
  private heard = 0;
  private closed = false;
  private readonly off = new AbortController();

  /** `dial` makes a new line: to a server, or straight to the device of a friend. */
  constructor(dial: () => Wire, hello: () => { token: string; name: string; brawler: string; kit: Kit }, listener: Listener, patience: Patience = { first: FIRST_TRY, later: GIVE_UP, dial: SILENCE }) {
    this.dial = dial;
    this.patience = patience;
    this.hello = () => ({ t: 'hello', v: PROTOCOL_VERSION, ...hello() });
    this.listener = listener;
    this.heart = window.setInterval(() => this.beat(), PING_EVERY * 1000);
    const { signal } = this.off;
    // Coming back from another app: do not wait for the next attempt.
    document.addEventListener('visibilitychange', () => !document.hidden && this.hurry(), { signal });
    addEventListener('online', () => this.hurry(), { signal });
    this.connect();
  }

  tick(): void {}

  send(message: ClientMessage): void {
    if (this.state === 'open') this.write(message);
    // Old movements are worthless later. Everything else can wait for the connection.
    else if (message.t !== 'in' && message.t !== 'ping') this.outbox.push(message);
  }

  close(): void {
    this.closed = true;
    clearInterval(this.heart);
    clearTimeout(this.retry);
    this.off.abort();
    const { socket } = this;
    this.socket = null;
    socket?.close();
  }

  private write(message: ClientMessage): void {
    if (this.socket?.readyState === 1) this.socket.send(JSON.stringify(message));
  }

  private setState(state: LinkState): void {
    if (state === this.state && state !== 'connecting') return;
    this.state = state;
    this.listener.state?.(state);
  }

  private connect(): void {
    clearTimeout(this.retry);
    let socket: Wire;
    try {
      socket = this.dial();
    } catch {
      // A made-up address, or a page that may not connect to anything.
      this.setState('failed');
      return;
    }
    this.socket = socket;
    this.heard = performance.now();
    socket.onopen = () => {
      this.heard = performance.now();
      this.write(this.hello());
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      this.heard = performance.now();
      const message = JSON.parse(event.data as string) as ServerMessage;
      if (message.t === 'pong') {
        const seconds = (performance.now() - message.at) / 1000;
        this.ping = this.ping ? this.ping * 0.7 + seconds * 0.3 : seconds;
        return;
      }
      if (message.t === 'welcome') {
        this.attempts = 0;
        this.everOpen = true;
        this.setState('open');
        for (const waiting of this.outbox.splice(0)) this.write(waiting);
        this.beat();
      }
      this.listener.message(message);
    };
    socket.onclose = (event) => {
      if (this.socket !== socket || this.closed) return;
      this.socket = null;
      this.blocked = event.code === BLOCKED;
      if (event.code === 4001) return this.setState('taken-over');
      if (event.code === NOBODY && this.patience.nobody) return this.setState('failed');
      this.tryAgain();
    };
  }

  private tryAgain(): void {
    const now = performance.now();
    if (this.state === 'open') this.troubleSince = now;
    if ((now - this.troubleSince) / 1000 > (this.everOpen ? this.patience.later : this.patience.first)) return this.setState('failed');
    this.setState(this.everOpen ? 'lost' : 'connecting');
    const wait = RETRY[Math.min(this.attempts++, RETRY.length - 1)];
    clearTimeout(this.retry);
    this.retry = window.setTimeout(() => this.connect(), wait * 1000);
  }

  private hurry(): void {
    if (this.closed || this.state === 'taken-over' || this.state === 'failed') return;
    if (!this.socket) this.connect();
    else this.beat();
  }

  private beat(): void {
    const { socket } = this;
    if (!socket) return;
    const quiet = (performance.now() - this.heard) / 1000;
    // A sleeping server may take a minute to answer the very first call.
    const { first, dial } = this.patience;
    if (quiet > (!this.everOpen ? first : socket.readyState === 1 ? SILENCE : dial)) {
      this.socket = null;
      socket.onclose = null;
      socket.close();
      this.tryAgain();
      return;
    }
    if (this.state === 'open') this.write({ t: 'ping', at: performance.now() });
  }
}
