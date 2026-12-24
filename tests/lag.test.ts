// Plays online matches over a pretend internet connection, in fast-forward.
// Checks that walking feels instant and nobody jumps around, even with bad Wi-Fi.

import { describe, expect, test } from 'vitest';
import { Clock } from '../client/src/game/clock.ts';
import { Self } from '../client/src/game/self.ts';
import { Track } from '../client/src/game/track.ts';
import { DT, MAX_AMMO, SPEEDS } from '../shared/config.ts';
import { USUAL_KIT } from '../shared/kit.ts';
import { findMap } from '../shared/maps/index.ts';
import { distance } from '../shared/math.ts';
import type { ServerMessage, Snapshot, WireCommand } from '../shared/protocol.ts';
import { findMode } from '../shared/modes/index.ts';
import { Match } from '../shared/room/match.ts';
import { Room } from '../shared/room/room.ts';
import { Grid } from '../shared/sim/grid.ts';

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

describe('the clock', () => {
  /** How many steps in the past everybody else is shown, after ten seconds. */
  const behind = (jitterMs: number, exact = false): number => {
    const clock = new Clock();
    const random = numbers(5);
    let now = 0;
    for (let step = 0; step < 10 / DT; step++) {
      now = step * DT + (random() * jitterMs) / 1000;
      clock.push(step, now, exact);
    }
    return clock.latest(now) - clock.view(now);
  };

  test('shows others as fresh as the connection allows', () => {
    expect(behind(0, true)).toBe(1);
    expect(behind(4)).toBeLessThan(1.6);
    expect(behind(60)).toBeGreaterThan(behind(20));
  });
});

test('steps that pile up in the room are used up, so nobody plays late for the rest of the match', () => {
  const mode = findMode('knockout');
  const map = findMap('star-square');
  if (!mode || !map) throw new Error('gone');
  const match = new Match({ mode, map, seats: [{ name: 'A', brawler: 'rotem', team: 0, bot: false }, { name: 'B', brawler: 'nir', team: 1, bot: false }], level: 'normal', seed: 1 });
  let seq = 0;
  const waiting = () => seq - match.snapshotFor(0).a;
  const steps = (count: number, arrives = true) => {
    for (let i = 0; i < count; i++) {
      if (arrives) match.receive(0, [[++seq, -1]]);
      match.step();
    }
  };
  steps(30);
  expect(waiting()).toBe(0);
  // A hiccup: nothing comes for two steps, and then those two come together with the next one.
  steps(2, false);
  match.receive(0, [[++seq, -1], [++seq, -1]]);
  steps(1);
  expect(waiting()).toBe(2);
  steps(100);
  expect(waiting()).toBe(0);
});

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
function run(lagMs: number, jitterMs: number, mapId = 'star-square', seconds = 25): Report {
  const random = numbers(lagMs * 31 + jitterMs + 7);
  const lag = () => (lagMs + random() * jitterMs) / 1000;
  const room = new Room({ code: '1', kind: 'friends', setup: { against: 'friends', mode: 'knockout', map: mapId, bots: 'off', size: 1 }, random });
  const speed = SPEEDS.normal;
  // On ice you go on when you let go.
  const icy = mapId === 'thin-ice';

  const people = ['a', 'b'].map((id, i) => {
    const down = new Wire<ServerMessage>(lag);
    const up = new Wire<WireCommand>(lag);
    const map = findMap(mapId);
    if (!map) throw new Error('map is gone');
    return { id, i, down, up, clock: new Clock(), self: new Self(new Grid(map.width, map.height, map.tiles), MAX_AMMO), other: new Track(), move: -1, turnAt: 0, waiting: 0, x: 0, y: 0, ox: NaN, oy: NaN, alive: true, seen: false, begins: 1e9 };
  });
  let now = 0;
  for (const p of people) room.join({ id: p.id, name: p.id, brawler: 'rotem', kit: USUAL_KIT, send: (m) => p.down.send(m, now) });
  for (const p of people) room.handle(p.id, { t: 'play', on: true });
  for (const p of people) room.handle(p.id, { t: 'ready' });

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
        const steered = move < 0 && !icy ? 0 : speed * frame;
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

  test('also on ice', () => {
    const report = run(45, 25, 'thin-ice');
    expect(report.walked).toBeGreaterThan(15);
    expect(report.ownGap).toBeLessThan(0.3);
    expect(report.ownJump).toBeLessThan(0.05);
  });
});
