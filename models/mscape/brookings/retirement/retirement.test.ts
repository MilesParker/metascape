// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { checkModel } from '@metascape/spec';
import { describe, expect, it } from 'vitest';
import { population } from '../../../coded/brookings/retirement/population';
import { populationCoupled } from '../../../coded/brookings/retirement/population-coupled';
import { populationSmallWorld } from '../../../coded/brookings/retirement/population-small-world';
import {
  DEAD,
  IMITATOR,
  RETIRED,
  WORKING,
  type Person,
} from '../../../coded/brookings/retirement/person';
import { expectSameStatistics, seeds } from '../../../catalog/compare';
import { mscapeSourceOf } from '../../../catalog/mscape';
import { modelsOf } from '../../../catalog/suites';

/*
 * The Retirement models, written as mscape models, against the coded ports. The runs are not the
 * same run, so the comparison is statistical, over 16 seeds: the counts of the working, retired
 * and dead, the retired share of the eligible living, the retired imitators and the mean age of
 * the retired, at periods of the cascade; the period at which the cascade settles (the working
 * fall below 1550, after the first cycle); and the same measures 20 periods after that. Runs
 * settle at very different periods (some at once, some after a hundred), so at a fixed late
 * period the spread is that of the few late runs, and the settling period is compared instead.
 */

const models = (await modelsOf('brookings-retirement')) as Model[];
const named = (name: string) => models.find((m) => m.name === name)!;
const POPULATION = named('Retirement: Population');
const COUPLED = named('Retirement: Coupled Populations');
const SMALL_WORLD = named('Retirement: Small World Population');
const flat = (m: Model) => mscapeSourceOf(m)!.model;

/** What the test reads of an interpreted person. */
interface Holder {
  readonly values: unknown[];
  readonly info: {
    readonly attribute: Map<string, { readonly index: number; readonly options?: unknown }>;
  };
}
const valueOf = (holder: Holder, attribute: string) =>
  holder.values[holder.info.attribute.get(attribute)!.index];

/** A person as both versions have it. */
interface Seen {
  readonly status: 'working' | 'retired' | 'dead';
  readonly imitator: boolean;
  readonly eligible: boolean;
  readonly age: number;
}
const CODED_STATUS = { [WORKING]: 'working', [RETIRED]: 'retired', [DEAD]: 'dead' } as const;

function people(root: RootScape, coded: boolean): Seen[] {
  const members = root.scapes.find((scape) => scape.name === 'Population')!.members;
  return members.map((member) => {
    if (coded) {
      const p = member as unknown as Person;
      return {
        status: CODED_STATUS[p.status as keyof typeof CODED_STATUS],
        imitator: p.strategy === IMITATOR,
        eligible: p.eligible,
        age: p.age,
      };
    }
    const p = member as unknown as Holder;
    return {
      status: valueOf(p, 'status') as Seen['status'],
      imitator: valueOf(p, 'strategy') === 'imitator',
      eligible: valueOf(p, 'eligible') as boolean,
      age: valueOf(p, 'age') as number,
    };
  });
}

function measures(seen: readonly Seen[]): Record<string, number> {
  const retired = seen.filter((p) => p.status === 'retired');
  const living = seen.filter((p) => p.eligible && p.status !== 'dead').length;
  return {
    working: seen.filter((p) => p.status === 'working').length,
    retired: retired.length,
    dead: seen.filter((p) => p.status === 'dead').length,
    share: living === 0 ? 0 : retired.length / living,
    imitatorsRetired: retired.filter((p) => p.imitator).length,
    retiredAge: retired.length === 0 ? 0 : retired.reduce((a, p) => a + p.age, 0) / retired.length,
  };
}

const FLOORS: Record<string, number> = {
  working: 10,
  retired: 10,
  dead: 10,
  share: 0.01,
  imitatorsRetired: 10,
  retiredAge: 0.5,
  settled: 2,
};
const PERIODS = [5, 20, 40, 60] as const;
/** The working are below this once retirement has spread to nearly everyone eligible. */
const SETTLED_BELOW = 1550;
const LONGEST = 400;
/**
 * In its first 51 periods the legacy model holds one more row of dead people at age 100: a row
 * reborn there is first re-initialized with its row's age, still 100, and dead, and only a
 * period later at 50 (the mscape model's description says so). The counts of the working and the
 * dead are compared once that is over; what is retired is compared throughout.
 */
