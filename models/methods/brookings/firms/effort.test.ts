// SPDX-License-Identifier: EPL-2.0
import { describe, expect, it } from 'vitest';
import { output, UtilityFunction } from '../../../coded/brookings/firms/firms';
import { bestEffort, effortUtility } from './effort';

/*
 * The value methods of Emergence of Firms, alone: the search against the coded port's, which is
 * the legacy Function.maximize ported line by line, and the utility worked out by hand.
 */

const search = (theta: number, othersEffort: number, othersSize: number) =>
  bestEffort.compute(theta, othersEffort, othersSize, 1, 2) as number;
const utility = (theta: number, effort: number, othersEffort: number, othersSize: number) =>
  effortUtility.compute(theta, effort, othersEffort, othersSize, 1, 2) as number;

describe('the best effort for a firm', () => {
  it('is the coded port’s search, probe for probe', () => {
    let seed = 7;
    const next = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 500; i++) {
      const u = new UtilityFunction();
      u.theta = next();
      u.baseEffort = next() * 20;
      u.baseSize = Math.floor(next() * 40);
      expect(search(u.theta, u.baseEffort, u.baseSize)).toBe(u.maximize());
      const e = next();
      expect(utility(u.theta, e, u.baseEffort, u.baseSize)).toBe(u.solveFor(e));
    }
  });

  it('lies inside [0, 1], and is lower with more effort from others to free-ride on', () => {
    const alone = search(0.6, 0, 0);
    expect(alone).toBeGreaterThan(0);
    expect(alone).toBeLessThan(1);
    expect(search(0.6, 10, 20)).toBeLessThan(alone);
  });

  it('weighs a share of output against leisure', () => {
    // Alone, at effort 0.5: output 0.5 + 0.25, all of it the employee's.
    expect(utility(0.5, 0.5, 0, 0)).toBeCloseTo(Math.sqrt(0.75) * Math.sqrt(0.5), 12);
    // With one other member giving 0.5: output 1 + 1, shared by two.
    expect(utility(0.5, 0.5, 0.5, 1)).toBeCloseTo(Math.sqrt(1) * Math.sqrt(0.5), 12);
    expect(output(1)).toBe(2);
  });

  it('uses the returns parameters', () => {
    const constantReturns = effortUtility.compute(0.5, 0.5, 0.5, 1, 0, 2) as number;
    expect(constantReturns).toBeCloseTo(Math.sqrt(0.5) * Math.sqrt(0.5), 12);
  });
});
