// Lines from one player's device straight to another one, without a game server. Two devices
// cannot find each other alone. For that they meet for a second at a public meeting point,
// where they swap addresses. The match itself never goes through there.

import { MEETING_POINT, PATHFINDERS } from '../../../shared/config.ts';
import type { Wire } from '../../../shared/room/host.ts';

/** Tests bring their own meeting point. */
const POINT = (import.meta.env.VITE_MEETING_POINT as string | undefined) || MEETING_POINT;

/** Nobody waits behind this name. */
export const NOBODY = 4404;
/** Somebody answered, but no way leads from one network to the other. */
export const BLOCKED = 4405;

/** Seconds between two signs of life. The meeting point forgets who is quiet for a minute. */
const HEARTBEAT = 5;
/** Seconds until a new line has to stand. */
const PATIENCE = 15;
/** Seconds between attempts to come back to the meeting point. */
const RETRY = [0.3, 1, 2, 4, 6];
/** The meeting point says nothing when you come back under your own name. So silence means yes. */
const SILENT_YES = 1200;

/**
 * The meeting point belongs to the PeerJS project and only passes on what looks like a letter of
 * their library, and hangs up on everybody else. `type` is always 'data' and `connectionId` names
 * the call. An offer also needs the last three, which mean nothing to us.
 */
interface Content {
  type: 'data';
  connectionId: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  label?: string;
  serialization?: string;
  reliable?: boolean;
}

interface Letter {
  type: 'OPEN' | 'ID-TAKEN' | 'ID-TAKEOVER' | 'OFFER' | 'ANSWER' | 'CANDIDATE' | 'EXPIRE' | 'ERROR' | 'LEAVE' | 'HEARTBEAT';
  src?: string;
  dst?: string;
  payload?: Partial<Content>;
}

/** The address list ends with an empty one, which nobody needs. */
const useful = (candidate: RTCIceCandidate | null): RTCIceCandidateInit | null => (candidate?.candidate ? candidate.toJSON() : null);

const secret = (): string => crypto.getRandomValues(new Uint32Array(3)).join('-');

/** The place at the meeting point where letters for one name arrive. */
class Mailbox {
  private readonly socket: WebSocket;
  private readonly heart: number;
  private yes = 0;
  private closed = false;

  /** `back` means that this name was ours before. */
  constructor(name: string, key: string, back: boolean, on: { ready(): void; taken(): void; moved?(): void; letter(letter: Letter): void; gone(): void }) {
    this.socket = new WebSocket(`${POINT}?key=peerjs&id=${encodeURIComponent(name)}&token=${key}&version=1.5.5`);
    this.heart = window.setInterval(() => this.send({ type: 'HEARTBEAT' }), HEARTBEAT * 1000);
    let ready = false;
    const open = () => {
      if (ready || this.closed) return;
      ready = true;
      on.ready();
    };
    if (back) this.socket.onopen = () => (this.yes = window.setTimeout(open, SILENT_YES));
    this.socket.onmessage = ({ data }) => {
      if (this.closed) return;
      const letter = JSON.parse(data as string) as Letter;
      if (letter.type === 'OPEN') open();
      else if (letter.type === 'ID-TAKEN') {
        this.close();
        on.taken();
      } else if (letter.type === 'ID-TAKEOVER') {
        this.close();
        on.moved?.();
      } else on.letter(letter);
    };
    this.socket.onclose = () => {
      if (this.closed) return;
      this.close();
      on.gone();
    };
  }

  send(letter: Letter): void {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(letter));
  }

  close(): void {
    this.closed = true;
    clearInterval(this.heart);
    clearTimeout(this.yes);
    this.socket.close();
  }
}

/** One line to another device. It looks like a WebSocket to the rest of the game. */
class PeerWire implements Wire {
  onopen: Wire['onopen'] = null;
  onmessage: Wire['onmessage'] = null;
  onclose: Wire['onclose'] = null;
  readyState = 0;
  protected readonly peer = new RTCPeerConnection({ iceServers: PATHFINDERS });
  private channel: RTCDataChannel | null = null;
  private readonly early: RTCIceCandidateInit[] = [];
  private readonly timer: number;

  constructor() {
    this.timer = window.setTimeout(() => this.readyState === 0 && this.end(this.noWay()), PATIENCE * 1000);
    this.peer.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(this.peer.connectionState)) this.end(this.noWay());
    };
  }

  /** Why the line did not come about. */
  private noWay(): number {
    return this.readyState === 0 && this.peer.remoteDescription ? BLOCKED : 1006;
  }

  get bufferedAmount(): number {
    return this.channel?.bufferedAmount ?? 0;
  }

  send(text: string): void {
    if (this.channel?.readyState === 'open') this.channel.send(text);
  }

  close(): void {
    this.end(1000);
  }

  protected use(channel: RTCDataChannel): void {
    this.channel = channel;
    channel.onmessage = ({ data }) => this.onmessage?.({ data });
    channel.onclose = () => this.end(1006);
    const open = () => {
      if (this.readyState !== 0) return;
      this.readyState = 1;
      clearTimeout(this.timer);
      this.onopen?.();
    };
    if (channel.readyState === 'open') open();
    else channel.onopen = open;
  }

  /** The other side tells us one of its addresses. */
  candidate(candidate: RTCIceCandidateInit | undefined): void {
    if (!candidate || this.readyState === 3) return;
    if (this.peer.remoteDescription) void this.peer.addIceCandidate(candidate).catch(() => {});
    else this.early.push(candidate);
  }

  protected async remote(sdp: RTCSessionDescriptionInit): Promise<void> {
    await this.peer.setRemoteDescription(sdp);
    for (const candidate of this.early.splice(0)) this.candidate(candidate);
  }

  protected end(code: number): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    clearTimeout(this.timer);
    this.channel?.close();
    this.peer.close();
    this.onclose?.({ code });
  }
}

