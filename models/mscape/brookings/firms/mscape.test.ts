// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { checkModel, compileModel, generationReport } from '@metascape/spec';
import { describe, expect, it } from 'vitest';
import { firmsModel } from '../../../coded/brookings/firms/firms';
import { expectSameModels, seeds } from '../../../catalog/compare';
import { mscapeSourceOf } from '../../../catalog/mscape';
import { modelsOf } from '../../../catalog/suites';

/*
 * Emergence of Firms, written as an mscape model whose best effort for a firm is a value method,
 * against the coded port. The runs are not the same run, so the comparison is statistical, over
 * 16 seeds; what each turn keeps (every employee in one firm, the firms' efforts and sizes their
 * members', their places in the order of formation) is checked as the model runs.
 */

const [FIRMS] = (await modelsOf('brookings-firms')) as Model[];
const source = mscapeSourceOf(FIRMS!)!;

/** What the test reads of an interpreted agent. */
interface Holder {
  readonly values: unknown[];
  readonly info: { readonly attribute: Map<string, { readonly index: number }> };
  readonly hostCell?: { readonly x: number; readonly y: number };
}
const value = (holder: Holder, attribute: string) =>
  holder.values[holder.info.attribute.get(attribute)!.index] as number;
const members = (root: RootScape, name: string) =>
  root.scapes.find((scape) => scape.name === name)!.members as unknown as Holder[];
const make = (seed: number, employees = 100) =>
  new RootScape(FIRMS!, { seed, parameters: { employees } as never });

describe('Emergence of Firms, written as an mscape model', () => {
  it('passes the checker without a diagnostic, with the suite’s value methods', () => {
    expect([...source.options.methods!.keys()].sort()).toEqual(['bestEffort', 'effortUtility']);
    expect(checkModel(source.model, undefined, source.options.methods)).toEqual([]);
  });

  it('is generated in full', () => {
    const compiled = compileModel(source.model, { ...source.options, execution: 'generated' });
    expect(generationReport(compiled)!.interpreted).toEqual([]);
  });

  it('has the coded port’s parameter and the returns of the legacy utility function', () => {
    expect(Object.keys(firmsModel.parameters)).toEqual(['employees']);
    expect(FIRMS!.parameters.employees!.default).toBe(500);
    expect(FIRMS!.parameters.sigma!.default).toBe(1);
    expect(FIRMS!.parameters.beta!.default).toBe(2);
  });

  it('starts with one firm per employee, in the first slots, in the order of formation', () => {
    const root = make(1);
    const firms = members(root, 'Firms');
    expect(firms).toHaveLength(100);
    expect(root.data.latest('firm.count')).toBe(100);
    expect(firms.map((f) => value(f, 'rank'))).toEqual(firms.map((_, i) => i));
    const slots = firms.map((f) => f.hostCell!.y * 23 + f.hostCell!.x).sort((a, b) => a - b);
    expect(slots).toEqual(firms.map((_, i) => i));
    const employees = members(root, 'Employees');
    for (const e of employees) expect(value(e, 'effort')).toBe(value(e, 'theta'));
  });

  it('keeps every employee in one firm, and each firm’s effort, size and place', () => {
    for (const seed of [2, 3]) {
      const root = make(seed);
      for (let t = 0; t < 150; t++) {
        const before = members(root, 'Employees').map((e) => value(e, 'effort'));
        root.run(1);
        const firms = members(root, 'Firms');
        const employees = members(root, 'Employees');
        // Only the five employees the rule picks (one twentieth) can change their effort.
        expect(
          employees.filter((e, i) => value(e, 'effort') !== before[i]).length,
        ).toBeLessThanOrEqual(5);
        const sizes = firms.map((f) => value(f, 'size'));
        expect(Math.min(...sizes)).toBeGreaterThan(0);
        expect(sizes.reduce((a, b) => a + b, 0)).toBe(100);
        const firmEffort = firms.reduce((a, f) => a + value(f, 'effort'), 0);
        const employeeEffort = employees.reduce((a, e) => a + value(e, 'effort'), 0);
        expect(firmEffort).toBeCloseTo(employeeEffort, 9);
        const ranks = firms.map((f) => value(f, 'rank')).sort((a, b) => a - b);
        expect(ranks).toEqual(firms.map((_, i) => i));
        expect(root.data.latest('firm.count')).toBe(firms.length);
        for (const e of employees) {
          expect(value(e, 'effort')).toBeGreaterThan(0);
          expect(value(e, 'effort')).toBeLessThan(1);
        }
      }
    }
  });

  it('is deterministic by seed', () => {
    const run = (seed: number) => {
      const root = make(seed, 60);
      root.run(40);
      return root.data.toCSV();
    };
    expect(run(3)).toBe(run(3));
    expect(run(3)).not.toBe(run(4));
  });

  it('matches the coded port over 16 seeds', () => {
    expectSameModels({
      coded: firmsModel,
      mscape: FIRMS!,
      seeds: seeds(16),
      periods: [1, 10, 50, 150, 300],
      measures: {
        firms: { coded: 'firms', mscape: 'firm.count', floor: 1 },
        meanSize: { coded: 'firm size.mean', mscape: 'firm.size.mean', floor: 0.05 },
        largest: { coded: 'firm size.max', mscape: 'firm.size.max', floor: 1 },
        sizeSpread: { coded: 'firm size.stdDev', mscape: 'firm.size.stdDev', floor: 0.05 },
        effort: { coded: 'effort.mean', mscape: 'employee.effort.mean', floor: 0.01 },
        unitOutput: {
          coded: 'firm unit output.mean',
          mscape: 'firm.unitOutput.mean',
          floor: 0.02,
        },
        bestUnitOutput: {
          coded: 'firm unit output.max',
          mscape: 'firm.unitOutput.max',
          floor: 0.05,
        },
      },
    });
  }, 120_000);
});
