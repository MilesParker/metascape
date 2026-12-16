// SPDX-License-Identifier: EPL-2.0
import { describe, expect, it } from 'vitest';
import { life, stupidModel1 } from '../metamodel/examples';
import { unitRgb } from '../metamodel/functions';
import { compileModel } from '../metamodel/interpreter';
import { RootScape, Runner } from '@metascape/engine';
import { checkMView } from './check';
import { resolveMView } from './schema';
import type { Model } from '../metamodel/types';
import type { MView, OccupantMark, OccupantShift } from './types';

const base: MView = {
  schemaVersion: 1,
  id: 'base',
  views: {
    alive: {
      kind: 'chart',
      title: 'Alive',
      series: [{ measure: 'count', agent: 'cell', attribute: 'on', color: '#00aa00' }],
    },
  },
};

describe('mviews', () => {
  it('extend another: what an overlay adds, replaces and removes, by path', () => {
    const resolved = resolveMView(
      {
        id: 'more',
        extends: 'base',
        description: 'The base with a summary and no chart.',
        add: { summary: 'Cells live and die.' },
        remove: ['views.alive'],
      },
      { bases: [base] },
    );
    expect(resolved).toEqual({
      schemaVersion: 1,
      id: 'more',
      description: 'The base with a summary and no chart.',
      summary: 'Cells live and die.',
      views: {},
    });
    expect(() => resolveMView({ id: 'x', extends: 'none' }, { bases: [base] })).toThrow(
      /There is no mview `none` to extend; the mviews given are `base`/,
    );
    expect(() => resolveMView({ id: 'x', extends: 'base', views: {} }, { bases: [base] })).toThrow(
      /put `views` under `add` or `replace`/,
    );
  });

  it('may set a vector in a thing to try, of the size and kind of the attribute', () => {
    const model = {
      ...life,
      attributes: { ...life.attributes, weights: { type: 'real', size: 2, min: 0 } },
    } as typeof life;
    const tries = (parameters: Record<string, boolean | number | string | number[]>): MView => ({
      schemaVersion: 1,
      id: 'tries',
      explorations: { t: { title: 'T', parameters } },
    });
    expect(checkMView(tries({ weights: [1, 2] }), model)).toEqual([]);
    expect(checkMView(tries({ weights: [1] }), model).map((d) => d.message)).toEqual([
      `\`1\` is not a value of \`weights\` (in model \`${life.id}\`)`,
    ]);
    expect(checkMView(tries({ weights: 1 }), model)).toHaveLength(1);
  });

  it('are checked against each model that uses them', () => {
    const wrong: MView = {
      schemaVersion: 1,
      id: 'wrong',
      views: {
        lattice: { kind: 'space', space: 'nowhere' },
        chart: { kind: 'chart', title: 'T', series: [{ measure: 'count', agent: 'nobody' }] },
      },
      explorations: { t: { title: 'T', parameters: { nothing: 1 } } },
    };
    const messages = checkMView(wrong, life).map((d) => `${d.file}: ${d.path}: ${d.message}`);
    expect(messages).toEqual([
      `wrong: views.lattice.space: The model has no space \`nowhere\` (in model \`${life.id}\`)`,
      `wrong: views.chart.series[0].agent: The model has no agent \`nobody\` (in model \`${life.id}\`)`,
      `wrong: explorations.t.parameters.nothing: There is no parameter \`nothing\` (in model \`${life.id}\`)`,
    ]);
    expect(checkMView(base, life)).toEqual([]);
  });

  it('give a compiled model its charts, summary, periods and space views', () => {
    const model = compileModel(life, {
      mview: {
        ...base,
        summary: 'Cells live and die.',
        period: { name: 'generation' },
        views: {
          ...base.views,
          grid: { kind: 'space', space: Object.keys(life.spaces ?? {})[0]!, title: 'Cells' },
        },
      },
    });
    expect(model.summary).toBe('Cells live and die.');
    expect(model.period?.name).toBe('generation');
    const root = new RootScape(model, { seed: 1 });
    expect(root.allViews.map((view) => view.title)).toEqual(['Cells', 'Alive', 'Cells']);
    const chart = root.allViews[1];
    expect(chart).toMatchObject({ type: 'timeSeries', title: 'Alive' });
    expect(Object.values((chart as { colors: object }).colors)).toEqual([0x00aa00]);
  });

  it('give a compiled model a default chart of each styled agent, unless they leave it out', () => {
    const root = new RootScape(compileModel(life, { mview: base }), { seed: 1 });
    root.run(3);
    // Alive and not, coloured as the cell's style draws them.
    expect(root.allViews[2]).toMatchObject({
      type: 'timeSeries',
      title: 'Cells',
      series: ['cell.on', 'cell.on.false'],
      labels: { 'cell.on': 'Alive', 'cell.on.false': 'Not alive' },
      colors: {
        'cell.on': unitRgb(0.247, 0.643, 0.357),
        'cell.on.false': unitRgb(0.094, 0.11, 0.133),
      },
    });
    // Every cell of the 40 × 40 world is one or the other.
    expect(root.data.latest('cell.on') + root.data.latest('cell.on.false')).toBe(1600);
    const without = compileModel(life, { mview: { ...base, includeAutoChart: false } });
    expect(new RootScape(without, { seed: 1 }).allViews.map((view) => view.title)).toEqual([
      'World',
      'Alive',
    ]);
  });

  it('give a space view a key made from styles, unless they declare a legend', () => {
    const keyOf = (mview: MView) => {
      const root = new RootScape(compileModel(life, { mview }), { seed: 1 });
      return (root.allViews[0] as { key?: unknown; legend?: unknown }).key;
    };
    // Alive and not, as the cell's style draws them.
    expect(keyOf(base)).toEqual([
      { color: unitRgb(0.247, 0.643, 0.357), label: 'Alive', mark: 'cell' },
      { color: unitRgb(0.094, 0.11, 0.133), label: 'Not alive', mark: 'cell' },
    ]);
    const space = Object.keys(life.spaces ?? {})[0]!;
    const declared: MView = {
      ...base,
      views: {
        grid: { kind: 'space', space, legend: [{ color: '#00ff00', label: 'On' }] },
      },
    };
    expect(keyOf(declared)).toBeUndefined();
  });

  it('draw the occupants of a lattice shifted along an axis by one of their attributes', () => {
    const bug = stupidModel1.agents!.bug!;
    const model: Model = {
      ...stupidModel1,
      agents: {
        ...stupidModel1.agents,
        bug: {
          ...bug,
          attributes: {
            ...bug.attributes,
            along: { type: 'real', default: 30 },
            hungry: { type: 'boolean' },
          },
        },
      },
    };
    const shifted = (occupantShift: OccupantShift): MView => ({
      schemaVersion: 1,
      id: 'shifted',
      views: { grid: { kind: 'space', space: 'grid2D', occupantShift } },
    });
    expect(checkMView(shifted({ axis: 'x', attribute: 'along', per: 120 }), model)).toEqual([]);
    expect(
      [
        shifted({ axis: 'x', attribute: 'nothing', per: 120 }),
        shifted({ axis: 'x', attribute: 'hungry', per: 120 }),
      ].flatMap((mview) => checkMView(mview, model).map((d) => `${d.path}: ${d.message}`)),
    ).toEqual([
      `views.grid.occupantShift.attribute: No occupant of \`grid2D\` has an attribute \`nothing\` (in model \`${model.id}\`)`,
      `views.grid.occupantShift.attribute: \`hungry\` is not a number, so it cannot say how far an occupant is shifted (in model \`${model.id}\`)`,
    ]);
    expect(checkMView(shifted({ axis: 'x', attribute: 'along', per: 0 }), model)).toHaveLength(1);

    const shiftOf = (occupantShift: OccupantShift) => {
      const root = new RootScape(compileModel(model, { mview: shifted(occupantShift) }), {
        seed: 1,
      });
      const view = root.allViews.find((v) => v.type === 'grid');
      if (view?.type !== 'grid') throw new Error('no grid view');
      const occupant = root.scapes.find((scape) => scape.name === 'Bugs')!.members[0]!;
      return view.occupantShift?.(occupant as never);
    };
    // 30 over 120 is a quarter of a cell.
    expect(shiftOf({ axis: 'x', attribute: 'along', per: 120 })).toEqual([0.25, 0]);
    expect(shiftOf({ axis: 'y', attribute: 'along', per: 60 })).toEqual([0, 0.5]);
  });

  it('start a run at the periods a second it gives', () => {
    const fast: MView = { schemaVersion: 1, id: 'fast', periodsPerSecond: 80 };
    const runner = new Runner(compileModel(stupidModel1, { mview: fast }), { seed: 1 });
    expect(runner.iterationsPerSecond).toBe(80);
    expect(new Runner(compileModel(stupidModel1), { seed: 1 }).iterationsPerSecond).toBe(30);
    expect(() => resolveMView({ ...fast, periodsPerSecond: 0 })).toThrow(
      'A model runs at more than 0 periods a second',
    );
    runner.dispose();
  });

  it('mark the occupants of a lattice while one of their attributes is true', () => {
    const bug = stupidModel1.agents!.bug!;
    const model = (hungry: boolean): Model => ({
      ...stupidModel1,
      agents: {
        ...stupidModel1.agents,
        bug: {
          ...bug,
          attributes: {
            ...bug.attributes,
            along: { type: 'real', default: 30 },
            hungry: { type: 'boolean', default: hungry },
          },
        },
      },
    });
    const marked = (occupantMark: OccupantMark): MView => ({
      schemaVersion: 1,
      id: 'marked',
      views: { grid: { kind: 'space', space: 'grid2D', occupantMark } },
    });
    const hungry: OccupantMark = { attribute: 'hungry', color: '#ff0000', side: 'left' };
    expect(checkMView(marked(hungry), model(true))).toEqual([]);
    expect(
      [
        marked({ ...hungry, attribute: 'nothing' }),
        marked({ ...hungry, attribute: 'along' }),
      ].flatMap((mview) => checkMView(mview, model(true)).map((d) => `${d.path}: ${d.message}`)),
    ).toEqual([
      `views.grid.occupantMark.attribute: No occupant of \`grid2D\` has an attribute \`nothing\` (in model \`${stupidModel1.id}\`)`,
      `views.grid.occupantMark.attribute: \`along\` is not true or false, so it cannot say when the mark is drawn (in model \`${stupidModel1.id}\`)`,
    ]);
    expect(checkMView(marked({ ...hungry, side: 'back' as never }), model(true))).toHaveLength(1);

    const markOf = (isHungry: boolean) => {
      const root = new RootScape(compileModel(model(isHungry), { mview: marked(hungry) }), {
        seed: 1,
      });
      const view = root.allViews.find((v) => v.type === 'grid');
      if (view?.type !== 'grid') throw new Error('no grid view');
      const occupant = root.scapes.find((scape) => scape.name === 'Bugs')!.members[0]!;
      return view.occupantMark?.(occupant as never);
    };
    expect(markOf(true)).toEqual({ color: 0xff0000, side: 'left' });
    expect(markOf(false)).toBeUndefined();
  });
});
