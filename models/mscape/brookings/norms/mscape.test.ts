// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { norms } from '../../../coded/brookings/norms/norms';
import { expectSameModels, seeds, type Params } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';

const [mscape] = (await modelsOf('brookings-norms')) as [Model];

describe('Norms (mscape)', () => {
  it('has the coded model s parameters (the ring is a lattice of agents), explorations and views', () => {
    for (const name of Object.keys(norms.parameters)) {
      expect(mscape.parameters, name).toHaveProperty(name);
      expect(mscape.parameters[name]!.default, name).toBe(
        (norms.parameters as Params)[name]!.default,
      );
    }
    expect(mscape.parameters['ring.width']!.default).toBe(191);
    const root = new RootScape(mscape as never, { seed: 1 });
    expect(root.allViews.map((v) => v.title)).toEqual(
      expect.arrayContaining(['Strategy', 'Radius', 'Sampling radius', 'Norms held']),
    );
  });

  it('is deterministic by seed, and starts locked in on norm 0 when asked', () => {
    const csv = (seed: number) => {
      const root = new RootScape(mscape as never, { seed });
      root.run(10);
      return root.data.toCSV();
    };
    expect(csv(2)).toBe(csv(2));
    expect(csv(2)).not.toBe(csv(3));
    const locked = new RootScape(mscape as never, {
      seed: 2,
      parameters: { lockIn: true } as never,
    });
    expect(locked.data.latest('normCell.strategy.norm0')).toBe(191);
    expect(locked.data.latest('normCell.strategy.norm1')).toBe(0);
  });

  // The legacy model draws as many agents as there are with replacement each period, so that
  // some act twice and some not at all; here each acts once, which shows in the first periods
  // (the radii shrink a little faster) and not once the model has settled.
  it('matches the coded model over many seeds, once it has settled', { timeout: 240_000 }, () => {
    expectSameModels({
      coded: norms,
      mscape,
      seeds: seeds(24),
      periods: [20, 60, 200, 600],
      measures: {
        radius: { coded: 'radius.mean', mscape: 'normCell.radius.mean', floor: 0.02 },
        widest: { coded: 'radius.max', mscape: 'normCell.radius.max', floor: 1 },
        spread: { coded: 'radius.stdDev', mscape: 'normCell.radius.stdDev', floor: 0.05 },
        norm0: { coded: 'strategy0', mscape: 'normCell.strategy.norm0', floor: 5 },
      },
    });
  });

  it('matches it with more noise, and locked in', { timeout: 240_000 }, () => {
    for (const parameters of [{ ambientNoise: 0.15 }, { lockIn: true }]) {
      expectSameModels({
        coded: norms,
        mscape,
        seeds: seeds(16),
        periods: [60, 300],
        measures: {
          radius: { coded: 'radius.mean', mscape: 'normCell.radius.mean', floor: 0.02 },
          norm0: { coded: 'strategy0', mscape: 'normCell.strategy.norm0', floor: 5 },
        },
        codedParameters: parameters,
        mscapeParameters: parameters,
      });
    }
  });
});
