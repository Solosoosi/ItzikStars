// A room that runs on the device of the player who opened it. Friends are connected to it
// directly, so no game server is needed. It knows the same messages as the real server.

import { BRAWLERS, findBrawler } from '../brawlers/index.ts';
import type { Kit } from '../kit.ts';
import { PROTOCOL_VERSION, TICK_RATE } from '../config.ts';
import type { ClientMessage, ErrorCode, RoomView, ServerMessage, Setup } from '../protocol.ts';
import { readMessage } from './messages.ts';
import { Room } from './room.ts';

/** The part of a WebSocket that the game needs. Lines between two devices look the same. */
export interface Wire {
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  /** 1 is open, like for a WebSocket. */
  readonly readyState: number;
  /** Bytes that still wait to be sent. */
  readonly bufferedAmount: number;
  send(text: string): void;
  close(code?: number): void;
}

/** Someone who lost their connection keeps their place for this long. */
const COME_BACK = 90;
/** Friends say something every two seconds. After this long without a word they are gone. */
const SILENCE = 8;
/** Bytes that may wait for a slow connection before we let go of it. */
const MAX_WAITING = 512 * 1024;
/** After a long pause (another app was open) the room just goes on from here. */
const MAX_CATCH_UP = 0.5;

interface Guest {
  /** What other players see instead of the secret token. */
  id: string;
  wire: Wire | null;
  /** When we last heard from them, or when they were lost. In seconds. */
  heard: number;
}

export interface HostOptions {
  code: string;
  kind: RoomView['kind'];
  setup?: Partial<Setup>;
  build?: string;
  me: { name: string; brawler: string; kit: Kit };
  /** Messages for the player on this device. */
  hear: (message: ServerMessage) => void;
}

export class Host {
  readonly room: Room;
  private readonly guests = new Map<string, Guest>();
  private readonly build: string | undefined;
  private clock = 0;
  private waiting = 0;
  private count = 0;

  constructor(options: HostOptions) {
    this.build = options.build;
    this.room = new Room({ code: options.code, kind: options.kind, setup: options.setup });
    this.room.join({ id: 'host', ...options.me, send: options.hear });
  }

  /** Friends in the room, without the player on this device. */
  get friends(): number {
    let all = 0;
    for (const guest of this.guests.values()) if (guest.wire && this.room.has(guest.id)) all++;
    return all;
  }

  /** What the player on this device pressed. */
  handle(message: ClientMessage): void {
    this.room.handle('host', message);
  }

  /** Call this often, with the seconds that passed. */
  tick(dt: number): void {
    this.clock += dt;
    this.waiting = Math.min(this.waiting + dt, MAX_CATCH_UP);
    while (this.waiting * TICK_RATE >= 1) {
      this.waiting -= 1 / TICK_RATE;
      this.room.step();
    }
    // When this device was asleep, nobody could be heard. That is not their fault.
    if (dt > 1) for (const guest of this.guests.values()) guest.heard += dt;
    for (const [token, guest] of this.guests) {
      const quiet = this.clock - guest.heard;
      if (guest.wire && quiet > SILENCE) this.lost(guest, guest.wire);
      else if (!guest.wire && quiet > COME_BACK && !this.room.playing) {
        this.room.leave(guest.id);
        this.guests.delete(token);
      }
    }
  }

  /** A friend who found the way here. */
  connect(wire: Wire): void {
    let guest: Guest | null = null;
    wire.onmessage = ({ data }) => {
      const message = typeof data === 'string' ? readMessage(data) : null;
      if (!message) return fail(wire, 'bad-message');
      if (message.t === 'hello') {
        guest ??= this.enter(wire, message);
        return;
      }
      if (guest?.wire !== wire) return;
      guest.heard = this.clock;
      if (message.t === 'ping') return send(wire, { t: 'pong', at: message.at });
      if (message.t === 'leave') {
        this.room.leave(guest.id);
        for (const [token, other] of this.guests) if (other === guest) this.guests.delete(token);
        return send(wire, { t: 'left' });
      }
      this.room.handle(guest.id, message);
    };
    wire.onclose = () => guest && this.lost(guest, wire);
  }

  private enter(wire: Wire, hello: Extract<ClientMessage, { t: 'hello' }>): Guest | null {
    if (hello.v !== PROTOCOL_VERSION) {
      fail(wire, 'old-version');
      return null;
    }
    const known = this.guests.get(hello.token);
    if (known && this.room.has(known.id)) {
      const old = known.wire;
      known.wire = wire;
      known.heard = this.clock;
      if (old && old !== wire) old.close(4001);
      send(wire, { t: 'welcome', v: PROTOCOL_VERSION, build: this.build });
      this.room.setOnline(known.id, (m) => send(wire, m));
      return known;
    }
    // A match with strangers is over, and with it their room.
    if (this.room.empty) {
      fail(wire, 'no-room');
      return null;
    }
    if (this.room.full) {
      fail(wire, 'room-full');
      return null;
    }
    const guest: Guest = { id: `friend-${++this.count}`, wire, heard: this.clock };
    this.guests.set(hello.token, guest);
    send(wire, { t: 'welcome', v: PROTOCOL_VERSION, build: this.build });
    const brawler = findBrawler(hello.brawler)?.id ?? BRAWLERS[0].id;
    this.room.join({ id: guest.id, name: hello.name, brawler, kit: hello.kit, send: (m) => send(wire, m) });
    return guest;
  }

  private lost(guest: Guest, wire: Wire): void {
    if (guest.wire !== wire) return;
    guest.wire = null;
    guest.heard = this.clock;
    wire.close();
    this.room.setOffline(guest.id);
  }

  /** Closes the room for everybody. */
  close(): void {
    for (const { wire } of this.guests.values()) {
      if (!wire) continue;
      send(wire, { t: 'left' });
      wire.onmessage = wire.onclose = null;
      // The last word still has to get there.
      setTimeout(() => wire.close(), 400);
    }
    this.guests.clear();
  }
}

function send(wire: Wire, message: ServerMessage): void {
  if (wire.readyState !== 1) return;
  // Too slow to keep up: let them connect again and start from a fresh picture.
  if (wire.bufferedAmount > MAX_WAITING) return wire.close();
  wire.send(JSON.stringify(message));
}

const fail = (wire: Wire, code: ErrorCode): void => send(wire, { t: 'error', code });
