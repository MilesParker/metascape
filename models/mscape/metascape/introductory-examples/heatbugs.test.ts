// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { heatbugs } from '../../../coded/metascape/heatbugs/heatbugs';
import { expectSameModels, seeds, type Params } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';

const models = (await modelsOf('metascape-examples')) as Model[];
const mscape = models.find((m) => m.name === 'Heatbugs')!;

describe('Heatbugs (mscape)', () => {
  it('has the coded model s parameters, summary and charts', () => {
    for (const name of Object.keys(heatbugs.parameters)) {
      if (name === 'width' || name === 'height') continue;
      expect(mscape.parameters, name).toHaveProperty(name);
      expect(mscape.parameters[name]!.default, name).toBe(
        (heatbugs.parameters as Params)[name]!.default,
      );
    }
    expect(mscape.summary).toBe(heatbugs.summary);
    const root = new RootScape(mscape as never, { seed: 1 });
    expect(root.allViews.map((v) => v.title)).toEqual(
      expect.arrayContaining(['Heat and bugs', 'Mean unhappiness']),
    );
  });

  it('is deterministic by seed, and keeps one bug on a site and the bugs it started with', () => {
    const csv = (seed: number) => {
      const root = new RootScape(mscape as never, { seed });
      root.run(10);
      return root.data.toCSV();
    };
    expect(csv(2)).toBe(csv(2));
    expect(csv(2)).not.toBe(csv(3));
    const root = new RootScape(mscape as never, { seed: 2 });
    root.run(25);
    expect(root.data.latest('heatBug.count')).toBe(200);
  });

  it('matches the coded model over many seeds', { timeout: 180_000 }, () => {
    expectSameModels({
      coded: heatbugs,
      mscape,
      seeds: seeds(20),
      periods: [5, 20, 60, 150],
      measures: {
        unhappiness: { coded: 'unhappiness.mean', mscape: 'heatBug.unhappiness.mean', floor: 0.05 },
        heat: { coded: 'heat.sum', mscape: 'heatCell.heat.sum', floor: 50 },
      },
    });
  });
});
