// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { checkModel } from '@metascape/spec';
import { describe, expect, it } from 'vitest';
import {
  capacityAt,
  MAX_SPICE,
  MAX_SUGAR,
  SPICE_PEAKS,
  SUGAR_PEAKS,
} from '../../../coded/brookings/sugarscape/cells';
import { spiceII1, spiceII2 } from '../../../coded/brookings/sugarscape/chapter-2';
import { gasIV1 } from '../../../coded/brookings/sugarscape/chapter-4';
import { expectSameModels, seeds } from '../../../catalog/compare';
import { mscapeSourceOf } from '../../../catalog/mscape';
import { modelsOf } from '../../../catalog/suites';

/*
 * Sugarscape Spice II-1, II-2 and IV-1, written in mscape models, against the coded ports. The
 * runs are not the same run, so the comparison is statistical; the movement rule, which the
 * statistics hardly see, is checked on its own.
 */

const models = (await modelsOf('brookings-sugarscape')) as Model[];
const named = (name: string) => models.find((m) => m.name === name)!;
const SII1 = named('Sugarscape Spice II-1: Sugar and spice, immediate growback');
const SII2 = named('Sugarscape Spice II-2: Sugar and spice, unit growback');
const IV1 = named('Sugarscape IV-1: Sugar and spice, no trade');
const flat = (m: Model) => mscapeSourceOf(m)!.model;

/** What the test reads of an interpreted agent or cell. */
interface Holder {
  readonly x: number;
  readonly y: number;
  readonly values: unknown[];
  readonly info: { readonly attribute: Map<string, { readonly index: number }> };
  readonly hostCell?: Holder;
}
const value = (holder: Holder, attribute: string) =>
  holder.values[holder.info.attribute.get(attribute)!.index] as number;

const latticeOf = (root: RootScape) =>
  root.scapes.find((scape) => scape.name === 'Sugar and Spice Lattice')!
    .members as unknown as Holder[];
const agentsOf = (root: RootScape) =>
  root.scapes.find((scape) => scape.name === 'Spice Agents')!.members as unknown as Holder[];

