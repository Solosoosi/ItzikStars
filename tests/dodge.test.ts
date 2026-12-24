// What you dodge on your own screen has to be dodged in the room too, also when the internet is slow.
// And your own shots leave right away, and end up where the room has them.

import { Group } from 'three';
import { describe, expect, test } from 'vitest';
import { bulletOf, Flights, type Prey } from '../client/src/game/flights.ts';
import { Self } from '../client/src/game/self.ts';
import { Particles } from '../client/src/view/particles.ts';
import { DT, HIT_RADIUS, MAX_AMMO } from '../shared/config.ts';
import { USUAL_KIT } from '../shared/kit.ts';
import { distance } from '../shared/math.ts';
import type { Snapshot, WireCommand } from '../shared/protocol.ts';
import { Match } from '../shared/room/match.ts';
import { volleyOf } from '../shared/sim/abilities.ts';
import { drawMap, sandbox } from './helpers.ts';

const FIELD = Array.from({ length: 17 }, (_, y) => (y === 8 ? '...1.....2..........' : '....................'));

/** Delivers everything a bit later. */
class Post<T> {
  private readonly bag: { at: number; what: T }[] = [];
  send(what: T, at: number): void {
    this.bag.push({ at, what });
  }
  take(now: number): T[] {
    const later = this.bag.findIndex((p) => p.at > now);
    return this.bag.splice(0, later < 0 ? this.bag.length : later).map((p) => p.what);
  }
}

