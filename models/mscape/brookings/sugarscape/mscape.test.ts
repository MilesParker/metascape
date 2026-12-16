// SPDX-License-Identifier: EPL-2.0
import { type Model, type ModelCode, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { capacityAt, MAX_SUGAR, SUGAR_PEAKS } from '../../../coded/brookings/sugarscape/cells';
import { gasII1, gasII2, gasII3 } from '../../../coded/brookings/sugarscape/chapter-2';
import { mscapeSourceOf } from '../../../catalog/mscape';
import { suiteLoaders } from '../../../catalog/suites';

const [gasII1Mscape, gasII2Mscape, gasII3Mscape] = (await suiteLoaders['brookings-sugarscape']!())
  .models as [Model, Model, Model];

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/*
 * The mscape version of II-1, II-2 and II-3 against the coded ports. The runs are not the same
 * run (the random draws are made in other places and orders), so the comparison is statistical:
 * over the same seeds, the means and the spread of the statistics the charts show.
 */

/** What the test reads of an interpreted cell. */
interface MscapeCell {
  readonly x: number;
  readonly y: number;
  readonly values: unknown[];
  readonly info: { readonly attribute: Map<string, { readonly index: number }> };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- models differ in their schemas
type AnyModel = ModelCode<any>;

/** The series the two versions record, by what they measure. */
const CODED = { population: 'population', sugar: 'sugar.mean', vision: 'vision.mean' } as const;
const MSCAPE = {
  population: 'sugarAgent.count',
  sugar: 'sugarAgent.sugar.mean',
  vision: 'sugarAgent.vision.mean',
} as const;
type Measure = keyof typeof CODED;

const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const deviation = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};

/** What a model's statistics were at the given periods, one value per seed. */
function observe(
  model: AnyModel,
  series: Record<Measure, string>,
  seedList: number[],
  periods: number[],
): Record<number, Record<Measure, number[]>> {
  const seen: Record<number, Record<Measure, number[]>> = {};
  for (const period of periods) seen[period] = { population: [], sugar: [], vision: [] };
  for (const seed of seedList) {
    const root = new RootScape(model, { seed });
    let at = 0;
    for (const period of periods) {
      root.run(period - at);
      at = period;
      for (const measure of ['population', 'sugar', 'vision'] as const) {
        seen[period]![measure].push(root.data.latest(series[measure])!);
      }
    }
  }
  return seen;
}

/**
 * The means differ by at most 3.5 standard errors of the difference (the two-sample statistic;
 * a wrong rule would be many times that: the population is 400 and its seed-to-seed spread
 * about 7), and the spreads by at most a factor of 3 (the 99% range of a ratio of two
 * deviations from 10 runs each is about 0.43 to 2.3).
 */
function expectSameStatistics(
  coded: number[],
  mscape: number[],
  what: string,
  floor: number,
): void {
  const standardError = Math.sqrt(
    deviation(coded) ** 2 / coded.length + deviation(mscape) ** 2 / mscape.length,
  );
  const difference = Math.abs(mean(coded) - mean(mscape));
  expect(difference, `${what}: means ${mean(coded)} and ${mean(mscape)}`).toBeLessThanOrEqual(
    3.5 * Math.max(standardError, floor),
  );
  const ratio = deviation(mscape) / Math.max(deviation(coded), floor);
  expect(ratio, `${what}: spreads ${deviation(coded)} and ${deviation(mscape)}`).toBeGreaterThan(
    1 / 3,
  );
  expect(ratio, `${what}: spreads ${deviation(coded)} and ${deviation(mscape)}`).toBeLessThan(3);
}

function compare(
  coded: AnyModel,
  mscape: AnyModel,
  seedList: number[],
  periods: number[],
  floors: Record<Measure, number>,
): void {
  const a = observe(coded, CODED, seedList, periods);
  const b = observe(mscape, MSCAPE, seedList, periods);
  for (const period of periods) {
    for (const measure of ['population', 'sugar', 'vision'] as const) {
      expectSameStatistics(
        a[period]![measure],
        b[period]![measure],
        `${measure} at period ${period}`,
        floors[measure],
      );
    }
  }
}

// The floors keep a statistic with almost no spread (mean vision, to two decimals) from making
// the test ask for exact agreement: 1 agent, 1 sugar, 0.02 vision.
const FLOORS = { population: 1, sugar: 1, vision: 0.02 };

describe('the mscape version of II-1 to II-3', () => {
  it('lay out the same sugar landscape as the coded port', () => {
    const root = new RootScape(gasII1Mscape, { seed: 1 });
    const grid = root.scapes.find((scape) => scape.name === 'Sugar Lattice')!;
    const cells = grid.members as unknown as MscapeCell[];
    expect(cells).toHaveLength(2500);
    const index = cells[0]!.info.attribute.get('capacity')!.index;
    for (const cell of cells) {
      // The coded map rounds in Java's single precision; the two agree on all 2,500 cells.
      const expected = capacityAt(cell.x, cell.y, 50, 50, SUGAR_PEAKS, 0.004, MAX_SUGAR);
      expect([cell.x, cell.y, cell.values[index]]).toEqual([cell.x, cell.y, expected]);
    }
  });

  it('have the same landscape in II-1, II-2 and II-3, and repeat with a seed', () => {
    const run = (model: AnyModel, seed: number) => {
      const root = new RootScape(model, { seed });
      root.run(10);
      return root.data.toCSV();
    };
    expect(run(gasII2Mscape, 4)).toBe(run(gasII2Mscape, 4));
    expect(run(gasII2Mscape, 4)).not.toBe(run(gasII2Mscape, 5));
    // II-3 has II-2's rules, so with a seed it is the same run.
    expect(run(gasII3Mscape, 4)).toBe(run(gasII2Mscape, 4));
  });

  it('are overlays: II-2 differs from II-1 by its growback rule, and II-3 from II-2 by its name', () => {
    const flat = (model: Model) => mscapeSourceOf(model)!.model;
    const cellActs = (model: Model) =>
      (flat(model).agents!['sugarCell'] as { acts: Record<string, unknown> }).acts;
    expect(Object.keys(cellActs(gasII1Mscape)).slice(-2)).toEqual(['growBack', 'toCapacityAtOnce']);
    expect(Object.keys(cellActs(gasII2Mscape)).slice(-4)).toEqual([
      'growBack',
      'oneMore',
      'notMore',
      'grown',
    ]);
    // Everything but the growback acts and the root's name is II-1 as written.
    const rest = (model: Model) => {
      const { id, label, description, ...others } = clone(flat(model));
      void [id, label, description];
      const cell = others.agents!['sugarCell'] as { acts: Record<string, unknown> };
      for (const act of ['growBack', 'toCapacityAtOnce', 'oneMore', 'notMore', 'grown']) {
        delete cell.acts[act];
      }
      return others;
    };
    expect(rest(gasII2Mscape)).toEqual(rest(gasII1Mscape));
    const { id: id2, label: label2, description: description2, ...same2 } = flat(gasII2Mscape);
    const { id: id3, label: label3, description: description3, ...same3 } = flat(gasII3Mscape);
    expect([id3, label3, description3]).not.toEqual([id2, label2, description2]);
    expect(same3).toEqual(same2);
  });

  it('II-1 keeps the statistics of the coded port', () => {
    compare(gasII1, gasII1Mscape, seeds(10), [10, 35], FLOORS);
  });

  it('II-2 keeps the statistics of the coded port', () => {
    compare(gasII2, gasII2Mscape, seeds(10), [10, 45], FLOORS);
  });

  it('II-3 keeps the statistics of the coded port', () => {
    compare(gasII3, gasII3Mscape, seeds(6), [45], FLOORS);
  });
});

describe('the mview of II-3', () => {
  /** The mean population at period 150 over three seeds, with the parameters a thing to try sets. */
  const population = (title?: string) => {
    const exploration = gasII3Mscape.explorations?.find((found) => found.title === title);
    const values = [1, 2, 3].map((seed) => {
      const root = new RootScape(gasII3Mscape, {
        seed,
        ...(exploration?.parameters && { parameters: exploration.parameters }),
      });
      root.run(150);
      return root.data.latest('sugarAgent.count')!;
    });
    return mean(values);
  };

  it('extends the suite mview: the same views, and things to try of its own', () => {
    const titles = (model: AnyModel) =>
      new RootScape(model, { seed: 1 }).allViews.map((view) => view.title);
    expect(titles(gasII3Mscape)).toEqual(titles(gasII2Mscape));
    expect(titles(gasII2Mscape)).toEqual([
      'Sugar Lattice',
      'Population',
      'Mean sugar, vision and metabolism',
    ]);
    expect(gasII2Mscape.explorations).toBeUndefined();
    expect(gasII3Mscape.explorations?.map((e) => e.title)).toEqual([
      'Short-sighted agents',
      'Agents that burn less sugar',
    ]);
  });

  it('has things to try that move the carrying capacity as they say', () => {
    const base = population();
    expect(population('Short-sighted agents')).toBeLessThan(base - 20);
    expect(population('Agents that burn less sugar')).toBeGreaterThan(base + 50);
  });
});