describe('Sugarscape Spice II-1, II-2 and IV-1, written in mscape models', () => {
  it('pass the checker without a diagnostic', () => {
    for (const model of [SII1, SII2, IV1]) expect(checkModel(flat(model)), model.name).toEqual([]);
  });

  it('are listed after II-8, IV-1 before the trade models, with the parameters of the coded ports', () => {
    const names = models.map((m) => m.name);
    expect(names.slice(8, 10)).toEqual([SII1.name, SII2.name]);
    expect(names.at(-10)).toBe(IV1.name);
    for (const [coded, mscape] of [
      [spiceII1, SII1],
      [spiceII2, SII2],
      [gasIV1, IV1],
    ] as const) {
      // The lattice's size is a parameter here; the coded port's is a constant.
      const own = Object.keys(mscape.parameters).filter((name) => !name.startsWith('lattice.'));
      expect(own, mscape.name).toEqual(Object.keys(coded.parameters));
    }
    // The sugar agent and cell are only inherited from.
    expect(Object.keys(flat(IV1).agents!)).toEqual(['spiceAgent', 'spiceCell']);
  });

  it('lay out the same sugar and spice landscapes as the coded port', () => {
    const cells = latticeOf(new RootScape(SII1, { seed: 1 }));
    expect(cells).toHaveLength(2500);
    for (const cell of cells) {
      const sugar = capacityAt(cell.x, cell.y, 50, 50, SUGAR_PEAKS, 0.008, MAX_SUGAR);
      const spice = capacityAt(cell.x, cell.y, 50, 50, SPICE_PEAKS, 0.008, MAX_SPICE);
      expect([cell.x, cell.y, value(cell, 'capacity'), value(cell, 'spiceCapacity')]).toEqual([
        cell.x,
        cell.y,
        sugar,
        spice,
      ]);
      expect(value(cell, 'spice')).toBe(spice);
    }
  });

  it('move an agent to the nearest free cell of greatest welfare, and only if it beats its own', () => {
    // One agent on a full landscape, so the cells it can see are free and none change before it moves.
    let ties = 0;
    let stays = 0;
    for (const seed of seeds(200)) {
      const root = new RootScape(SII1, {
        seed,
        parameters: { initialPopulation: 1, minInitialSugar: 10 } as never,
      });
      const agent = agentsOf(root)[0]!;
      const at = new Map(latticeOf(root).map((cell) => [`${cell.x},${cell.y}`, cell]));
      const from = agent.hostCell!;
      const welfare = (cell: Holder) =>
        ((value(agent, 'sugar') + value(cell, 'sugar')) / value(agent, 'sugarMetabolism')) *
        ((value(agent, 'spice') + value(cell, 'spice')) / value(agent, 'spiceMetabolism'));
      const inSight: [Holder, number][] = [];
      for (const [dx, dy] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ] as const) {
        for (let d = 1; d <= value(agent, 'vision'); d++) {
          const x = (from.x + dx * d + 50) % 50;
          const y = (from.y + dy * d + 50) % 50;
          inSight.push([at.get(`${x},${y}`)!, d]);
        }
      }
      const best = Math.max(...inSight.map(([cell]) => welfare(cell)));
      let expected = [from];
      if (best > welfare(from)) {
        const asGood = inSight.filter(([cell]) => welfare(cell) === best);
        const nearest = Math.min(...asGood.map(([, d]) => d));
        expected = asGood.filter(([, d]) => d === nearest).map(([cell]) => cell);
      } else {
        stays++;
      }
      if (expected.length > 1) ties++;
      root.run(1);
      expect(expected, `seed ${seed}`).toContain(agent.hostCell);
    }
    // The seeds cover agents that stay and nearest cells that tie.
    expect(stays).toBeGreaterThan(0);
    expect(ties).toBeGreaterThan(0);
  });

  it("work out each agent's MRS as SpiceAgent.calculateMRS does", () => {
    // In II-2 spice does not grow back, and agents that do not starve of it run below zero.
    const root = new RootScape(SII2, { seed: 3 });
    root.run(30);
    const agents = agentsOf(root);
    expect(agents.length).toBeGreaterThan(100);
    expect(agents.some((agent) => value(agent, 'spice') < 0)).toBe(true);
    // A derived attribute is not stored on the agent, so the test reads the mean the data records.
    const expected = agents.map((agent) => {
      const sugar = value(agent, 'sugar');
      const spice = value(agent, 'spice');
      if (sugar <= 0) return 100000;
      if (spice < 0) return 1 / 100000;
      return (value(agent, 'sugarMetabolism') * spice) / (value(agent, 'spiceMetabolism') * sugar);
    });
    const mean = expected.reduce((a, b) => a + b, 0) / expected.length;
    expect(root.data.latest('spiceAgent.mrs.mean')).toBeCloseTo(mean, 12);
  });

  it('are overlays: II-2 differs from II-1 by its growback, IV-1 from II-2 by spice growback and starvation', () => {
    const cellActs = (m: Model) =>
      Object.keys((flat(m).agents!['spiceCell'] as { acts: object }).acts);
    expect(cellActs(SII1)).toContain('spiceToCapacityAtOnce');
    expect(cellActs(SII2)).not.toContain('spiceToCapacityAtOnce');
    expect(cellActs(SII2).slice(-3)).toEqual(['oneMore', 'notMore', 'grown']);
    expect(cellActs(IV1).slice(-3)).toEqual(['oneMoreSpice', 'notMoreSpice', 'spiceGrown']);
    // In II-2 spice does not grow back: the cells eaten stay empty.
    const root = new RootScape(SII2, { seed: 2 });
    root.run(30);
    const spice = latticeOf(root).reduce((sum, cell) => sum + value(cell, 'spice'), 0);
    const full = latticeOf(root).reduce((sum, cell) => sum + value(cell, 'spiceCapacity'), 0);
    expect(spice).toBeLessThan(full);
  });

  it('are deterministic by seed', () => {
    for (const model of [SII1, SII2, IV1]) {
      const csv = (seed: number) => {
        const root = new RootScape(model, { seed });
        root.run(8);
        return root.data.toCSV();
      };
      expect(csv(2), model.name).toBe(csv(2));
      expect(csv(2), model.name).not.toBe(csv(3));
    }
  });

  it('match the coded models over many seeds', { timeout: 600_000 }, () => {
    const measures = {
      population: { coded: 'population', mscape: 'spiceAgent.count', floor: 1 },
      sugar: { coded: 'sugar.mean', mscape: 'spiceAgent.sugar.mean', floor: 1 },
      spice: { coded: 'spice.mean', mscape: 'spiceAgent.spice.mean', floor: 1 },
      mrs: { coded: 'mrs.mean', mscape: 'spiceAgent.mrs.mean', floor: 0.05 },
    };
    for (const [coded, mscape, periods] of [
      [spiceII1, SII1, [10, 40, 80]],
      [spiceII2, SII2, [10, 40, 80]],
      [gasIV1, IV1, [10, 40, 80]],
    ] as const) {
      expectSameModels({ coded, mscape, seeds: seeds(16), periods: [...periods], measures });
    }
  });
});
