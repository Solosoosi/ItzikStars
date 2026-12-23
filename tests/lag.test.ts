// Plays online matches over a pretend internet connection, in fast-forward.
// Checks that walking feels instant and nobody jumps around, even with bad Wi-Fi.

import { describe, expect, test } from 'vitest';
import { Clock } from '../client/src/game/clock.ts';
import { Self } from '../client/src/game/self.ts';
import { Track } from '../client/src/game/track.ts';
import type { Gadget } from '../shared/brawlers/types.ts';
import { DT, SPEEDS } from '../shared/config.ts';
import { findMap } from '../shared/maps/index.ts';
import { distance } from '../shared/math.ts';
import type { ServerMessage, Snapshot, WireCommand, WireSelf } from '../shared/protocol.ts';
import { Room } from '../shared/room/room.ts';
import { walkingSpeed } from '../shared/sim/fighter.ts';
import { Grid, Tile } from '../shared/sim/grid.ts';
import { drawMap, duel } from './helpers.ts';

/** Delivers messages late, but always in order, like a real connection. */
class Wire<T> {
  private readonly queue: { at: number; what: T }[] = [];
  private readonly lag: () => number;

  constructor(lag: () => number) {
    this.lag = lag;
  }

  send(what: T, now: number): void {
    this.queue.push({ at: Math.max(now + this.lag(), this.queue.at(-1)?.at ?? 0), what });
  }

  *arrived(now: number): Generator<T> {
    while (this.queue.length && this.queue[0].at <= now) yield (this.queue.shift() as { what: T }).what;
  }
}