function numbers(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

/** Somebody shoots at you while you run up and down. Compares what you see with what the room says. */
function dodge(lag: number, honest: boolean): { shots: number; hits: number; wrong: number } {
  const random = numbers(99 + lag * 1000);
  const match = new Match({
    mode: sandbox(), map: drawMap(FIELD), level: 'easy', seed: 4,
    seats: ['dolev', 'nir'].map((id, team) => ({ name: id, brawler: id === 'nir' ? 'yuval' : id, team, bot: false, kit: { ...USUAL_KIT, star: 1 } })),
  });
  match.world.frozenUntil = 0;
  const [foe, me] = match.world.fighters;
  const self = new Self(match.world.grid, MAX_AMMO);
  const flights = new Flights(match.world.grid, new Group(), new Particles());
  const [up, down] = [new Post<WireCommand>(), new Post<Snapshot>()];
  const touched = new Set<number>();
  const hit = new Set<number>();
  const flying: number[] = [];
  let asked = -1;
  /** You, and it remembers which shot asked. */
  const prey = (id: number): Prey => ({
    you: true,
    bodies: () => {
      asked = id;
      return [{ x: self.x, y: self.y, radius: HIT_RADIUS }];
    },
  });
  flights.onTouch = () => touched.add(asked);
  let [move, turn, seq] = [90, 20, 0];
  for (let step = 0; step < 2400; step++) {
    const time = step * DT;
    // The room.
    for (const command of up.take(time)) match.receive(1, [command]);
    foe.ammo = MAX_AMMO;
    me.hp = me.maxHp;
    if (step % 27 === 0 && step > 30) {
      // Sometimes ahead of you, sometimes not.
      const y = me.y + (move === 90 ? 1 : -1) * random() * 1.4;
      match.receive(0, [[++seq, -1, 0, Math.round(((Math.atan2(y - foe.y, me.x - foe.x) * 180) / Math.PI + 360) * 10) % 3600, 500]]);
    }
    match.step();
    for (const event of match.world.events) {
      if (event.t === 'shot') flying.push(event.id);
      if (event.t === 'gone' && distance(event.x, event.y, me.x, me.y) < 1.2) hit.add(event.id);
    }
    down.send(JSON.parse(JSON.stringify(match.snapshotFor(1))) as Snapshot, time + lag);
    // Your phone.
    for (const s of down.take(time)) {
      const mine = s.f.find((f) => f[0] === 1);
      if (mine) self.update(s.k, mine[1] / 100, mine[2] / 100, mine[3], s.a, s.me);
      for (const event of s.e ?? []) {
        if (event.t !== 'shot') continue;
        const spec = bulletOf(foe.def, event.src);
        if (spec) flights.shoot(event, spec, '#ffffff', () => null, { rush: honest ? DT + self.lead * DT : DT, prey: prey(event.id) });
      }
    }
    if (--turn <= 0) [move, turn] = [me.y < 5 ? 90 : me.y > 12 ? 270 : move === 90 ? 270 : 90, 8 + Math.floor(random() * 26)];
    const number = self.walk(move);
    up.send([number, move], time + lag);
    self.place(DT, move, 0, step);
    flights.update(DT);
  }
  flights.dispose();
  const seen = flying.slice(0, -4);
  return { shots: seen.length, hits: seen.filter((id) => hit.has(id)).length, wrong: seen.filter((id) => hit.has(id) !== touched.has(id)).length };
}

/** You shoot. How far your shot on the screen is from the one in the room, by the time it has been seen for a while. */
function shoot(lag: number, brawler: string): { atOnce: boolean; off: number; left: number } {
  const match = new Match({
    mode: sandbox(), map: drawMap(FIELD), level: 'easy', seed: 4,
    seats: ['nir', brawler].map((id, team) => ({ name: id, brawler: id, team, bot: false, kit: { ...USUAL_KIT, star: 1 } })),
  });
  match.world.frozenUntil = 0;
  const [foe, me] = match.world.fighters;
  // Nobody is in the way.
  Object.assign(foe, { x: 2, y: 2 });
  const { grid } = match.world;
  const flights = new Flights(grid, new Group(), new Particles());
  const [up, down] = [new Post<WireCommand>(), new Post<{ s: Snapshot; bullets: { id: number; x: number; y: number }[] }>()];
  const { attack } = me.def;
  if (attack.kind !== 'shoot') throw new Error('no shot');
  const spot = { x: me.x, y: me.y };
  let atOnce = false;
  let off = 0;
  for (let step = 0; step < 70; step++) {
    const time = step * DT;
    for (const command of up.take(time)) match.receive(1, [command]);
    match.step();
    down.send(JSON.parse(JSON.stringify({ s: match.snapshotFor(1), bullets: match.world.bullets.map(({ id, x, y }) => ({ id, x, y })) })), time + lag);
    if (step === 5) {
      up.send([step + 1, -1, 0, 0, 400], time + lag);
      const spec = bulletOf(me.def, 0);
      for (const { x, y, angle, bend, reach } of volleyOf(grid, spot, attack, 0, 4)) if (spec) flights.expect({ src: 0, x, y, a: angle, c: bend, r: reach }, spec, '#ffffff', () => null, { you: false, bodies: () => [] });
      atOnce = flights.count === (attack.bullets ?? 1);
    } else up.send([step + 1, -1], time + lag);
    for (const { s, bullets } of down.take(time)) {
      for (const event of s.e ?? []) {
        const spec = event.t === 'shot' && bulletOf(me.def, event.src);
        if (event.t === 'shot' && !event.bit && spec && !flights.answer(event, spec)) throw new Error('the room shot something else');
        if (event.t === 'gone') flights.stop(event.id);
      }
      if (step < 5 + 0.55 / DT) continue;
      const mine = (flights as unknown as { bullets: Map<number, { x: number; y: number; offX: number; offY: number }> }).bullets;
      for (const real of bullets) {
        const b = mine.get(real.id);
        if (b) off = Math.max(off, distance(b.x + b.offX, b.y + b.offY, real.x, real.y));
      }
    }
    flights.update(DT);
  }
  const left = flights.count;
  flights.dispose();
  return { atOnce, off, left };
}

describe('your own shots', () => {
  test.each(['dolev', 'goni', 'shaglil', 'yam', 'nitzan'])('%s: they leave at once, and are soon where the room has them', (brawler) => {
    for (const lag of [0, 0.03, 0.09]) {
      const { atOnce, off, left } = shoot(lag, brawler);
      expect(atOnce).toBe(true);
      expect(off).toBeLessThan(0.45);
      expect(left).toBe(0);
    }
  });
});

describe('dodging', () => {
  test('what misses you on your screen also misses you in the room', () => {
    for (const lag of [0.02, 0.05, 0.09]) {
      const { shots, hits, wrong } = dodge(lag, true);
      expect(shots).toBeGreaterThan(60);
      expect(hits).toBeGreaterThan(8);
      expect(shots - hits).toBeGreaterThan(8);
      expect(wrong).toBeLessThan(3);
    }
    // Without the head start, many shots hit somebody who is not there anymore on their own screen.
    expect(dodge(0.09, false).wrong).toBeGreaterThan(12);
  });
});
