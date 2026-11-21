// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { sugarscape } from '../../../coded/metascape/sugarscape/sugarscape';
import { expectSameModels, seeds, type Params } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';

const models = (await modelsOf('metascape-examples')) as Model[];
const mscape = models.find((m) => m.name === 'Sugarscape')!;

const measures = {
  population: { coded: 'population', mscape: 'walker.count', floor: 1 },
  vision: { coded: 'vision.mean', mscape: 'walker.vision.mean', floor: 0.02 },
  metabolism: { coded: 'metabolism.mean', mscape: 'walker.metabolism.mean', floor: 0.02 },
  wealth: { coded: 'wealth.mean', mscape: 'walker.sugar.mean', floor: 1 },
  gini: { coded: 'gini', mscape: 'walker.sugar.gini', floor: 0.01 },
};

describe('Sugarscape (mscape)', () => {
  it('has the coded model s parameters, explorations, charts and live parameter', () => {
    for (const name of Object.keys(sugarscape.parameters)) {
      if (name === 'width' || name === 'height') continue;
      expect(mscape.parameters, name).toHaveProperty(name);
      expect(mscape.parameters[name]!.default, name).toBe(
        (sugarscape.parameters as Params)[name]!.default,
      );
    }
    expect(mscape.parameters['land.width']!.default).toBe(50);
    expect(mscape.parameters['growback']!.live).toBe(true);
    expect(mscape.explorations?.map((e) => e.title)).toEqual(
      sugarscape.explorations?.map((e) => e.title),
    );
    const root = new RootScape(mscape as never, { seed: 1 });
    expect(root.allViews.map((v) => v.title)).toEqual(
      expect.arrayContaining(['Population', 'Wealth distribution', 'Gini coefficient']),
    );
  });

  it('lays out the same sugar landscape as the coded model', () => {
    const capacities = (model: Model, seed: number) => {
      const root = new RootScape(model as never, { seed });
      const land = (root.scapes.find((s) => s.members.length === 2500) as unknown as {
        readonly members: readonly {
          readonly x: number;
          readonly y: number;
          readonly values?: unknown[];
          readonly info?: { readonly attribute: Map<string, { readonly index: number }> };
          readonly capacity?: number;
        }[];
      })!;
      return land.members.map((cell) =>
        cell.info ? cell.values![cell.info.attribute.get('capacity')!.index] : cell.capacity,
      );
    };
    expect(capacities(mscape, 1)).toEqual(capacities(sugarscape, 1));
  });

  it('is deterministic by seed', () => {
    const csv = (seed: number) => {
      const root = new RootScape(mscape as never, { seed });
      root.run(15);
      return root.data.toCSV();
    };
    expect(csv(2)).toBe(csv(2));
    expect(csv(2)).not.toBe(csv(3));
  });

  it('keeps the population with replacement, and records the wealth distribution', () => {
    const root = new RootScape(mscape as never, {
      seed: 2,
      parameters: { replacement: true } as never,
    });
    root.run(120);
    expect(root.data.latest('walker.count')).toBe(400);
    const counts = root.data.distributionCounts('histogram.wealth');
    expect([...counts].reduce((a, b) => a + b, 0)).toBe(400);
  });

  it('matches the coded model over many seeds', { timeout: 180_000 }, () => {
    expectSameModels({
      coded: sugarscape,
      mscape,
      seeds: seeds(20),
      periods: [20, 60, 150],
      measures,
    });
  });

  it('matches it with replacement, and with short sight', { timeout: 180_000 }, () => {
    expectSameModels({
      coded: sugarscape,
      mscape,
      seeds: seeds(16),
      periods: [40, 120],
      measures,
      codedParameters: { replacement: true },
      mscapeParameters: { replacement: true },
    });
    expectSameModels({
      coded: sugarscape,
      mscape,
      seeds: seeds(16),
      periods: [60],
      measures: { population: measures.population, wealth: measures.wealth },
      codedParameters: { visionMin: 1, visionMax: 1 },
      mscapeParameters: { visionMin: 1, visionMax: 1 },
    });
  });
});
