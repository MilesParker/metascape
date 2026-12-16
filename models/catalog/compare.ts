// SPDX-License-Identifier: EPL-2.0
//
// For the tests of mscape models written from coded ones: a statistical comparison of the two over
// many seeds. The runs are not the same run (the random draws are made in other places and orders),
// so what is compared is the means and the spread of the statistics the charts show.
import { type ModelCode, RootScape } from '@metascape/engine';
import { expect } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- models differ in their schemas
export type AnyModel = ModelCode<any>;

/** A model's parameters, as a record to look up by name. */
export type Params = Record<string, { default: unknown; live?: boolean | undefined }>;

export const seeds = (n: number, from = 1): number[] =>
  Array.from({ length: n }, (_, i) => i + from);
export const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
export const deviation = (xs: readonly number[]): number => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};

/** What to compare: a measure, by the series each version records it as, and the smallest spread that counts. */
export interface Measure {
  /** The series of the coded model. */
  readonly coded: string;
  /** The series of the mscape model. */
  readonly mscape: string;
  /** Spreads below this are taken to be this, so a statistic with almost none does not ask for exact agreement. */
  readonly floor: number;
}

export interface CompareOptions {
  readonly coded: AnyModel;
  readonly mscape: AnyModel;
  readonly seeds: readonly number[];
  /** The periods the statistics are read at. */
  readonly periods: readonly number[];
  readonly measures: Readonly<Record<string, Measure>>;
  /** Parameters for the coded and the mscape model, where they differ. */
  readonly codedParameters?: object;
  readonly mscapeParameters?: object;
  /** How many standard errors the means may differ by. Default 4. */
  readonly errors?: number;
  /** Between what ratios the spreads must lie. Default 1/3 to 3. */
  readonly spread?: number;
}

/** What a model's statistics were at the given periods, one value per seed. */
export function observe(
  model: AnyModel,
  series: Readonly<Record<string, string>>,
  seedList: readonly number[],
  periods: readonly number[],
  parameters: object = {},
): Record<number, Record<string, number[]>> {
  const seen: Record<number, Record<string, number[]>> = {};
  for (const period of periods) {
    seen[period] = Object.fromEntries(Object.keys(series).map((name) => [name, []]));
  }
  for (const seed of seedList) {
    const root = new RootScape(model, { seed, parameters: parameters as never });
    let at = 0;
    for (const period of periods) {
      root.run(period - at);
      at = period;
      for (const [name, id] of Object.entries(series)) {
        const value = root.data.latest(id);
        if (value === undefined) throw new Error(`The model has no series ${id}`);
        seen[period]![name]!.push(value);
      }
    }
  }
  return seen;
}

/**
 * The means differ by at most `errors` standard errors of the difference (the two-sample
 * statistic), and the spreads by at most a factor of `spread`.
 */
export function expectSameStatistics(
  coded: readonly number[],
  mscape: readonly number[],
  what: string,
  floor: number,
  errors = 4,
  spread = 3,
): void {
  const standardError = Math.sqrt(
    Math.max(deviation(coded), floor) ** 2 / coded.length +
      Math.max(deviation(mscape), floor) ** 2 / mscape.length,
  );
  const difference = Math.abs(mean(coded) - mean(mscape));
  expect(difference, `${what}: means ${mean(coded)} and ${mean(mscape)}`).toBeLessThanOrEqual(
    errors * standardError,
  );
  const ratio = Math.max(deviation(mscape), floor) / Math.max(deviation(coded), floor);
  expect(ratio, `${what}: spreads ${deviation(coded)} and ${deviation(mscape)}`).toBeGreaterThan(
    1 / spread,
  );
  expect(ratio, `${what}: spreads ${deviation(coded)} and ${deviation(mscape)}`).toBeLessThan(
    spread,
  );
}

/** Runs both models over the seeds and checks that every measure agrees at every period. */
export function expectSameModels(options: CompareOptions): void {
  const { coded, mscape, measures, periods } = options;
  const a = observe(
    coded,
    Object.fromEntries(Object.entries(measures).map(([name, m]) => [name, m.coded])),
    options.seeds,
    periods,
    options.codedParameters,
  );
  const b = observe(
    mscape,
    Object.fromEntries(Object.entries(measures).map(([name, m]) => [name, m.mscape])),
    options.seeds,
    periods,
    options.mscapeParameters,
  );
  for (const period of periods) {
    for (const [name, measure] of Object.entries(measures)) {
      expectSameStatistics(
        a[period]![name]!,
        b[period]![name]!,
        `${name} at period ${period}`,
        measure.floor,
        options.errors,
        options.spread,
      );
    }
  }
}
