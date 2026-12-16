// SPDX-License-Identifier: EPL-2.0
import { type Model, type ModelCode, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { abcDiffusion } from '../../../coded/brookings/diffusion/abc-model';
import {
  abcdefDiffusion,
  bigAbcdefDiffusion,
} from '../../../coded/brookings/diffusion/abcdef-models';
import { abDiffusion } from '../../../coded/brookings/diffusion/ab-model';
import type { Params } from '../../../catalog/compare';
import { suiteLoaders } from '../../../catalog/suites';
import { styleOf } from '../../../../packages/spec/src/metamodel';

const codedSuite = await suiteLoaders['brookings-diffusion-coded']!();
const suite = await suiteLoaders['brookings-diffusion']!();

const [
  abDiffusionMscape,
  abcDiffusionMscape,
  abcdefDiffusionMscape,
  bigAbcdefDiffusionMscape,
  bigAbcdefDiffusionBWMscape,
] = suite.models as [Model, Model, Model, Model, Model];

/** A cell of a mscape model: its attribute values are a slot array, read by attribute ID. */
interface MscapeCell {
  readonly x: number;
  readonly y: number;
  readonly info: { readonly attributes: readonly { readonly id: string }[] };
  readonly values: unknown[];
}

const make = (model: ModelCode, seed: number, parameters: object = {}) =>
  new RootScape(model as never, { seed, parameters: parameters as never });
const cells = (root: RootScape) =>
  (root.findScape('Lattice') as unknown as { members: readonly MscapeCell[] }).members;
const read = (cell: MscapeCell, id: string) =>
  cell.values[cell.info.attributes.findIndex((a) => a.id === id)];

describe('Diffusion, as mscape models', () => {
  it('lists a model for each model of the coded suite, named for it', () => {
    expect(suite.models).toHaveLength(5);
    expect(codedSuite.models.map((model) => model.name)).toEqual(
      suite.models.map((model) => `${model.name} (coded)`),
    );
  });

  it.each([
    ['AB', abDiffusionMscape, 2],
    ['ABC', abcDiffusionMscape, 3],
    ['ABCDEF', abcdefDiffusionMscape, 6],
  ] as const)('%s starts everyone on action B and is deterministic by seed', (_, model, n) => {
    const root = make(model, 1);
    expect(root.data.latest('cell.action.b')).toBe(cells(root).length);
    const csv = (seed: number) => {
      const r = make(model, seed);
      r.run(30);
      return r.data.toCSV();
    };
    expect(csv(3)).toBe(csv(3));
    expect(csv(3)).not.toBe(csv(4));
    const r = make(model, 2);
    r.run(20);
    const actions = ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, n);
    expect(actions.reduce((sum, a) => sum + r.data.latest(`cell.action.${a}`), 0)).toBe(
      cells(r).length,
    );
  });

  it('gives cells their characteristic by the checkerboard and the halves', () => {
    const root = make(abcDiffusionMscape, 1);
    for (const cell of cells(root)) {
      const expected = (cell.x + cell.y) % 2 === 0 ? 'medium' : cell.y < 5 ? 'high' : 'low';
      expect(read(cell, 'characteristic'), `${cell.x},${cell.y}`).toBe(expected);
    }
  });

  it('gives an action with a payoff below 1 no weight: low cells in ABC always take A', () => {
    const root = make(abcDiffusionMscape, 3);
    root.run(60);
    for (const cell of cells(root)) {
      if (read(cell, 'characteristic') === 'low' && read(cell, 'action') !== 'b') {
        // Low cells were never weighed towards B or C (payoffs 0), so a decision gives them A.
        expect(read(cell, 'action')).toBe('a');
      }
    }
  });

  it('runs the same model on a larger lattice, and in black and white', () => {
    const big = make(bigAbcdefDiffusionMscape, 1);
    expect(cells(big)).toHaveLength(400);
    const bw = make(bigAbcdefDiffusionBWMscape, 1);
    expect(cells(bw)).toHaveLength(400);
    expect(bw.parameters.blackAndWhite).toBe(true);
    expect(big.parameters.blackAndWhite).toBe(false);
  });

  it('has the payoff matrix as one vector parameter for each characteristic, an item for each action', () => {
    for (const [model, labels] of [
      [abcDiffusionMscape, ['A', 'B', 'C']],
      [abcdefDiffusionMscape, ['A', 'B', 'C', 'D', 'E', 'F']],
    ] as const) {
      const parameters = model.parameters as unknown as Record<string, object>;
      expect(Object.keys(parameters).filter((name) => name.startsWith('matrix'))).toEqual([
        'matrixH',
        'matrixM',
        'matrixL',
      ]);
      expect(parameters['matrixH']).toMatchObject({ type: 'vector', size: labels.length, labels });
    }
    expect((abcDiffusionMscape.parameters as unknown as Params)['matrixH']!.default).toEqual([
      34, 42.5, 51,
    ]);
    expect((abcdefDiffusionMscape.parameters as unknown as Params)['matrixL']!.default).toEqual([
      24, 0, 0, 6, 12, 18,
    ]);
  });

  it('uses the matrix it is given: with no payoff worth weighing, a cell that decides plays the last action', () => {
    const none = [0, 0, 0];
    const root = make(abcDiffusionMscape, 3, { matrixH: none, matrixM: none, matrixL: none });
    root.run(30);
    expect(root.data.latest('cell.action.a')).toBe(0);
    expect(root.data.latest('cell.action.c')).toBeGreaterThan(20);
  });

  it('draws each action in its colour, or in a grey in black and white', () => {
    // The tuned red, green, blue and orange; Java's magenta and cyan.
    const colours = [0xd9483b, 0x3fa45b, 0x3b7dd8, 0xff00ff, 0x00ffff, 0xe8833a];
    const greys = [0xffffff, 0x808080, 0x000000, 0xc0c0c0, 0x404040, 0xe0e0e0];
    const options = ['a', 'b', 'c', 'd', 'e', 'f'];
    for (const [model, expected] of [
      [abcDiffusionMscape, colours.slice(0, 3)],
      [abcdefDiffusionMscape, colours],
      [bigAbcdefDiffusionBWMscape, greys],
    ] as const) {
      const cell = cells(make(model, 1))[0]!;
      const at = cell.info.attributes.findIndex((a) => a.id === 'action');
      expected.forEach((color, k) => {
        cell.values[at] = options[k];
        expect(styleOf(cell as never), `${options[k]}`).toEqual([
          { shape: undefined, color, fill: true, inset: 0 },
        ]);
      });
    }
  });

  it('charts the actions it records', () => {
    // Each leaves out its default chart: the action chart holds its counts.
    for (const [model, count] of [
      [abDiffusionMscape, 1],
      [abcDiffusionMscape, 1],
      [abcdefDiffusionMscape, 1],
    ] as const) {
      const root = make(model, 1);
      const known = new Set(root.data.series.map((s) => s.id));
      const charts = root.allViews.filter((v) => v.type === 'timeSeries');
      expect(charts).toHaveLength(count);
      for (const v of charts) for (const id of v.series) expect(known.has(id)).toBe(true);
    }
  });

  /*
   * Statistical equivalence with the coded ports (the mscape version draw their
   * random numbers in other places and orders, and each cell decides with a
   * chance in place of exactly 25 draws a period, so only distributions can
   * agree). For each of 16 seeds both versions run, and the share of cells
   * playing each action is averaged over the later half of the periods, over
   * the whole lattice and, for ABC and ABCDEF, over its upper and lower halves
   * (read off the cells of the mscape version). Across seeds the means of the
   * two versions must differ by less than four standard errors of their
   * difference, and their spreads by less than a factor of three.
   */
  const SEEDS = Array.from({ length: 16 }, (_, i) => i + 1);

  const summary = (samples: readonly number[]) => {
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
    const variance = samples.reduce((a, b) => a + (b - mean) ** 2, 0) / (samples.length - 1);
    return { mean, sd: Math.sqrt(variance) };
  };

  const expectEquivalent = (name: string, coded: number[], mscape: number[]) => {
    const x = summary(coded);
    const y = summary(mscape);
    const se = Math.sqrt((x.sd ** 2 + y.sd ** 2) / SEEDS.length);
    // A series that does not vary (an action nobody plays) agrees exactly.
    if (x.sd === 0 && y.sd === 0) return expect(y.mean, name).toBeCloseTo(x.mean, 6);
    expect(Math.abs(x.mean - y.mean), name).toBeLessThan(4 * Math.max(se, 1e-9));
    expect(y.sd / x.sd, name).toBeGreaterThan(1 / 3);
    expect(y.sd / x.sd, name).toBeLessThan(3);
  };

  /** Labels of the coded series for actions A to F. */
  const CODED = ['A', 'B', 'C', 'D', 'E', 'F'];
  const LEGACY = ['.6', '.5', '.4', '.9', '.8', '.7'];

  const compare = (
    coded: ModelCode,
    mscape: ModelCode,
    n: number,
    parameters: { coded?: object; mscape?: object },
    periods: number,
    names: readonly string[],
  ) => {
    const actions = ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, n);
    const from = periods / 2;
    // [action][seed] averages of the share of all, above and below cells.
    const make3 = () => actions.map(() => SEEDS.map(() => 0));
    const sums = {
      coded: make3(),
      mscape: make3(),
      codedAbove: make3(),
      mscapeAbove: make3(),
      codedBelow: make3(),
      mscapeBelow: make3(),
    };
    SEEDS.forEach((seed, s) => {
      const a = make(coded, seed, parameters.coded);
      const b = make(mscape, seed, parameters.mscape);
      const total = cells(b).length;
      const height = Math.max(...cells(b).map((c) => c.y)) + 1;
      for (let t = 1; t <= periods; t++) {
        a.run(1);
        b.run(1);
        if (t <= from) continue;
        const above = new Array<number>(n).fill(0);
        const below = new Array<number>(n).fill(0);
        for (const cell of cells(b)) {
          const k = actions.indexOf(read(cell, 'action') as string);
          if (cell.y < Math.floor(height / 2)) above[k]!++;
          else below[k]!++;
        }
        actions.forEach((action, k) => {
          const weight = 1 / (periods - from);
          sums.mscape[k]![s]! += (b.data.latest(`cell.action.${action}`) / total) * weight;
          sums.mscapeAbove[k]![s]! += (above[k]! / total) * weight;
          sums.mscapeBelow[k]![s]! += (below[k]! / total) * weight;
          if (names.length === 0) {
            sums.coded[k]![s]! += (a.data.latest(CODED[k]!) / total) * weight;
          } else {
            const up = a.data.latest(`${names[k]} Above`);
            const down = a.data.latest(`${names[k]} Below`);
            sums.coded[k]![s]! += ((up + down) / total) * weight;
            sums.codedAbove[k]![s]! += (up / total) * weight;
            sums.codedBelow[k]![s]! += (down / total) * weight;
          }
        });
      }
    });
    actions.forEach((action, k) => {
      expectEquivalent(`${action} overall`, sums.coded[k]!, sums.mscape[k]!);
      if (names.length > 0) {
        expectEquivalent(`${action} above`, sums.codedAbove[k]!, sums.mscapeAbove[k]!);
        expectEquivalent(`${action} below`, sums.codedBelow[k]!, sums.mscapeBelow[k]!);
      }
    });
    return sums;
  };

  it('AB agrees with the coded port in distribution', () => {
    // A small lattice, so that it settles within the run.
    const sums = compare(
      abDiffusion,
      abDiffusionMscape,
      2,
      { coded: { span: 10 }, mscape: { 'world.width': 10, 'world.height': 10 } },
      400,
      [],
    );
    void sums;
  }, 60_000);

  it('ABC agrees with the coded port in distribution', () => {
    compare(abcDiffusion, abcDiffusionMscape, 3, {}, 200, ['A', 'B', 'C']);
  }, 60_000);

  it('ABCDEF agrees with the coded port in distribution', () => {
    compare(abcdefDiffusion, abcdefDiffusionMscape, 6, {}, 200, LEGACY);
  }, 60_000);

  it('Big ABCDEF agrees with the coded port in distribution', () => {
    compare(bigAbcdefDiffusion, bigAbcdefDiffusionMscape, 6, {}, 100, LEGACY);
  }, 60_000);
});
