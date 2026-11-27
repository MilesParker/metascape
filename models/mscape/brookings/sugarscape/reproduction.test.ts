// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { checkModel } from '@metascape/spec';
import { describe, expect, it } from 'vitest';
import { gasII4, gasIII2, gasIII3, gasIII6 } from '../../../coded/brookings/sugarscape/chapter-3';
import {
  expectSameModels,
  expectSameStatistics,
  type Params,
  seeds,
} from '../../../catalog/compare';
import { mscapeSourceOf } from '../../../catalog/mscape';
import { modelsOf } from '../../../catalog/suites';

/*
 * Sugarscape III-2, III-3 and III-6 (sexual reproduction and cultural transmission) and II-4
 * (III-2 with the deciles of wealth), written in mscape models, against the coded ports. The runs
 * are not the same run, so the comparison is statistical; what a newborn is given, which the
 * statistics see only in sum, is checked on its own.
 */

const models = (await modelsOf('brookings-sugarscape')) as Model[];
const named = (name: string) => models.find((m) => m.name === name)!;
const II4 = named('Sugarscape II-4: Wealth deciles');
const III2 = named('Sugarscape III-2: Sexual reproduction and vision');
const III3 = named('Sugarscape III-3: Sexual reproduction and metabolism');
const III6 = named('Sugarscape III-6: Cultural transmission');
const flat = (m: Model) => mscapeSourceOf(m)!.model;

/** What the test reads of an interpreted agent. */
interface Holder {
  readonly values: unknown[];
  readonly info: { readonly attribute: Map<string, { readonly index: number }> };
  readonly hostCell?: { readonly x: number; readonly y: number };
}
const value = (holder: Holder, attribute: string) =>
  holder.values[holder.info.attribute.get(attribute)!.index] as number;
const agentsOf = (root: RootScape) =>
  root.scapes.find((scape) => scape.name === 'Sexual Agents')!.members as unknown as Holder[];

/** What the test reads of a coded agent. */
interface CodedAgent {
  readonly sugar: { readonly stock: number };
}
const codedAgentsOf = (root: RootScape) =>
  root.scapes.find((scape) => scape.name === 'Sugar Agents')!.members as unknown as CodedAgent[];

/** How many agents hold each tenth of the most sugar any holds, the richest in the tenth. */
function deciles(wealth: readonly number[]): number[] {
  const most = Math.max(...wealth);
  const counts = Array.from({ length: 10 }, () => 0);
  for (const w of wealth) counts[Math.min(9, Math.floor((10 * w) / most))]!++;
  return counts;
}

