// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import {
  step1,
  step2,
  step3,
  step4,
  step5,
} from '../../../coded/brookings/coordination-game/steps';
import { expectSameModels, seeds, type Params } from '../../../catalog/compare';
import { mscapeSourceOf } from '../../../catalog/mscape';
import { modelsOf } from '../../../catalog/suites';

const steps = (await modelsOf('brookings-coordination-game')) as [
  Model,
  Model,
  Model,
  Model,
  Model,
];
const coded = [step1, step2, step3, step4, step5];

const reds = { coded: 'reds', mscape: 'player.color.red', floor: 8 };
const payoff = { coded: 'payoff.mean', mscape: 'player.payoff.mean', floor: 0.5 };

describe('Coordination Game (mscape)', () => {
  it('has the five steps, each with the coded step s parameters', () => {
    expect(steps.map((m) => m.name)).toEqual(
      [1, 2, 3, 4, 5].map((n) => `Coordination Game: Step ${n}`),
    );
    steps.forEach((model, i) => {
      for (const name of Object.keys(coded[i]!.parameters)) {
        expect((model.parameters as Params)[name]!.default, `${model.name}: ${name}`).toBe(
          (coded[i]!.parameters as Params)[name]!.default,
        );
      }
    });
  });

  it('are overlays: step 2 adds the error, step 4 swaps revision for births and deaths', () => {
    const flat = (model: Model) => mscapeSourceOf(model)!.model;
    const acts = (model: Model) =>
      Object.keys((flat(model).agents!['player'] as { acts: object }).acts);
    expect(acts(steps[1])).toContain('mistake');
    expect(acts(steps[0])).not.toContain('mistake');
    expect(acts(steps[3])).toContain('metabolism');
    expect(acts(steps[3])).not.toContain('update');
    expect(Object.keys(flat(steps[4]).spaces!)).toContain('friends');
  });

  it('are deterministic by seed', () => {
    for (const model of steps) {
      const csv = (seed: number) => {
        const root = new RootScape(model as never, { seed });
        root.run(12);
        return root.data.toCSV();
      };
      expect(csv(2), model.name).toBe(csv(2));
      expect(csv(2), model.name).not.toBe(csv(3));
    }
  });

  it('keep the number of players in steps 1, 2, 3 and 5', () => {
    for (const i of [0, 1, 2, 4]) {
      const root = new RootScape(steps[i] as never, { seed: 5 });
      root.run(30);
      expect(root.data.latest('player.count'), steps[i]!.name).toBe(100);
    }
  });

  it('match the coded steps 1 to 3 and 5 over many seeds', { timeout: 400_000 }, () => {
    expectSameModels({
      coded: step1,
      mscape: steps[0],
      seeds: seeds(24),
      periods: [10, 60],
      measures: { reds },
    });
    for (const i of [1, 2, 4]) {
      expectSameModels({
        coded: coded[i]!,
        mscape: steps[i]!,
        seeds: seeds(24),
        periods: [10, 40],
        measures: { reds, payoff },
        codedParameters: { error: 10 },
        mscapeParameters: { error: 10 },
      });
    }
  });

  it('match the coded step 4, where players reproduce and die', { timeout: 400_000 }, () => {
    expectSameModels({
      coded: step4,
      mscape: steps[3],
      seeds: seeds(30),
      periods: [10, 25, 60],
      measures: { payoff: { ...payoff, floor: 0.4 } },
    });
  });
});
