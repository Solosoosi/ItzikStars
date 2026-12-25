// Checks everything people add to the game: brawlers and maps.
// When one of these fails, the message says what to fix.

import { describe, expect, test } from 'vitest';
import { template } from '../shared/brawlers/_template.ts';
import { BRAWLERS } from '../shared/brawlers/index.ts';
import type { Ability, BrawlerDef } from '../shared/brawlers/types.ts';
import { abilitiesOf } from '../shared/sim/fighter.ts';
import { worthOf } from '../tools/balance.ts';
import { GEARS } from '../shared/gears.ts';
import { gadgetsOf, withStar } from '../shared/kit.ts';
import { BODY_RADIUS, MAX_AMMO } from '../shared/config.ts';
import { MAPS, mapsFor } from '../shared/maps/index.ts';
import { findMode, MODES } from '../shared/modes/index.ts';
import { distancesTo } from '../shared/sim/paths.ts';
import { Grid } from '../shared/sim/grid.ts';

/** Damage when everything hits one enemy. */
function fullDamage(ability: Ability): number {
  const burn = 'effects' in ability ? (ability.effects?.burn?.damage ?? 0) : 0;
  switch (ability.kind) {
    case 'shoot':
      if (ability.cloud) return ability.damage * (1 + Math.ceil(ability.cloud.stays / ability.cloud.every)) + burn;
      // In every direction at once: at most a quarter of them fits into one person.
      return (ability.farDamage ?? ability.damage) * (ability.bullets ?? 1) * (ability.bursts ?? 1) * ((ability.spread ?? 0) > 270 ? 0.25 : 1) + burn;
    case 'throw':
      return ability.damage * (ability.count ?? 1) + burn + (ability.pool?.damage ?? 0) * Math.min(1, ability.pool?.seconds ?? 0);
    case 'punch':
      return ability.damage * (ability.hits ?? 1) + burn;
    case 'dash':
      return ability.damage + (ability.drops ? ability.drops.damage * ability.drops.count : 0) + burn;
    default:
      return 0;
  }
}

const colors = (value: unknown): string[] =>
  typeof value === 'string'
    ? value.startsWith('#')
      ? [value]
      : []
    : value && typeof value === 'object'
      ? Object.values(value).flatMap(colors)
      : [];

