// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import {
  classesFigure6,
  classesFigure7,
  classesFigure8,
  classesFigure9,
  classesModelTwo,
  classesPeyton,
} from '../../../coded/brookings/classes/models';
import { expectSameModels, seeds } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';

const models = (await modelsOf('brookings-classes')) as Model[];
const named = (name: string) => models.find((m) => m.name === name)!;
const two = named('Emergence of Classes: Model Two');
const peyton = named('Emergence of Classes: Model Peyton');

const measures = {
  low: { coded: 'low', mscape: 'bargainer.demand.low', floor: 1.5 },
  medium: { coded: 'medium', mscape: 'bargainer.demand.medium', floor: 1.5 },
  high: { coded: 'high', mscape: 'bargainer.demand.high', floor: 1.5 },
};

const figure = (...rest: [string, unknown][]) =>
  Object.fromEntries([['minimumMemorySize', 20], ['maximumMemorySize', 20], ...rest]);

describe('Emergence of Classes, Models Two and Peyton, written in mscape models', () => {
  it('offers the figures as run specs of Model Two, and Model Peyton beside it', () => {
    expect(two.runs!.map((run) => run.name)).toEqual([
      'Figure 6',
      'Figure 7',
      'Figure 8',
      'Figure 9',
    ]);
    expect(two.runs![2]!.parameters).toMatchObject({
      randomStrategyProbability: 0.2,
      lightInterLow: true,
      darkInterHigh: true,
      minimumMemorySize: 20,
    });
    expect(peyton.parameters['lowPayoff']!.default).toBe(0.1);
    expect(two.provenance?.portedFrom).toBe('Ascape 5.6.1, edu.brook.classes.BargainingModelTwo');
  });

  it('give each agent a tag, and remember opponents of its own tag and of the other', () => {
    const root = new RootScape(two as never, { seed: 3 });
    root.run(5);
    expect(root.data.latest('bargainer.tag.light') + root.data.latest('bargainer.tag.dark')).toBe(
      100,
    );
    const again = new RootScape(two as never, { seed: 3 });
    again.run(5);
    expect(again.data.toCSV()).toBe(root.data.toCSV());
  });

  it('match the coded Model Two and Model Peyton over many seeds', { timeout: 400_000 }, () => {
    expectSameModels({
      coded: classesModelTwo,
      mscape: two,
      seeds: seeds(20),
      periods: [10, 30, 80],
      measures,
    });
    expectSameModels({
      coded: classesPeyton,
      mscape: peyton,
      seeds: seeds(20),
      periods: [10, 30],
      measures,
    });
  });

  it('and Figures 6 to 9', { timeout: 600_000 }, () => {
    const each: [typeof classesFigure6, Record<string, unknown>][] = [
      [classesFigure6, figure(['randomStrategyProbability', 0.05])],
      [classesFigure7, figure(['randomStrategyProbability', 0.05], ['lightIntraHighLow', true])],
      [
        classesFigure8,
        figure(
          ['randomStrategyProbability', 0.2],
          ['lightInterLow', true],
          ['darkInterHigh', true],
        ),
      ],
      [
        classesFigure9,
        figure(
          ['randomStrategyProbability', 0.05],
          ['lightInterLow', true],
          ['darkInterHigh', true],
          ['lightIntraHighLow', true],
        ),
      ],
    ];
    for (const [coded, parameters] of each) {
      expectSameModels({
        coded,
        mscape: two,
        seeds: seeds(16),
        periods: [5, 30],
        measures,
        codedParameters: {},
        mscapeParameters: parameters,
      });
    }
  });
});
