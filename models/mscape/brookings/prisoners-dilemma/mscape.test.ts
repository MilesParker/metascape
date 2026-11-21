// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { pd2d, pd2dCellular, pd2dDemo } from '../../../coded/brookings/prisoners-dilemma/models';
import { expectSameModels, seeds, type Params } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';
import { mscapeSourceOf } from '../../../catalog/mscape';

const [pd2dMscape, smallWorld, cellular, demo] = (await modelsOf(
  'brookings-prisoners-dilemma',
)) as [Model, Model, Model, Model];

const measures = {
  cooperate: { coded: 'Cooperate', mscape: 'player.strategy.cooperate', floor: 2 },
  defect: { coded: 'Defect', mscape: 'player.strategy.defect', floor: 2 },
  wealth: { coded: 'Overall Wealth.mean', mscape: 'player.wealth.mean', floor: 1 },
};

describe("Demographic Prisoner's Dilemma (mscape)", () => {
  it('has the four models, with the coded ones parameters and their statistics', () => {
    expect([pd2dMscape, smallWorld, cellular, demo].map((m) => m.name)).toEqual([
      'Demographic PD: PD2D',
      'Demographic PD: PD2DSmallWorld',
      'Demographic PD: PD2DCellular',
      'Demographic PD: PD2DDemo',
    ]);
    for (const name of Object.keys(pd2d.parameters)) {
      if (name.startsWith('lattice')) continue;
      expect((pd2dMscape.parameters as Params)[name]!.default, name).toBe(
        (pd2d.parameters as Params)[name]!.default,
      );
    }
    expect(pd2dMscape.parameters['environment.width']!.default).toBe(20);
    expect(demo.parameters['environment.width']!.default).toBe(30);
    const root = new RootScape(pd2dMscape as never, { seed: 1 });
    expect(root.data.series.map((s) => s.id)).toEqual(
      expect.arrayContaining([
        'player.wealth@strategy=cooperate.mean',
        'player.age@strategy=defect.mean',
        'player.age.mean',
      ]),
    );
    // PD2DDemo records no ages.
    expect(
      new RootScape(demo as never, { seed: 1 }).data.series.some((s) =>
        s.id.startsWith('player.age'),
      ),
    ).toBe(false);
  });

  it('are overlays of PD2D: the others differ in what the legacy classes differ in', () => {
    const flat = (model: Model) => mscapeSourceOf(model)!.model;
    const lattice = (model: Model) =>
      flat(model).spaces!['environment'] as unknown as Record<string, unknown>;
    expect(lattice(smallWorld)).toEqual(lattice(pd2dMscape));
    expect(lattice(cellular)).toMatchObject({ neighborhood: 'moore', borderRule: 'aperiodic' });
    expect(flat(demo).agents).toEqual(flat(pd2dMscape).agents);
  });

  it('are deterministic by seed', () => {
    const csv = (seed: number) => {
      const root = new RootScape(pd2dMscape as never, { seed });
      root.run(15);
      return root.data.toCSV();
    };
    expect(csv(2)).toBe(csv(2));
    expect(csv(2)).not.toBe(csv(3));
    // PD2DSmallWorld has PD2D's rules and lattice, so with a seed it is the same run.
    const run = (model: Model) => {
      const root = new RootScape(model as never, { seed: 4 });
      root.run(10);
      return root.data.toCSV();
    };
    expect(run(smallWorld)).toBe(run(pd2dMscape));
  });

  it('match the coded PD2D over many seeds', { timeout: 240_000 }, () => {
    expectSameModels({
      coded: pd2d,
      mscape: pd2dMscape,
      seeds: seeds(24),
      periods: [5, 20, 60],
      measures,
    });
  });

  it('match the coded PD2DCellular and PD2DDemo too', { timeout: 240_000 }, () => {
    expectSameModels({
      coded: pd2dCellular,
      mscape: cellular,
      seeds: seeds(20),
      periods: [20, 50],
      measures,
    });
    expectSameModels({
      coded: pd2dDemo,
      mscape: demo,
      seeds: seeds(16),
      periods: [20, 50],
      measures,
    });
  });
});
