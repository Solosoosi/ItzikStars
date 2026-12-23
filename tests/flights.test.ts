import { Group } from 'three';
import { expect, test } from 'vitest';
import { bulletOf, Flights, throwOf } from '../client/src/game/flights.ts';
import { Particles } from '../client/src/view/particles.ts';
import { BRAWLERS } from '../shared/brawlers/index.ts';
import type { Source } from '../shared/sim/events.ts';
import { Grid } from '../shared/sim/grid.ts';

test('every bullet on the screen ends, whatever the frame rate', () => {
  const grid = new Grid(40, 40, new Array(1600).fill(0));
  for (const fps of [23, 30, 59.94, 60, 90, 120, 144]) {
    const flights = new Flights(grid, new Group(), new Particles());
    let id = 0;
    for (const def of BRAWLERS) {
      for (const src of [0, 1, 2] as Source[]) {
        const spec = bulletOf(def, src);
        for (let a = 0; spec && a < 360; a += 45) flights.shoot({ t: 'shot', id: id++, by: 0, src, x: 20, y: 20, a }, spec, '#ffffff');
      }
    }
    expect(flights.count).toBeGreaterThan(20);
    for (let n = 0; n < fps * 6; n++) flights.update(1 / fps);
    expect(flights.count).toBe(0);
    flights.dispose();
  }
});

test('knows what every attack and super looks like in the air', () => {
  for (const def of BRAWLERS) {
    for (const [src, ability] of [[0, def.attack], [1, def.super], [3, def.secondAttack ?? def.attack]] as const) {
      if (ability.kind === 'shoot') expect(bulletOf(def, src)).toBe(ability);
      if (ability.kind === 'throw') expect(throwOf(def, src)).toBe(ability);
      if (ability.kind === 'summon') expect(bulletOf(def, 2)).toBe(ability.weapon);
      const flies = ability.kind === 'summon' ? ability.weapon : ability;
      if ('look' in flies && flies.look.shape === 'friend') expect(BRAWLERS.map((b) => b.id)).toContain(flies.look.friend);
    }
  }
});