function numbers(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

interface Report {
  /** The biggest single-frame surprise for your own brawler, in tiles. */
  ownJump: number;
  /** How far the picture was ever away from what you steered. */
  ownGap: number;
  /** The biggest single-frame surprise for the other player. */
  otherJump: number;
  /** How far the other player walked on your screen. */
  walked: number;
}

/** Two people run around for a while. Reports what the first one sees. */
function run(lagMs: number, jitterMs: number, seconds = 25): Report {
  const random = numbers(lagMs * 31 + jitterMs + 7);
  const lag = () => (lagMs + random() * jitterMs) / 1000;
  const room = new Room({ code: '1', kind: 'friends', setup: { mode: 'knockout', map: 'star-square', bots: 'off', size: 1 }, random });
  const speed = SPEEDS.normal;

  const people = ['a', 'b'].map((id, i) => {
    const down = new Wire<ServerMessage>(lag);
    const up = new Wire<WireCommand>(lag);
    const map = findMap('star-square');
    if (!map) throw new Error('map is gone');
    return { id, i, down, up, clock: new Clock(), self: new Self(new Grid(map.width, map.height, map.tiles)), other: new Track(), move: -1, turnAt: 0, waiting: 0, x: 0, y: 0, ox: NaN, oy: NaN, alive: true, seen: false, begins: 1e9 };
  });
  let now = 0;
  for (const p of people) room.join({ id: p.id, name: p.id, brawler: 'rotem', send: (m) => p.down.send(m, now) });
  room.handle('a', { t: 'start' });

  const report: Report = { ownJump: 0, ownGap: 0, otherJump: 0, walked: 0 };
  let nextStep = 0;
  const frame = 1 / 60;
  for (let n = 0; n < seconds * 60; n++) {
    now = n * frame;
    while (nextStep <= now) {
      nextStep += DT;
      for (const p of people) for (const c of p.up.arrived(now)) room.handle(p.id, { t: 'in', c: [c] });
      room.step();
    }
    for (const p of people) {
      for (const m of p.down.arrived(now)) {
        if (m.t === 'match') p.begins = m.match.begins;
        if (m.t !== 's') continue;
        const s: Snapshot = m;
        p.clock.push(s.k, now);
        p.seen = false;
        for (const f of s.f) {
          if (f[0] === p.i) p.self.update(s.k, f[1] / 100, f[2] / 100, f[3], s.a, s.me);
          else {
            p.other.push(s.k, f[1] / 100, f[2] / 100, f[3]);
            p.seen = true;
          }
        }
      }
      const started = p.clock.latest(now) >= p.begins;
      if (now >= p.turnAt) {
        // Change direction often, sometimes stand still. That is the hardest to predict.
        p.turnAt = now + 0.2 + random() * 0.9;
        p.move = random() < 0.15 ? -1 : Math.floor(random() * 360);
      }
      const move = started ? p.move : -1;
      p.waiting += frame;
      while (p.waiting >= DT) {
        p.waiting -= DT;
        p.up.send([p.self.walk(move), move], now);
      }
      const view = p.clock.view(now);
      p.self.place(frame, move, p.waiting, view);
      if (p.i !== 0) continue;
      if (started && now > 5) {
        const steered = move < 0 ? 0 : speed * frame;
        // Walls may stop you, but nothing may push you further than you walk.
        report.ownJump = Math.max(report.ownJump, distance(p.self.x, p.self.y, p.x, p.y) - steered);
        const { gapX, gapY } = p.self as unknown as { gapX: number; gapY: number };
        report.ownGap = Math.max(report.ownGap, Math.hypot(gapX, gapY));
        if (p.seen) {
          const spot = p.other.at(view);
          const went = distance(spot.x, spot.y, p.ox, p.oy);
          if (went >= 0) {
            report.walked += went;
            report.otherJump = Math.max(report.otherJump, went - speed * frame);
          }
          p.ox = spot.x;
          p.oy = spot.y;
        } else p.ox = p.oy = NaN;
      }
      p.x = p.self.x;
      p.y = p.self.y;
    }
  }
  return report;
}

describe('online play feels smooth', () => {
  test.each([
    ['at home', 8, 4],
    ['on a phone', 45, 25],
    ['with bad Wi-Fi', 110, 60],
  ])('%s (%i ms + up to %i ms)', (_name, lag, jitter) => {
    const report = run(lag, jitter);
    expect(report.walked).toBeGreaterThan(15);
    expect(report.ownGap).toBeLessThan(0.25);
    expect(report.ownJump).toBeLessThan(0.05);
    expect(report.otherJump).toBeLessThan(0.12);
  });
});

test.each([
  { kind: 'climb', name: 'Climb', description: '', seconds: 1, uses: 2 },
  { kind: 'teleport', name: 'Blink', description: '', tiles: 4, uses: 2 },
] as Gadget[])('a $kind gadget looks the same on your own screen and in the room', (gadget) => {
  const map = drawMap(['..............', '.1..###.....2.', '..............']);
  const { world, me } = duel(['..............', '.1..###.....2.', '..............'], { gadget });
  const self = new Self(new Grid(map.width, map.height, map.tiles));
  const facts = (): WireSelf => [300, 0, Math.round(walkingSpeed(me, world.tick) * 1000), 1, -1, me.gadgets, Math.max(0, me.climbUntil - world.tick), 0];
  world.step();
  self.update(world.tick, me.x, me.y, 0, 0, facts());
  self.place(DT, 0, 0, world.tick);
  // The room answers six steps late.
  const answers: Parameters<Self['update']>[] = [];
  let worst = 0;
  let onWall = 0;
  for (let i = 0; i < 90; i++) {
    const seq = self.walk(0, i === 24 ? { gadget, angle: 0 } : undefined);
    world.command(me, { seq, move: 0, gadget: i === 24 ? 0 : undefined });
    world.step();
    answers.push([world.tick, me.x, me.y, 0, seq, facts()]);
    if (answers.length > 6) self.update(...(answers.shift() as Parameters<Self['update']>));
    self.place(DT, 0, 0, world.tick);
    worst = Math.max(worst, distance(self.x, self.y, me.x, me.y));
    if (world.grid.tileAt(me.x, me.y) === Tile.Wall) onWall++;
  }
  if (gadget.kind === 'climb') expect(onWall).toBeGreaterThan(5);
  expect(me.x, 'behind the wall').toBeGreaterThan(7);
  expect(worst).toBeLessThan(0.35);
});
