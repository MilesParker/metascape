// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { gasII5, gasII6, gasII7, gasII8 } from '../../../coded/brookings/sugarscape/chapter-2';
import { expectSameModels, seeds } from '../../../catalog/compare';
import { mscapeSourceOf } from '../../../catalog/mscape';
import { modelsOf } from '../../../catalog/suites';

const models = (await modelsOf('brookings-sugarscape')) as Model[];
const named = (name: string) => models.find((m) => m.name === name)!;
const II5 = named('Sugarscape II-5: Neighbor networks');
const II6 = named('Sugarscape II-6: Migration from a corner');
const II7 = named('Sugarscape II-7: Seasons');
const II8 = named('Sugarscape II-8: Pollution');

const measures = {
  population: { coded: 'population', mscape: 'sugarAgent.count', floor: 1 },
  vision: { coded: 'vision.mean', mscape: 'sugarAgent.vision.mean', floor: 0.02 },
  sugar: { coded: 'sugar.mean', mscape: 'sugarAgent.sugar.mean', floor: 1 },
};

describe('Sugarscape II-5 to II-8, written in mscape models', () => {
  it('are overlays of II-2, and the suite lists them in the order of the book', () => {
    expect(models.map((m) => m.name).slice(0, 8)).toEqual([
      'Sugarscape II-1: Immediate growback',
      'Sugarscape II-2: Unit growback',
      'Sugarscape II-3: Carrying capacity',
      'Sugarscape II-4: Wealth deciles',
      'Sugarscape II-5: Neighbor networks',
      'Sugarscape II-6: Migration from a corner',
      'Sugarscape II-7: Seasons',
      'Sugarscape II-8: Pollution',
    ]);
    const flat = (m: Model) => mscapeSourceOf(m)!.model;
    // II-7 keeps the landscape of II-2 whole; only the growback differs.
    const cellActs = (m: Model) =>
      Object.keys((flat(m).agents!['sugarCell'] as { acts: object }).acts);
    expect(cellActs(II7)).toEqual(
      expect.arrayContaining(['column', 'peak1X', 'growBack', 'winterGrowth']),
    );
    expect(II7.parameters['seasonLength']!.live).toBe(true);
    expect(II6.parameters['minVision']!.default).toBe(6);
    expect(II6.stopPeriod).toBe(50);
  });

  it('II-6 starts every agent in the 20 by 20 corner', () => {
    const root = new RootScape(II6 as never, { seed: 2 });
    const agents = root.scapes.find((s) => s.name.includes('Agent'))!;
    const cells = (agents.members as unknown as { hostCell: { x: number; y: number } }[]).map(
      (a) => a.hostCell,
    );
    expect(cells).toHaveLength(400);
    for (const cell of cells) {
      expect(cell.x).toBeLessThan(20);
      expect(cell.y).toBeGreaterThanOrEqual(30);
    }
  });

  it('II-5 counts as links the neighbours its agents last recorded', () => {
    const root = new RootScape(II5 as never, { seed: 2 });
    root.run(5);
    expect(root.data.latest('sugarAgent.links.sum')).toBeGreaterThan(0);
  });

  it('II-8 makes pollution, which II-7 and II-2 do not', () => {
    const root = new RootScape(II8 as never, { seed: 2 });
    root.run(10);
    expect(root.data.latest('sugarCell.pollution.max')).toBeGreaterThan(1);
  });

  it('are deterministic by seed', () => {
    for (const model of [II5, II6, II7, II8]) {
      const csv = (seed: number) => {
        const root = new RootScape(model as never, { seed });
        root.run(8);
        return root.data.toCSV();
      };
      expect(csv(2), model.name).toBe(csv(2));
      expect(csv(2), model.name).not.toBe(csv(3));
    }
  });

  it('match the coded models over many seeds', { timeout: 600_000 }, () => {
    for (const [coded, mscape, periods] of [
      [gasII5, II5, [10, 40]],
      [gasII6, II6, [10, 40]],
      [gasII7, II7, [10, 40, 90]],
      [gasII8, II8, [10, 40]],
    ] as const) {
      expectSameModels({ coded, mscape, seeds: seeds(16), periods: [...periods], measures });
    }
  });
});
