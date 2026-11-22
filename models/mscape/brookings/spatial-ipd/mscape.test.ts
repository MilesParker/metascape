// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import {
  pd2dga,
  pd2dgaClosest,
  pd2dgaFurthest,
  pd2dgaMulti,
  pd2dgaMultiple,
  pd2dgaMultipleTo,
  pd2dgaPreference,
  pd2dgaRandom,
} from '../../../coded/brookings/spatial-ipd/models';
import { expectSameModels, seeds, type Measure, type Params } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';

const mscape = (await modelsOf('brookings-spatial-ipd')) as [
  Model,
  Model,
  Model,
  Model,
  Model,
  Model,
  Model,
  Model,
];
const [ga, random, closest, furthest, preference, multi, multiple, multipleTo] = mscape;
const coded = [
  pd2dga,
  pd2dgaRandom,
  pd2dgaClosest,
  pd2dgaFurthest,
  pd2dgaPreference,
  pd2dgaMulti,
  pd2dgaMultiple,
  pd2dgaMultipleTo,
];

interface Holder {
  readonly info: {
    readonly id: string;
    readonly attribute: Map<string, { readonly index: number }>;
  };
  readonly values: unknown[];
}
const players = (root: RootScape) =>
  root.scapes
    .flatMap((scape) => [...scape.members] as unknown as Holder[])
    .filter((member) => member.info?.id === 'player')
    .map((member) => (id: string) => member.values[member.info.attribute.get(id)!.index]);

const measures: Record<string, Measure> = {
  cooperate: { coded: 'Cooperate', mscape: 'player.strategy.cooperate', floor: 3 },
  defect: { coded: 'Defect', mscape: 'player.strategy.defect', floor: 3 },
  cooperated: { coded: 'Cooperate Ratio.sum', mscape: 'player.cooperated.sum', floor: 3 },
  defected: { coded: 'Defect Ratio.sum', mscape: 'player.defected.sum', floor: 3 },
  wealth: { coded: 'Overall Wealth.mean', mscape: 'player.wealth.mean', floor: 1 },
};

describe('Spatial IPD (GA), as mscape models', () => {
  it('has the eight models of the coded suite, with its parameters but the tracking of all partners', () => {
    expect(mscape.map((m) => `${m.name} (coded)`)).toEqual(coded.map((m) => m.name));
    for (const name of Object.keys(pd2dga.parameters)) {
      if (name === 'trackAll' || name.startsWith('lattice')) continue;
      expect((ga.parameters as Params)[name]!.default, name).toBe(
        (pd2dga.parameters as Params)[name]!.default,
      );
    }
    expect(ga.parameters['environment.width']!.default).toBe(20);
  });

  it('gives each player a chromosome of 4^m + 2m + 1 bits for the memory size m, and keeps them so', () => {
    for (const memorySize of [1, 2, 3, 4]) {
      const root = new RootScape(ga as never, { seed: 3, parameters: { memorySize } });
      root.run(25);
      let seen = 0;
      for (const read of players(root)) {
        const bits = read('strategies') as number[];
        expect(bits).toHaveLength(4 ** memorySize + 2 * memorySize + 1);
        expect(bits.every((bit) => bit === 0 || bit === 1)).toBe(true);
        expect(read('played') as number).toBeGreaterThanOrEqual(0);
        expect(read('played') as number).toBeLessThan(4 ** memorySize);
        seen++;
      }
      expect(seen, `memory ${memorySize}`).toBeGreaterThan(30);
    }
  });

  it('gives each player a round in memory, and a move that is a response to it', () => {
    const root = new RootScape(ga as never, { seed: 3 });
    root.run(40);
    let seen = 0;
    for (const read of players(root)) {
      const bits = read('strategies') as number[];
      expect(bits).toHaveLength(7);
      expect(bits.every((bit) => bit === 0 || bit === 1)).toBe(true);
      expect([0, 1, 2, 3]).toContain(read('played'));
      expect((read('cooperated') as number) + (read('defected') as number)).toBeLessThanOrEqual(1);
      seen++;
    }
    expect(seen).toBeGreaterThan(50);
  });

  it('are overlays of PD2DGA: Random and Multi run as it does, the others play other partners', () => {
    const run = (model: Model) => {
      const root = new RootScape(model as never, { seed: 4 });
      root.run(25);
      return root.data.toCSV();
    };
    expect(run(random)).toBe(run(ga));
    expect(run(multi)).toBe(run(ga));
    for (const model of [closest, furthest, preference, multiple, multipleTo]) {
      expect(run(model), model.name).not.toBe(run(ga));
    }
  });

  it('are deterministic by seed', () => {
    for (const model of mscape) {
      const csv = (seed: number) => {
        const root = new RootScape(model as never, { seed });
        root.run(20);
        return root.data.toCSV();
      };
      expect(csv(2), model.name).toBe(csv(2));
      expect(csv(2), model.name).not.toBe(csv(3));
    }
  });

  const compare = (
    name: string,
    i: number,
    periods: number[],
    extra: Record<string, Measure> = {},
  ) =>
    it(`${name} agrees with the coded port over many seeds`, { timeout: 400_000 }, () => {
      expectSameModels({
        coded: coded[i]!,
        mscape: mscape[i]!,
        seeds: seeds(24),
        periods,
        measures: { ...measures, ...extra },
      });
    });

  compare('PD2DGA', 0, [10, 30, 60]);
  for (const memorySize of [2, 3]) {
    it(
      `PD2DGA with a memory of ${memorySize} rounds agrees with the coded port over many seeds`,
      { timeout: 400_000 },
      () => {
        expectSameModels({
          coded: pd2dga,
          mscape: ga,
          seeds: seeds(24),
          periods: [10, 30, 60],
          measures,
          codedParameters: { memorySize },
          mscapeParameters: { memorySize },
        });
      },
    );
  }
  compare('PD2DGA_CLOSEST', 2, [10, 30, 60]);
  compare('PD2DGA_FURTHEST', 3, [10, 30, 60]);
  compare('PD2DGA_PREFERENCE', 4, [10, 30, 60], {
    cooperateClosest: {
      coded: 'Cooperate Closest.sum',
      mscape: 'player.cooperated@prefersFurthest=false.sum',
      floor: 3,
    },
    defectFarthest: {
      coded: 'Defect Farthest.sum',
      mscape: 'player.defected@prefersFurthest=true.sum',
      floor: 3,
    },
  });
  compare('PD2DGAMultiple', 6, [10, 30, 60]);
  compare('PD2DGAMultipleTo', 7, [10, 30, 60]);
});
