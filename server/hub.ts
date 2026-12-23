// Knows every connected player and every room, and moves all of them forward.

import { randomInt, randomUUID } from 'node:crypto';
import type { WebSocket } from 'ws';
import { BRAWLERS, findBrawler } from '../shared/brawlers/index.ts';
import { PROTOCOL_VERSION, TICK_RATE } from '../shared/config.ts';
import type { Kit } from '../shared/kit.ts';
import { type ClientMessage, CODE_LENGTH, type ErrorCode, type ServerMessage } from '../shared/protocol.ts';
import { type Matchmaker, Room } from '../shared/room/room.ts';
import { readMessage } from '../shared/room/messages.ts';

const MAX_ROOMS = 300;
/** Someone who lost their connection keeps their place for this long. */
const COME_BACK_MS = 90_000;
/** Messages per second. A normal player sends about 31. */
const MAX_MESSAGES = 90;
/** Bytes that may wait for a slow connection before we let go of it. */
const MAX_WAITING = 512 * 1024;
const HEARTBEAT_MS = 10_000;
/** Wrong room codes per connection. Nobody mistypes this often, so it stops programs that try every code. */
const MAX_WRONG_CODES = 25;

interface Session {
  token: string;
  /** What other players see instead of the secret token. */
  id: string;
  name: string;
  brawler: string;
  kit: Kit;
  room: Room | null;
  socket: WebSocket | null;
  lostAt: number;
  wrongCodes: number;
}

export class Hub {
  private readonly sessions = new Map<string, Session>();
  private readonly rooms = new Map<string, Room>();
  private timer: NodeJS.Timeout | null = null;
  private heartbeat: NodeJS.Timeout | null = null;
  private readonly alive = new Map<WebSocket, boolean>();
  private readonly build: string | undefined;

  constructor(options: { build?: string } = {}) {
    this.build = options.build;
  }

  get stats(): { players: number; rooms: number } {
    let players = 0;
    for (const s of this.sessions.values()) if (s.socket) players++;
    return { players, rooms: this.rooms.size };
  }

  // ----------------------------------------------------------- the big clock