const FIRST_CYCLE = 51;
const SETTLED_ONLY = new Set(['working', 'dead']);

function observe(model: Model, coded: boolean): Record<string, number[]> {
  const seen: Record<string, number[]> = {};
  const record = (what: string, values: Record<string, number>) => {
    for (const [name, value] of Object.entries(values))
      (seen[`${name} ${what}`] ??= []).push(value);
  };
  for (const seed of seeds(16)) {
    const root = new RootScape(model, { seed });
    for (const period of PERIODS) {
      root.run(period - root.period);
      record(`at ${period}`, measures(people(root, coded)));
    }
    while (root.period < LONGEST) {
      if (root.period > FIRST_CYCLE && measures(people(root, coded)).working! < SETTLED_BELOW)
        break;
      root.iterate();
    }
    record('in all', { settled: root.period });
    root.run(20);
    record('at settled + 20', measures(people(root, coded)));
  }
  return seen;
}

function expectSame(coded: Model, mscape: Model): void {
  const a = observe(coded, true);
  const b = observe(mscape, false);
  for (const what of Object.keys(a)) {
    const [name, , period] = what.split(' ');
    if (SETTLED_ONLY.has(name!) && Number(period) < FIRST_CYCLE) continue;
    expectSameStatistics(
      a[what]!,
      b[what]!,
      `${mscape.name}: ${what}`,
      FLOORS[what.split(' ')[0]!]!,
    );
  }
}

describe('Retirement, written in mscape models', () => {
  it('pass the checker without a diagnostic', () => {
    for (const model of models) expect(checkModel(flat(model)), model.name).toEqual([]);
  });

  it('have the names and parameters of the coded ports', () => {
    for (const [coded, mscape] of [
      [population, POPULATION],
      [populationCoupled, COUPLED],
      [populationSmallWorld, SMALL_WORLD],
    ] as const) {
      expect(`${mscape.name} (coded)`).toBe(coded.name);
      // The lattice's size is a parameter here, fixed at 100 by 51; the coded port's is a constant.
      const own = Object.keys(mscape.parameters).filter((name) => !name.startsWith('population.'));
      expect(own).toEqual(Object.keys(coded.parameters));
    }
  });

  it('build a 100 by 51 lattice of cohorts, one age in each row', () => {
    const root = new RootScape(POPULATION, { seed: 1 });
    const cells = root.scapes.find((scape) => scape.name === 'Population')!.members as unknown as (
      Holder | { y: number }
    )[];
    expect(cells).toHaveLength(5100);
    for (const cell of cells) {
      expect(valueOf(cell as Holder, 'age')).toBe(50 + (cell as { y: number }).y);
    }
  });

  it('draw networks of 10 to 25 links, a person drawn twice linked twice, from cohorts within 5', () => {
    const root = new RootScape(POPULATION, { seed: 2 });
    const network = root.scapes.find((scape) => scape.name === 'Social networks')!
      .space as unknown as {
      neighbors(a: unknown): readonly { x: number; y: number }[];
    };
    const cells = root.scapes.find((scape) => scape.name === 'Population')!.members as unknown as {
      x: number;
      y: number;
    }[];
    let repeated = 0;
    let acrossTheBoundary = 0;
    for (const cell of cells) {
      const ties = network.neighbors(cell);
      expect(ties.length).toBeGreaterThanOrEqual(10);
      expect(ties.length).toBeLessThanOrEqual(25);
      if (new Set(ties).size < ties.length) repeated++;
      for (const tie of ties) {
        expect(tie).not.toBe(cell);
        const rows = Math.abs(tie.y - cell.y);
        expect(Math.min(rows, 51 - rows)).toBeLessThanOrEqual(5);
        if (rows > 5) acrossTheBoundary++;
      }
    }
    expect(repeated).toBeGreaterThan(0);
    expect(acrossTheBoundary).toBeGreaterThan(0);
  });

  it('Coupled Populations runs as Population, run for run', () => {
    const run = (model: Model) => {
      const root = new RootScape(model, { seed: 3 });
      root.run(30);
      return root.data.toCSV();
    };
    expect(run(COUPLED)).toBe(run(POPULATION));
  });

  it('Population agrees with the coded port over 16 seeds', { timeout: 600_000 }, () => {
    expectSame(population, POPULATION);
  });

  it(
    'Small World Population agrees with the coded port over 16 seeds',
    { timeout: 600_000 },
    () => {
      expectSame(populationSmallWorld, SMALL_WORLD);
    },
  );
});
