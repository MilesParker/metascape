// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { cvModelII, cvModelInterGroupRetr } from '../../../coded/brookings/civil-violence/model-ii';
import { expectSameModels, seeds } from '../../../catalog/compare';
import { mscapeSourceOf } from '../../../catalog/mscape';
import { modelsOf } from '../../../catalog/suites';

const models = (await modelsOf('brookings-civil-violence')) as Model[];
const named = (name: string) => models.find((m) => m.name === name)!;
const modelII = named('Civil Violence: Model II');
const interGroup = named('Civil Violence: Model II (CVModelInterGroup)');
const retaliation = named('Civil Violence: Model II with Retaliation (CVModelInterGroupRetr)');

const measures = {
  active: { coded: 'Active', mscape: 'citizen.state.active', floor: 3 },
  blue: { coded: 'Blue', mscape: 'citizen.group.blue', floor: 25 },
  green: { coded: 'Green', mscape: 'citizen.group.green', floor: 25 },
  legitimacy: {
    coded: 'Blue Legitimacy',
    mscape: 'civilViolenceII.blueLegitimacy.mean',
    floor: 0.04,
  },
};

describe('Civil Violence Model II, written in mscape models', () => {
  it('is in the suite with the legacy classes beside it, and offers its runs as run specs', () => {
    expect(modelII.runs!.map((run) => run.name)).toEqual([
      'Run 1',
      'Runs 2 and 3',
      'Runs 4a and 4b',
    ]);
    expect(modelII.runs![2]!.parameters).toMatchObject({
      initialCopDensity: 0.04,
      legitimacy: 0.8,
    });
    for (const model of [modelII, interGroup, retaliation]) {
      expect(model.provenance?.lineage?.at(-1)?.source).toMatch(/^edu\.brook\.cv\./);
      expect(model.provenance?.references?.[0]?.citation).toMatch(/^Epstein/);
    }
    // It is an overlay of Model I, and the retaliation model an overlay of it.
    const flat = (m: Model) => mscapeSourceOf(m)!.model;
    expect(Object.keys(flat(modelII).agents!)).toEqual(['site', 'citizen', 'cop', 'history']);
    expect(Object.keys(flat(retaliation).agents!['citizen'] as object)).toContain('acts');
  });

  it('runs, charts only recorded series, and is deterministic per seed', () => {
    const csv = (seed: number) => {
      const root = new RootScape(modelII as never, {
        seed,
        parameters: { 'lattice.width': 20, 'lattice.height': 20 } as never,
      });
      root.run(20);
      for (const view of root.allViews) {
        if (view.type === 'timeSeries')
          for (const id of view.series) expect(() => root.data.get(id)).not.toThrow();
      }
      return root.data.toCSV();
    };
    expect(csv(3)).toBe(csv(3));
    expect(csv(3)).not.toBe(csv(4));
  });

  it('starts the recorded legitimacies at their initial values, and changes them with the kills', () => {
    const root = new RootScape(modelII as never, {
      seed: 2,
      parameters: { initialBlueLegitimacy: 0.7 } as never,
    });
    root.run(1);
    expect(root.data.latest('civilViolenceII.blueLegitimacy.mean')).toBeCloseTo(0.7);
    root.run(3);
    expect(root.data.latest('civilViolenceII.blueLegitimacy.mean')).toBeLessThan(0.7);
  });

  it(
    'has the coded model s figures: active, blue, green and the legitimacy history',
    { timeout: 400_000 },
    () => {
      expectSameModels({
        coded: cvModelII,
        mscape: modelII,
        seeds: seeds(24),
        periods: [1, 5, 20],
        measures,
      });
    },
  );

  it('and with retaliation, and with cops (Runs 4a and 4b)', { timeout: 400_000 }, () => {
    expectSameModels({
      coded: cvModelInterGroupRetr,
      mscape: retaliation,
      seeds: seeds(20),
      periods: [1, 5, 20],
      measures: { active: measures.active, blue: measures.blue },
    });
    expectSameModels({
      coded: cvModelII,
      mscape: modelII,
      seeds: seeds(16),
      periods: [5, 20],
      measures: { active: measures.active },
      codedParameters: { initialCopDensity: 0.04 },
      mscapeParameters: { initialCopDensity: 0.04 },
    });
  });
});