  start(): void {
    const length = 1000 / TICK_RATE;
    let next = performance.now() + length;
    const loop = () => {
      const now = performance.now();
      // After a hiccup, catch up a little. After a long pause, just go on from here.
      if (now - next > 500) next = now;
      while (next <= now) {
        this.step();
        next += length;
      }
      this.timer = setTimeout(loop, Math.max(1, next - performance.now()));
    };
    this.timer = setTimeout(loop, length);
    this.heartbeat = setInterval(() => this.checkConnections(), HEARTBEAT_MS);
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.heartbeat) clearInterval(this.heartbeat);
  }

  private step(): void {
    for (const [code, room] of this.rooms) {
      try {
        room.step();
      } catch (error) {
        // A bug in one match must not end everybody else's.
        console.error(`Room ${code} crashed and was closed:`, error);
        this.rooms.delete(code);
        room.close();
        for (const s of this.sessions.values()) if (s.room === room) s.room = null;
        continue;
      }
      if (room.empty) this.rooms.delete(code);
    }
  }

  private checkConnections(): void {
    for (const [socket, answered] of this.alive) {
      if (!answered) {
        socket.terminate();
        continue;
      }
      this.alive.set(socket, false);
      socket.ping();
    }
    const now = Date.now();
    for (const [token, s] of this.sessions) {
      if (s.socket || now - s.lostAt < COME_BACK_MS) continue;
      // While others are still playing the match, the place stays taken.
      if (s.room?.playing && !s.room.deserted) continue;
      s.room?.leave(s.id);
      this.sessions.delete(token);
    }
  }

  // ------------------------------------------------------------- connections

  connect(socket: WebSocket): void {
    let session: Session | null = null;
    let allowance = MAX_MESSAGES;
    let refilled = Date.now();
    this.alive.set(socket, true);
    socket.on('pong', () => this.alive.set(socket, true));
    socket.on('error', () => socket.terminate());

    socket.on('message', (data, isBinary) => {
      const now = Date.now();
      allowance = Math.min(MAX_MESSAGES * 2, allowance + ((now - refilled) / 1000) * MAX_MESSAGES);
      refilled = now;
      if (--allowance < 0) return socket.close(4008, 'too many messages');
      const message = isBinary ? null : readMessage(data.toString());
      if (!message) return fail(socket, 'bad-message');

      if (message.t === 'ping') return send(socket, { t: 'pong', at: message.at });
      if (message.t === 'hello') {
        if (message.v !== PROTOCOL_VERSION) return fail(socket, 'old-version');
        session ??= this.enter(socket, message);
        return;
      }
      // A newer tab may have taken this player over.
      if (session?.socket === socket) this.handle(session, message);
    });

    socket.on('close', () => {
      this.alive.delete(socket);
      if (session?.socket !== socket) return;
      session.socket = null;
      session.lostAt = Date.now();
      session.room?.setOffline(session.id);
    });
  }

  private enter(socket: WebSocket, hello: Extract<ClientMessage, { t: 'hello' }>): Session {
    let session = this.sessions.get(hello.token);
    if (!session) {
      session = { token: hello.token, id: randomUUID().slice(0, 8), name: '', brawler: '', kit: hello.kit, room: null, socket, lostAt: 0, wrongCodes: 0 };
      this.sessions.set(hello.token, session);
    }
    const old = session.socket;
    session.socket = socket;
    session.name = hello.name;
    session.brawler = findBrawler(hello.brawler)?.id ?? BRAWLERS[0].id;
    session.kit = hello.kit;
    if (old && old !== socket) old.close(4001, 'opened somewhere else');
    send(socket, { t: 'welcome', v: PROTOCOL_VERSION, build: this.build });
    if (session.room?.has(session.id)) session.room.setOnline(session.id, (m) => send(socket, m));
    else {
      // Tells someone who comes back too late that their place is gone.
      session.room = null;
      send(socket, { t: 'left' });
    }
    return session;
  }

  private handle(session: Session, message: ClientMessage): void {
    const { socket } = session;
    // Public rooms let go of everyone when the match is over.
    if (session.room && !session.room.has(session.id)) session.room = null;
    switch (message.t) {
      case 'create': {
        const room = this.open('friends', message.setup);
        if (!room) return fail(socket, 'server-full');
        this.enterRoom(session, room);
        return;
      }
      case 'join': {
        const room = this.rooms.get(message.code);
        if (room && room === session.room) return;
        if (!room || room.kind !== 'friends') {
          if (++session.wrongCodes > MAX_WRONG_CODES) socket?.close(4008, 'too many wrong codes');
          return fail(socket, 'no-room');
        }
        session.wrongCodes = 0;
        if (room.full) return fail(socket, 'room-full');
        this.enterRoom(session, room);
        return;
      }
      case 'quick': {
        const room = this.findPublic(message.mode, 1, message.map ?? '');
        if (!room) return fail(socket, 'server-full');
        this.enterRoom(session, room);
        return;
      }
      case 'leave':
        session.room?.leave(session.id);
        session.room = null;
        send(socket, { t: 'left' });
        return;
      case 'me':
        if (message.name) session.name = message.name;
        if (message.brawler) session.brawler = message.brawler;
        if (message.kit) session.kit = message.kit;
        break;
      default:
    }
    session.room?.handle(session.id, message);
  }

  private enterRoom(session: Session, room: Room): void {
    if (session.room && session.room !== room) session.room.leave(session.id);
    session.room = room;
    const { socket } = session;
    room.join({ id: session.id, name: session.name, brawler: session.brawler, kit: session.kit, send: (m) => send(socket, m) });
  }

  /** Where these people can play with others: a room that waits for players, or a new one. */
  private readonly findPublic: Matchmaker = (mode, people, map) => {
    const waiting = [...this.rooms.values()].find((r) => r.kind === 'public' && r.mode === mode && !r.empty && r.placesFor(people));
    return waiting ?? this.open('public', { mode, map });
  };

  private open(kind: 'friends' | 'public', setup?: ConstructorParameters<typeof Room>[0]['setup']): Room | null {
    if (this.rooms.size >= MAX_ROOMS) return null;
    let code: string;
    do {
      code = String(randomInt(10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0');
    } while (this.rooms.has(code));
    const room = new Room({ code, kind, setup, find: this.findPublic });
    this.rooms.set(code, room);
    return room;
  }
}

function send(socket: WebSocket | null, message: ServerMessage): void {
  if (!socket || socket.readyState !== socket.OPEN) return;
  // Too slow to keep up: let them reconnect and start from a fresh picture.
  if (socket.bufferedAmount > MAX_WAITING) return socket.terminate();
  socket.send(JSON.stringify(message));
}

const fail = (socket: WebSocket | null, code: ErrorCode): void => send(socket, { t: 'error', code });
