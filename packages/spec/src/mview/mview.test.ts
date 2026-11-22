// SPDX-License-Identifier: EPL-2.0
import { describe, expect, it } from 'vitest';
import { life } from '../metamodel/examples';
import { compileModel } from '../metamodel/interpreter';
import { RootScape } from '@metascape/engine';
import { checkMView } from './check';
import { resolveMView } from './schema';
import type { MView } from './types';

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
      live: ['nothing'],
    };
    const messages = checkMView(wrong, life).map((d) => `${d.file}: ${d.path}: ${d.message}`);
    expect(messages).toEqual([
      `wrong: views.lattice.space: The model has no space \`nowhere\` (in model \`${life.id}\`)`,
      `wrong: views.chart.series[0].agent: The model has no agent \`nobody\` (in model \`${life.id}\`)`,
      `wrong: explorations.t.parameters.nothing: There is no parameter \`nothing\` (in model \`${life.id}\`)`,
      `wrong: live[0]: There is no parameter \`nothing\` (in model \`${life.id}\`)`,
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
    expect(root.allViews.map((view) => view.title)).toEqual(['Cells', 'Alive']);
    const chart = root.allViews[1];
    expect(chart).toMatchObject({ type: 'timeSeries', title: 'Alive' });
    expect(Object.values((chart as { colors: object }).colors)).toEqual([0x00aa00]);
  });
});