describe('Sugarscape III-2, III-3, III-6 and II-4, written in mscape models', () => {
  it("pass the checker, but for II-1's movement warning", () => {
    for (const model of [II4, III2, III3, III6]) {
      expect(
        checkModel(flat(model)).map((d) => [d.severity, d.path]),
        model.name,
      ).toEqual([['warning', 'agents.sexualAgent.acts.bestIsFree']]);
    }
  });

  it('are listed in the order of the book, with the parameters of the coded ports', () => {
    const names = models.map((m) => m.name);
    expect(names.indexOf(II4.name)).toBe(names.indexOf('Sugarscape II-3: Carrying capacity') + 1);
    expect(names.slice(-13, -9)).toEqual([
      III2.name,
      III3.name,
      III6.name,
      'Sugarscape IV-1: Sugar and spice, no trade',
    ]);
    for (const [coded, mscape] of [
      [gasII4, II4],
      [gasIII2, III2],
      [gasIII3, III3],
      [gasIII6, III6],
    ] as const) {
      // The lattice's size is a parameter here; the coded port's is a constant.
      const own = Object.keys(mscape.parameters).filter((name) => !name.startsWith('lattice.'));
      expect(own, mscape.name).toEqual(Object.keys(coded.parameters));
      for (const name of own) {
        expect(mscape.parameters[name]!.default, `${mscape.name}: ${name}`).toEqual(
          (coded.parameters as Params)[name]!.default,
        );
      }
    }
    // The sugar agent is only inherited from.
    expect(Object.keys(flat(III6).agents!)).toEqual(['sugarCell', 'sexualAgent']);
  });

  it('give each newborn what the legacy rule gives it', () => {
    let born = 0;
    for (const seed of seeds(4)) {
      const root = new RootScape(III2, { seed });
      root.run(3);
      for (const child of agentsOf(root).filter((agent) => value(agent, 'age') === 0)) {
        born++;
        // The mate's share, at most 5 sugar; the agent's own is lost, as in the legacy rule.
        expect(value(child, 'sugar')).toBeGreaterThanOrEqual(0);
        expect(value(child, 'sugar')).toBeLessThanOrEqual(5);
        expect(child.hostCell).toBeDefined();
        const endowment = value(child, 'initialSugarEndowment');
        expect(endowment).toBeGreaterThanOrEqual(0);
        expect(endowment).toBeLessThanOrEqual(30);
        expect(value(child, 'beginReproductionAge')).toBeGreaterThanOrEqual(12);
        expect(value(child, 'beginReproductionAge')).toBeLessThanOrEqual(15);
        const [from, to] = value(child, 'female') ? [40, 50] : [50, 60];
        expect(value(child, 'endReproductionAge')).toBeGreaterThanOrEqual(from);
        expect(value(child, 'endReproductionAge')).toBeLessThanOrEqual(to);
        expect(value(child, 'deathAge')).toBeGreaterThanOrEqual(60);
        expect(value(child, 'deathAge')).toBeLessThanOrEqual(100);
      }
      // One agent to a cell, children included.
      const cells = agentsOf(root).map((agent) => `${agent.hostCell!.x},${agent.hostCell!.y}`);
      expect(new Set(cells).size).toBe(cells.length);
    }
    expect(born).toBeGreaterThan(20);
  });

  it('III-6 carries 11 bits of culture, blue when more than half are set', () => {
    const root = new RootScape(III6, { seed: 2 });
    const before = agentsOf(root).map((agent) => [
      ...(agent.values[agent.info.attribute.get('tag')!.index] as number[]),
    ]);
    root.run(5);
    const agents = agentsOf(root);
    let blue = 0;
    for (const agent of agents) {
      const tag = agent.values[agent.info.attribute.get('tag')!.index] as number[];
      expect(tag).toHaveLength(11);
      for (const bit of tag) expect([0, 1]).toContain(bit);
      if (tag.reduce((a, b) => a + b, 0) > 5) blue++;
    }
    expect(root.data.latest('sexualAgent.blue')).toBe(blue);
    // Neighbours have changed one another's tags.
    const after = agentsOf(root)
      .slice(0, before.length)
      .map((agent) => agent.values[agent.info.attribute.get('tag')!.index]);
    expect(after).not.toEqual(before);
  });

  it("II-4 counts the agents in each tenth of the richest agent's wealth", () => {
    const root = new RootScape(II4, { seed: 3 });
    root.run(30);
    const agents = agentsOf(root);
    const shares = agents.map((agent) => value(agent, 'sugar'));
    const counts = Array.from(root.data.distributionCounts('histogram.deciles'));
    expect(counts).toEqual(deciles(shares));
    expect(counts.reduce((a, b) => a + b, 0)).toBe(agents.length);
  });

  it('are overlays of III-2, which is an overlay of II-2', () => {
    const acts = (m: Model) =>
      Object.keys((flat(m).agents!['sexualAgent'] as { acts: object }).acts);
    expect(acts(III2)).toEqual(expect.arrayContaining(['movement', 'reproduction', 'death']));
    expect(acts(III2)).not.toContain('play');
    expect(acts(III6)).toEqual(expect.arrayContaining(['play', 'cultureOf', 'parentBlue']));
    expect(acts(III6)).not.toContain('tooOld');
    expect(acts(II4)).toContain('shareOfRichest');
    expect(acts(III3)).toEqual(acts(III2));
  });

  it('are deterministic by seed', () => {
    for (const model of [III2, III6]) {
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
      population: { coded: 'population', mscape: 'sexualAgent.count', floor: 1 },
      sugar: { coded: 'sugar.mean', mscape: 'sexualAgent.sugar.mean', floor: 1 },
      vision: { coded: 'vision.mean', mscape: 'sexualAgent.vision.mean', floor: 0.02 },
      metabolism: {
        coded: 'sugarMetabolism.mean',
        mscape: 'sexualAgent.sugarMetabolism.mean',
        floor: 0.02,
      },
      age: { coded: 'age.mean', mscape: 'sexualAgent.age.mean', floor: 0.5 },
    };
    for (const [coded, mscape, periods] of [
      [gasIII2, III2, [10, 40, 80]],
      [gasIII3, III3, [10, 40, 80]],
      [gasIII6, III6, [10, 40, 80]],
    ] as const) {
      expectSameModels({ coded, mscape, seeds: seeds(16), periods: [...periods], measures });
    }
    expectSameModels({
      coded: gasIII6,
      mscape: III6,
      seeds: seeds(16),
      periods: [10, 40, 80],
      measures: { blue: { coded: 'blue', mscape: 'sexualAgent.blue', floor: 1 } },
    });
  });

  it('II-4 matches the deciles of the coded model over many seeds', { timeout: 600_000 }, () => {
    const period = 40;
    const coded: number[][] = [];
    const mscape: number[][] = [];
    for (const seed of seeds(16)) {
      const a = new RootScape(gasII4, { seed });
      a.run(period);
      coded.push(deciles(codedAgentsOf(a).map((agent) => agent.sugar.stock)));
      const b = new RootScape(II4, { seed });
      b.run(period);
      mscape.push(Array.from(b.data.distributionCounts('histogram.deciles')));
    }
    for (let d = 0; d < 10; d++) {
      expectSameStatistics(
        coded.map((counts) => counts[d]!),
        mscape.map((counts) => counts[d]!),
        `decile ${d + 1} at period ${period}`,
        1,
      );
    }
  });
});