describe.each([...BRAWLERS, template].map((b) => [b.name, b] as [string, BrawlerDef]))('brawler %s', (_, b) => {
  test('has a simple id', () => {
    expect(b.id, 'use only lowercase letters, numbers and dashes, like "big-dan"').toMatch(/^[a-z][a-z0-9-]*$/);
  });

  test('has texts that fit on the card', () => {
    expect(b.name.length, 'the name is too long').toBeLessThanOrEqual(14);
    expect(b.name.trim()).not.toBe('');
    expect(b.title.length, 'the title is too long').toBeLessThanOrEqual(32);
    for (const ability of [...abilitiesOf(b), ...gadgetsOf(b)]) {
      expect(ability.name.trim()).not.toBe('');
      expect(ability.name.length, `"${ability.name}" is too long`).toBeLessThanOrEqual(24);
      expect(ability.description.length, `"${ability.name}" needs a shorter description`).toBeLessThanOrEqual(90);
    }
  });

  test('has Hebrew texts that fit too', () => {
    const { name, title, attack, secondAttack, super: special, otherSupers = [], gadget, secondGadget } = b.hebrew ?? {};
    expect((name ?? '').length, 'the Hebrew name is too long').toBeLessThanOrEqual(14);
    expect((title ?? '').length, 'the Hebrew title is too long').toBeLessThanOrEqual(32);
    if (b.attack.shout) expect(attack?.shout, 'the shout needs Hebrew too').toBeTruthy();
    if (b.super.shout) expect(special?.shout, 'the shout needs Hebrew too').toBeTruthy();
    if (b.gadget?.shout) expect(gadget?.shout, 'the shout needs Hebrew too').toBeTruthy();
    if (b.secondGadget?.shout) expect(secondGadget?.shout, 'the shout needs Hebrew too').toBeTruthy();
    for (const words of [gadget, secondGadget]) {
      expect(words?.name.trim(), 'both gadgets need Hebrew too').toBeTruthy();
      expect(words?.name.length, `"${words?.name}" is too long`).toBeLessThanOrEqual(24);
    }
    for (const [i, { shout, badge }] of (b.otherSupers ?? []).entries()) {
      expect(otherSupers[i]?.name.trim(), 'every super needs Hebrew').toBeTruthy();
      if (shout) expect(otherSupers[i].shout, 'the shout needs Hebrew too').toBeTruthy();
      expect(badge && b.super.badge, 'show on the button which super comes next').toBeTruthy();
    }
    for (const words of [attack, secondAttack, special, gadget, secondGadget, ...otherSupers]) expect((words?.description ?? '').length, `"${words?.name}" needs a shorter description`).toBeLessThanOrEqual(90);
  });

  test('has two gadgets to choose from that are worth pressing, but are no second super', () => {
    const both = gadgetsOf(b);
    expect(both.length, 'every brawler needs two gadgets').toBe(2);
    for (const gadget of both) {
      expect(gadget.recharge, 'the worst ones take 12 seconds, the best ones 20').toBeGreaterThanOrEqual(12);
      expect(gadget.recharge, 'the worst ones take 12 seconds, the best ones 20').toBeLessThanOrEqual(20);
      // A better one never comes back faster than one that is clearly worse.
      for (const other of BRAWLERS.flatMap((o) => gadgetsOf(o).map((g) => ({ g, value: worthOf(o, g) })))) {
        if (worthOf(b, gadget) > other.value + 400) expect(gadget.recharge, `${gadget.name} is better than ${other.g.name}`).toBeGreaterThanOrEqual(other.g.recharge);
      }
      // One that throws and hurts does a bit more than half of a health bar at most.
      expect(fullDamage(gadget), `${gadget.name} is too strong for a gadget`).toBeLessThanOrEqual(3000);
      const worth = worthOf(b, gadget);
      expect(worth, `${gadget.name} does too little`).toBeGreaterThanOrEqual(600);
      expect(worth, `${gadget.name} does too much`).toBeLessThanOrEqual(3200);
      expect(gadget.name, 'they need different names').not.toBe(both.find((other) => other !== gadget)?.name);
    }
  });

  test('has a grudge only against somebody who exists', () => {
    if (b.grudge) expect(BRAWLERS.map((o) => o.id)).toContain(b.grudge.against);
  });

  test('has two star powers with texts that fit', () => {
    for (const { name, description, hebrew, change, perk } of b.stars) {
      for (const words of [{ name, description }, hebrew]) {
        expect(words.name.trim()).not.toBe('');
        expect(words.name.length, `"${words.name}" is too long`).toBeLessThanOrEqual(20);
        expect(words.description.length, `"${words.name}" needs a shorter description`).toBeLessThanOrEqual(80);
      }
      expect(change ?? perk, `"${name}" does nothing`).toBeDefined();
    }
  });

  // With either star power, too.
  test.each([b, withStar(b, 0), withStar(b, 1)])('is not far too strong or weak', (b) => {
    expect(b.hp).toBeGreaterThanOrEqual(3000);
    expect(b.hp).toBeLessThanOrEqual(10000);
    // Whoever has more attacks than the usual 3 gets each of them back faster, and each one does less.
    const magazine = b.ammo ?? MAX_AMMO;
    const share = magazine / MAX_AMMO;
    expect(magazine).toBeGreaterThanOrEqual(1);
    expect(b.reload * share, 'three attacks (or a full magazine) should take 2 to 9 seconds').toBeGreaterThanOrEqual(0.6);
    expect(b.reload * share, 'three attacks (or a full magazine) should take 2 to 9 seconds').toBeLessThanOrEqual(3);
    for (const attack of [b.attack, ...(b.secondAttack ? [b.secondAttack] : [])]) {
      const damage = fullDamage(attack) * share;
      expect(damage, 'one attack (or a third of the magazine) should do 700 to 2400 damage').toBeGreaterThanOrEqual(700);
      expect(damage, 'one attack (or a third of the magazine) should do 700 to 2400 damage').toBeLessThanOrEqual(2400);
      expect(b.super.charge / damage, 'the super should take 2.5 to 10 full attacks').toBeGreaterThanOrEqual(2.5);
      expect(b.super.charge / damage, 'the super should take 2.5 to 10 full attacks').toBeLessThanOrEqual(10);
    }
  });

  test('uses real colors', () => {
    for (const color of colors(b)) expect(color, 'write colors like #ff8800').toMatch(/^#[0-9a-f]{6}$/i);
  });
});

test('blue add-ons have texts that fit', () => {
  for (const { name, description, hebrew } of GEARS) {
    for (const words of [{ name, description }, hebrew]) {
      expect(words.name.length).toBeLessThanOrEqual(18);
      expect(words.description.length, `"${words.name}" needs a shorter description`).toBeLessThanOrEqual(80);
    }
  }
});

test('no two brawlers share an id or a name', () => {
  expect(new Set(BRAWLERS.map((b) => b.id)).size).toBe(BRAWLERS.length);
  expect(new Set(BRAWLERS.map((b) => b.name)).size).toBe(BRAWLERS.length);
});

describe.each(MAPS.map((m) => [m.name, m] as const))('map %s', (_, map) => {
  const grid = new Grid(map.width, map.height, map.tiles);
  const starts = [...map.teamSpawns[0], ...map.teamSpawns[1], ...map.soloSpawns];

  const practice = map.modes.includes('training');

  test('has what its modes need', () => {
    for (const id of map.modes) {
      const mode = findMode(id);
      expect(mode, `there is no mode called "${id}"`).toBeDefined();
      if (mode?.dummies) {
        expect(map.teamSpawns[0].length, 'needs one place marked 1').toBe(1);
        expect(map.teamSpawns[1].length, 'needs one place marked 2 for every dummy').toBe(mode.dummies.length);
      } else if (mode?.teams) {
        const size = mode.size ?? 3;
        expect(map.teamSpawns[0].length, `needs at least ${size} places marked 1`).toBeGreaterThanOrEqual(size);
        expect(map.teamSpawns[1].length).toBe(map.teamSpawns[0].length);
      } else {
        expect(map.soloSpawns.length, 'needs at least 8 places marked P').toBeGreaterThanOrEqual(8);
      }
      if (id === 'football' || id === 'football5') {
        expect(map.goals[0].length, 'needs a goal: mark it with G').toBeGreaterThan(0);
        expect(map.goals[1].length).toBe(map.goals[0].length);
      }
    }
  });

  test.skipIf(practice)('is the same for both teams', () => {
    const turned = [...map.tiles].reverse();
    expect(turned).toEqual(map.tiles);
  });

  test('lets everyone reach everything', () => {
    for (const start of starts) expect(grid.fits(start.x, start.y, BODY_RADIUS), 'somebody starts inside a wall').toBe(true);
    const steps = distancesTo(grid, Math.floor(starts[0].y) * map.width + Math.floor(starts[0].x));
    const goals = [...starts, ...map.boxes, ...map.goals.flat(), grid.nearestFit(map.center.x, map.center.y, BODY_RADIUS)];
    for (const goal of goals) {
      const near = grid.nearestFit(goal.x, goal.y, BODY_RADIUS);
      const tile = Math.floor(near.y) * map.width + Math.floor(near.x);
      expect(steps[tile], `nobody can walk to column ${Math.floor(goal.x) + 1}, row ${Math.floor(goal.y) + 1}`).toBeLessThan(Infinity);
    }
  });
});

test('no two maps share an id or a name', () => {
  // Rooms only say the id, and every screen looks up the map by itself.
  for (const names of [MAPS.map((m) => m.id), MAPS.map((m) => m.name), MAPS.map((m) => m.hebrew)]) {
    expect(names.filter((name, i) => name !== undefined && names.indexOf(name) !== i)).toEqual([]);
  }
});

test('every mode has a map', () => {
  for (const mode of MODES) expect(mapsFor(mode.id).length, `${mode.name} has no map`).toBeGreaterThan(0);
});
