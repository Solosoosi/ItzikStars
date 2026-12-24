import { Group } from 'three';
import { expect, test } from 'vitest';
import { bulletOf, Flights, throwOf } from '../client/src/game/flights.ts';
import { Particles } from '../client/src/view/particles.ts';
import { BRAWLERS } from '../shared/brawlers/index.ts';
import type { Source } from '../shared/sim/events.ts';
import { abilityOf } from '../shared/sim/fighter.ts';
import { Grid } from '../shared/sim/grid.ts';

test('every bullet on the screen ends, whatever the frame rate', () => {
  const grid = new Grid(40, 40, new Array(1600).fill(0));
  for (const fps of [23, 30, 59.94, 60, 90, 120, 144]) {
    const flights = new Flights(grid, new Group(), new Particles());
    let id = 0;
    for (const def of BRAWLERS) {
      for (const src of [0, 1, 2, 3, 4, 6, 7] as Source[]) {
        const spec = bulletOf(def, src);
        for (let a = 0; spec && a < 360; a += 45) flights.shoot({ t: 'shot', id: id++, by: 0, src, x: 20, y: 20, a }, spec, '#ffffff');
        const piece = bulletOf(def, src, true);
        for (let a = 0; piece && a < 360; a += 45) flights.shoot({ t: 'shot', id: id++, by: 0, src, x: 20, y: 20, a, bit: 1 }, piece, '#ffffff');
      }
    }
    expect(flights.count).toBeGreaterThan(20);
    for (let n = 0; n < fps * 6; n++) flights.update(1 / fps);
    expect(flights.count).toBe(0);
    flights.dispose();
  }
});

test('something that comes back follows whoever threw it, until it is in the hand', () => {
  const flights = new Flights(new Grid(40, 40, new Array(1600).fill(0)), new Group(), new Particles());
  const spec = { damage: 1, range: 5, speed: 10, returns: true, look: { shape: 'dumbbell', color: '#2b2b38' } } as const;
  const home = { x: 20, y: 20 };
  flights.shoot({ t: 'shot', id: 1, by: 0, src: 0, x: 20, y: 20, a: 0 }, spec, '#ffffff', () => home);
  for (let n = 0; n < 18; n++) flights.update(1 / 60);
  flights.turnBack(1, 23, 20);
  for (let n = 0; n < 10; n++) {
    home.y += 0.05;
    flights.update(1 / 60);
  }
  expect(flights.count).toBe(1);
  for (let n = 0; n < 12; n++) flights.update(1 / 60);
  expect(flights.count).toBe(0);
  // The owner is out: nobody is there to catch it.
  flights.shoot({ t: 'shot', id: 2, by: 0, src: 0, x: 20, y: 20, a: 0 }, spec, '#ffffff', () => null);
  flights.turnBack(2, 23, 20);
  flights.update(1 / 60);
  expect(flights.count).toBe(0);
  flights.dispose();
});

test('knows what every attack and super looks like in the air', () => {
  for (const def of BRAWLERS) {
    for (const src of [0, 1, 3, 4, 6, 7] as const) {
      const ability = abilityOf(def, src);
      if (ability.kind === 'shoot') expect(bulletOf(def, src)).toBe(ability);
      if (ability.kind === 'throw') expect(throwOf(def, src)).toBe(ability);
      if (ability.kind === 'summon') expect(bulletOf(def, 2)).toBe(ability.weapon ?? null);
      const flies = ability.kind === 'summon' ? ability.weapon : ability;
      if (flies && 'look' in flies && flies.look.shape === 'friend') expect(BRAWLERS.map((b) => b.id)).toContain(flies.look.friend);
    }
  }
});