/** Calls the device that waits behind a name. */
export class CallingWire extends PeerWire {
  private readonly mail: Mailbox;

  constructor(name: string) {
    super();
    const connectionId = secret();
    const write = (type: 'OFFER' | 'CANDIDATE', what: Partial<Content>) => this.mail.send({ type, dst: name, payload: { type: 'data', connectionId, ...what } });
    this.mail = new Mailbox(`guest-${connectionId}`, secret(), false, {
      ready: () => {
        this.peer.onicecandidate = (event) => {
          const candidate = useful(event.candidate);
          if (candidate) write('CANDIDATE', { candidate });
        };
        this.use(this.peer.createDataChannel('game'));
        void this.peer
          .setLocalDescription()
          .then(() => write('OFFER', { sdp: this.peer.localDescription?.toJSON(), label: connectionId, serialization: 'json', reliable: true }))
          .catch(() => this.end(1006));
      },
      taken: () => this.end(1006),
      gone: () => this.readyState === 0 && this.end(1006),
      letter: ({ type, src, payload }) => {
        if (src !== name) return;
        if (type === 'EXPIRE' && this.readyState === 0) this.end(NOBODY);
        else if (type === 'ANSWER' && payload?.sdp) void this.remote(payload.sdp).catch(() => this.end(1006));
        else if (type === 'CANDIDATE') this.candidate(payload?.candidate);
      },
    });
  }

  protected override use(channel: RTCDataChannel): void {
    super.use(channel);
    // From here on nobody else is needed. A few seconds later, because a better way may still turn up.
    channel.addEventListener('open', () => setTimeout(() => this.mail.close(), 4000));
  }

  protected override end(code: number): void {
    this.mail?.close();
    super.end(code);
  }
}

class AnsweringWire extends PeerWire {
  async answer(sdp: RTCSessionDescriptionInit, write: (type: 'ANSWER' | 'CANDIDATE', what: Partial<Content>) => void): Promise<void> {
    this.peer.ondatachannel = ({ channel }) => this.use(channel);
    this.peer.onicecandidate = (event) => {
      const candidate = useful(event.candidate);
      if (candidate) write('CANDIDATE', { candidate });
    };
    try {
      await this.remote(sdp);
      await this.peer.setLocalDescription();
      write('ANSWER', { sdp: this.peer.localDescription?.toJSON() });
    } catch {
      this.end(1006);
    }
  }
}

export interface DoorEvents {
  /** The name is ours, friends can come. */
  open(): void;
  /** Somebody else has this name. Return true to keep trying. */
  taken(): boolean;
  /** Another window with our secret is here now. */
  moved(): void;
  guest(wire: Wire): void;
}

/** Waits behind a name for others who call. */
export class Door {
  private readonly name: string;
  private readonly key: string;
  private readonly on: DoorEvents;
  private readonly calls = new Map<string, AnsweringWire>();
  private mail: Mailbox | null = null;
  private known: boolean;
  private attempts = 0;
  private retry = 0;
  private closed = false;
  private readonly off = new AbortController();

  /** `key` is a secret. Whoever knows it can come back to the same name, and `back` says that we were here before. */
  constructor(name: string, key: string, back: boolean, on: DoorEvents) {
    this.name = name;
    this.key = key;
    this.on = on;
    this.known = back;
    const { signal } = this.off;
    // Coming back from another app: do not wait for the next attempt.
    const hurry = () => !document.hidden && !this.mail && this.open();
    document.addEventListener('visibilitychange', hurry, { signal });
    addEventListener('online', hurry, { signal });
    this.open();
  }

  private open(): void {
    clearTimeout(this.retry);
    if (this.closed) return;
    const mail = new Mailbox(this.name, this.key, this.known, {
      ready: () => {
        this.known = true;
        this.attempts = 0;
        this.on.open();
      },
      taken: () => {
        this.mail = null;
        if (this.on.taken()) this.later();
      },
      moved: () => {
        this.mail = null;
        this.close();
        this.on.moved();
      },
      gone: () => {
        this.mail = null;
        this.later();
      },
      letter: (letter) => this.read(letter),
    });
    this.mail = mail;
  }

  private later(): void {
    this.retry = window.setTimeout(() => this.open(), RETRY[Math.min(this.attempts++, RETRY.length - 1)] * 1000);
  }

  private read({ type, src, payload }: Letter): void {
    const call = payload?.connectionId;
    if (!src || !call) return;
    const known = this.calls.get(call);
    if (type === 'CANDIDATE') {
      // Letters can overtake each other.
      if (known) known.candidate(payload.candidate);
      return;
    }
    if (type !== 'OFFER' || known || !payload.sdp) return;
    const wire = new AnsweringWire();
    this.calls.set(call, wire);
    // Whoever takes the wire hears about its end first. We only clean up behind them.
    setTimeout(() => this.calls.delete(call), 60_000);
    wire.onopen = () => this.on.guest(wire);
    void wire.answer(payload.sdp, (kind, what) => this.mail?.send({ type: kind, dst: src, payload: { type: 'data', connectionId: call, ...what } }));
  }

  /** Nobody new can come. Lines that already stand are not touched. */
  close(): void {
    this.closed = true;
    clearTimeout(this.retry);
    this.off.abort();
    this.mail?.close();
    this.mail = null;
  }
}
