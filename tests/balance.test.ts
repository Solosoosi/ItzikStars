import { describe, expect, test } from 'vitest';
import { BRAWLERS } from '../shared/brawlers/index.ts';
import { withStar } from '../shared/kit.ts';
import { chances, strength } from '../tools/balance.ts';

describe('fair fights', () => {
  test('two of the same are even, and what one wins the other one loses', () => {
    const [a, b] = BRAWLERS;
    expect(chances(a, a).all).toBeCloseTo(50, 5);
    expect(chances(a, b).all + chances(b, a).all).toBeCloseTo(100, 5);
  });

  test('more health helps, and a quicker reload never hurts', () => {
    for (const def of BRAWLERS) {
      const { all } = strength(def);
      expect(strength({ ...def, hp: def.hp * 1.3 }).all, def.id).toBeGreaterThan(all);
      expect(strength({ ...def, reload: def.reload * 0.7 }).all, def.id).toBeGreaterThanOrEqual(all);
    }
  });

  for (const def of BRAWLERS) {
    test(`${def.id} is not too strong or too weak on paper (npm run balance)`, () => {
      expect(strength(def).all).toBeGreaterThan(42);
      expect(strength(def).all).toBeLessThan(58);
      for (const star of [0, 1] as const) expect(strength(withStar(def, star)).all, `with star power ${star + 1}`).toBeLessThan(66);
    });
  }
});
