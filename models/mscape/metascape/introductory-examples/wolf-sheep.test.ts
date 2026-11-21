// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { wolfSheep } from '../../../coded/metascape/wolf-sheep/wolf-sheep';
import { expectSameModels, seeds, type Params } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';

const models = (await modelsOf('metascape-examples')) as Model[];
const mscape = models.find((m) => m.name === 'Wolf Sheep Predation')!;

describe('Wolf Sheep Predation (mscape)', () => {
  it('has the coded model s parameters, live parameters, explorations and summary', () => {
    for (const name of Object.keys(wolfSheep.parameters)) {
      if (name === 'width' || name === 'height') continue;
      expect(mscape.parameters, name).toHaveProperty(name);
      expect(mscape.parameters[name]!.default, name).toBe(
        (wolfSheep.parameters as Params)[name]!.default,
      );
      expect(mscape.parameters[name]!.live, name).toBe(
        (wolfSheep.parameters as Params)[name]!.live,
      );
    }
    expect(mscape.explorations?.map((e) => e.title)).toEqual(
      wolfSheep.explorations?.map((e) => e.title),
    );
    expect(mscape.summary).toBe(wolfSheep.summary);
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

  it('stops when no sheep and no wolves are left, and not before', () => {
    const none = new RootScape(mscape as never, {
      seed: 4,
      parameters: { initialSheep: 0, initialWolves: 0 } as never,
    });
    none.run(5);
    expect(none.period).toBeLessThan(5);
    // Only the wolves gone does not stop it.
    const sheepOnly = new RootScape(mscape as never, {
      seed: 4,
      parameters: { initialSheep: 20, initialWolves: 0 } as never,
    });
    sheepOnly.run(5);
    expect(sheepOnly.period).toBe(5);
  });

  it('matches the coded model over many seeds', { timeout: 240_000 }, () => {
    expectSameModels({
      coded: wolfSheep,
      mscape,
      seeds: seeds(24),
      periods: [5, 20, 40, 80, 150],
      measures: {
        sheep: { coded: 'sheep', mscape: 'sheep.count', floor: 1 },
        wolves: { coded: 'wolves', mscape: 'wolf.count', floor: 1 },
        grass: { coded: 'grass', mscape: 'patch.grown', floor: 5 },
      },
    });
  });

  it('matches it with fast-growing grass and lean wolves', { timeout: 240_000 }, () => {
    for (const parameters of [{ grassRegrowth: 5 }, { wolfGain: 8 }]) {
      expectSameModels({
        coded: wolfSheep,
        mscape,
        seeds: seeds(16),
        periods: [30, 100],
        measures: {
          sheep: { coded: 'sheep', mscape: 'sheep.count', floor: 1 },
          wolves: { coded: 'wolves', mscape: 'wolf.count', floor: 1 },
        },
        codedParameters: parameters,
        mscapeParameters: parameters,
      });
    }
  });
});
