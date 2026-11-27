// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { checkModel } from '@metascape/spec';
import { describe, expect, it } from 'vitest';
import { busyBeavers } from '../../../coded/brookings/bb/bb-model';
import { expectSameModels, seeds } from '../../../catalog/compare';
import { mscapeSourceOf } from '../../../catalog/mscape';
import { modelsOf } from '../../../catalog/suites';

/*
 * Busy Beavers (Bb), written as an mscape model with two methods, against the coded port. The
 * runs are not the same run, so the comparison is statistical; the static beaver, whose rule is
 * fixed, is checked exactly.
 */

const [BB] = (await modelsOf('brookings-bb')) as Model[];
const flat = (m: Model) => mscapeSourceOf(m)!.model;

/** What the test reads of an interpreted agent. */
interface Holder {
  readonly values: unknown[];
  readonly info: { readonly attribute: Map<string, { readonly index: number }> };
}
const value = (holder: Holder, attribute: string) =>
  holder.values[holder.info.attribute.get(attribute)!.index];
const beaversOf = (root: RootScape) =>
  root.scapes.find((scape) => scape.name === 'Beavers')!.members as unknown as Holder[];

const KINDS = { s: 'SMOnes', r: 'RMOnes', g: 'GMOnes', m: 'MMOnes' } as const;
const MEANS = { r: 'RAOnes', g: 'GAOnes', m: 'MAOnes' } as const;

describe('Busy Beavers, written as an mscape model', () => {
  it('passes the checker without a diagnostic', () => {
    expect(checkModel(flat(BB!))).toEqual([]);
  });

  it('has the parameters of the coded port', () => {
    expect(Object.keys(BB!.parameters)).toEqual(Object.keys(busyBeavers.parameters));
  });

  it('makes the beavers of each kind by their numbers', () => {
    for (const [n, counts] of [
      [1, { s: 1, g: 0, r: 0, m: 0 }],
      [2, { s: 1, g: 1, r: 0, m: 0 }],
      [16, { s: 1, g: 5, r: 5, m: 5 }],
      [17, { s: 1, g: 6, r: 5, m: 5 }],
    ] as const) {
      const root = new RootScape(BB!, { seed: 1, parameters: { numberOfAgents: n } as never });
      const kinds = beaversOf(root).map((b) => value(b, 'kind') as string);
      const count = (k: string) => kinds.filter((x) => x === k).length;
      expect({ s: count('s'), g: count('g'), r: count('r'), m: count('m') }, `${n}`).toEqual(
        counts,
      );
    }
  });

  it('runs the static rule as the legacy beaver does', () => {
    // The three-state rule halts after 13 transitions with 6 ones; the static beaver tries 101
    // machines in its first step (the initial rule) and 100 in each after.
    const root = new RootScape(BB!, { seed: 1 });
    const s = beaversOf(root).find((b) => value(b, 'kind') === 's')!;
    expect(value(s, 'transitions')).toBe(13);
    expect(value(s, 'writtenOnes')).toBe(6);
    expect(value(s, 'steps')).toBe(101);
    root.run(2);
    expect(value(s, 'steps')).toBe(301);
    expect(value(s, 'maxOnes')).toBe(6);
    expect(root.data.latest('beaver.maxOnes@kind=s.max')).toBe(6);
  });

  it('runs as many trials per step as the coded port allows', () => {
    const root = new RootScape(BB!, { seed: 1, parameters: { subStepsPerStep: 1000 } as never });
    root.run(1);
    const steps = beaversOf(root).map((b) => value(b, 'steps') as number);
    expect(steps).toEqual(steps.map((_, i) => (i === 0 ? 2001 : 2000)));
  });

  it('is deterministic by seed', () => {
    const csv = (seed: number) => {
      const root = new RootScape(BB!, { seed });
      root.run(3);
      return root.data.toCSV();
    };
    expect(csv(2)).toBe(csv(2));
    expect(csv(2)).not.toBe(csv(3));
  });

  it('matches the coded model over many seeds', { timeout: 600_000 }, () => {
    const measures: Record<string, { coded: string; mscape: string; floor: number }> = {};
    for (const [kind, name] of Object.entries(KINDS)) {
      measures[name] = {
        coded: `${name}.max`,
        mscape: `beaver.maxOnes@kind=${kind}.max`,
        floor: 0.5,
      };
    }
    for (const [kind, name] of Object.entries(MEANS)) {
      measures[name] = {
        coded: `${name}.max`,
        mscape: `beaver.meanOnes@kind=${kind}.max`,
        floor: 0.05,
      };
    }
    expectSameModels({
      coded: busyBeavers,
      mscape: BB!,
      seeds: seeds(16),
      periods: [1, 10, 40],
      measures,
    });
  });
});
