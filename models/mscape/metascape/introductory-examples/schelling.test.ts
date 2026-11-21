// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { schelling } from '../../../coded/metascape/schelling/schelling';
import { expectSameModels, seeds, type Params } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';

const models = (await modelsOf('metascape-examples')) as Model[];
const mscape = models.find((m) => m.name === 'Schelling segregation')!;

const make = (seed: number, parameters: object = {}) =>
  new RootScape(mscape as never, { seed, parameters: parameters as never });

describe('Schelling segregation (mscape)', () => {
  it('has the coded model s parameters, explorations and chart series', () => {
    // The lattice's sizes and its border rule are attributes of the town.
    for (const name of ['density', 'ratio', 'tolerance']) {
      expect(mscape.parameters).toHaveProperty(name);
      expect(mscape.parameters[name]!.default).toBe(
        (schelling.parameters as Params)[name]!.default,
      );
    }
    expect(mscape.parameters['town.width']!.default).toBe(40);
    expect(mscape.parameters['town.periodic']!.default).toBe(false);
    expect(mscape.explorations?.map((e) => e.title)).toEqual(
      schelling.explorations?.map((e) => e.title),
    );
    expect(mscape.summary).toBe(schelling.summary);
  });

  it('is deterministic by seed', () => {
    const csv = (seed: number) => {
      const root = make(seed);
      root.run(10);
      return root.data.toCSV();
    };
    expect(csv(1)).toBe(csv(1));
    expect(csv(1)).not.toBe(csv(2));
  });

  it('puts the ratio of the residents in the first group, and one resident on a site', () => {
    const root = make(3, { ratio: 0.3, density: 0.5 });
    const residents = root.findScape('Residents') as unknown as {
      readonly members: readonly {
        readonly values: unknown[];
        readonly info: { readonly attributes: readonly { readonly id: string }[] };
      }[];
    };
    const group = residents.members[0]!.info.attributes.findIndex((a) => a.id === 'group');
    expect(residents.members).toHaveLength(800);
    expect(residents.members.filter((m) => m.values[group] === 'groupA')).toHaveLength(240);
  });

  it('stops once nobody is unhappy', () => {
    const root = make(5);
    root.run(100);
    expect(root.data.latest('resident.unhappy')).toBe(0);
    expect(root.period).toBeLessThan(100);
  });

  it('matches the coded model over many seeds', { timeout: 120_000 }, () => {
    expectSameModels({
      coded: schelling,
      mscape,
      seeds: seeds(30),
      periods: [1, 5, 20],
      measures: {
        unhappy: { coded: 'unhappy', mscape: 'resident.unhappy', floor: 2 },
        like: { coded: 'like.mean', mscape: 'resident.likeShare.mean', floor: 0.002 },
      },
    });
    // A crowded city (the exploration): the same too.
    expectSameModels({
      coded: schelling,
      mscape,
      seeds: seeds(20),
      periods: [10],
      measures: { like: { coded: 'like.mean', mscape: 'resident.likeShare.mean', floor: 0.002 } },
      codedParameters: { density: 0.97 },
      mscapeParameters: { density: 0.97 },
    });
  });
});
