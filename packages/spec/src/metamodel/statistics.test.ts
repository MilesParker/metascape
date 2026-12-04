// SPDX-License-Identifier: EPL-2.0
import { colors, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import type { MView } from '../mview/types';
import { checkMView } from '../mview/check';
import { compileModel, gini } from './interpreter';
import type { Model } from './types';
import { upgradedModel } from './upgrade';

/** Five people, each with a wealth drawn from 0 to 10. */
const people: Model = upgradedModel({
  schemaVersion: 2,
  id: 'people',
  language: 'typescript',
  attributes: { count: { type: 'integer', default: 5 } },
  acts: {
    setUp: { kind: 'build', targets: ['create'] },
    create: {
      kind: 'create',
      selected: 'setUp',
      agent: 'person',
      agentCount: { attribute: 'count' },
    },
  },
  agents: {
    person: {
      kind: 'agent',
      attributes: { wealth: { type: 'real' } },
      acts: {
        start: { kind: 'initialize', targets: ['draw'] },
        draw: {
          kind: 'evaluate',
          selected: 'start',
          function: 'randomInRange',
          inputs: [{ literal: 0 }, { literal: 10 }],
          targets: ['setWealth'],
        },
        setWealth: {
          kind: 'set',
          selected: 'start',
          attribute: 'person.wealth',
          parameter: { evaluate: 'draw' },
        },
      },
    },
  },
});

const mview: MView = {
  schemaVersion: 1,
  id: 'people',
  views: {
    inequality: {
      kind: 'chart',
      title: 'Inequality',
      series: [
        { measure: 'gini', agent: 'person', attribute: 'wealth' },
        { measure: 'variance', agent: 'person', attribute: 'wealth' },
        { measure: 'deviation', agent: 'person', attribute: 'wealth' },
      ],
      yMin: 0,
      yMax: 1,
    },
    spread: {
      kind: 'histogram',
      title: 'Wealth',
      agent: 'person',
      attribute: 'wealth',
      bins: 5,
      min: 0,
      max: 10,
      color: '#3fa45b',
    },
  },
};

describe('the Gini coefficient', () => {
  it('is 0 when everyone has the same and grows as one has more of the whole', () => {
    expect(gini([])).toBe(0);
    expect(gini([3, 3, 3, 3])).toBe(0);
    expect(gini([0, 0, 0, 4])).toBeCloseTo(0.75);
    expect(gini([1, 2, 3, 4])).toBeCloseTo(0.25);
    expect(gini([0, 0])).toBe(0);
  });
});

describe('an mview with a Gini series and a histogram', () => {
  it('passes the checker, and is refused where it does not fit', () => {
    expect(checkMView(mview, people)).toEqual([]);
    const wrong: MView = {
      ...mview,
      views: {
        spread: { ...mview.views!['spread']!, attribute: 'nothing' } as never,
        flat: { ...mview.views!['spread']!, max: 0 } as never,
        counted: { kind: 'chart', title: 'Count', series: [{ measure: 'gini', agent: 'person' }] },
      },
    };
    const messages = checkMView(wrong, people).map((d) => `${d.path}: ${d.message}`);
    expect(messages).toEqual([
      expect.stringContaining('views.spread.attribute'),
      expect.stringContaining('views.flat.max'),
      expect.stringContaining('views.counted.series[0].measure'),
    ]);
  });

  it('records the coefficient as the model runs, and the distribution of the latest period', () => {
    const compiled = compileModel(people, { mview });
    const root = new RootScape(compiled, { seed: 4 });
    root.run(2);
    const wealth = (
      root.scapes.find((s) => s.members.length === 5)!.members as unknown as {
        values: number[];
      }[]
    ).map((p) => p.values[0]!);
    expect(root.data.latest('person.wealth.gini')).toBeCloseTo(gini(wealth));
    const mean = wealth.reduce((a, b) => a + b, 0) / wealth.length;
    const variance = wealth.reduce((a, b) => a + (b - mean) ** 2, 0) / (wealth.length - 1);
    expect(root.data.latest('person.wealth.variance')).toBeCloseTo(variance);
    expect(root.data.latest('person.wealth.stdDev')).toBeCloseTo(Math.sqrt(variance));
    const counts = root.data.distributionCounts('histogram.spread');
    expect([...counts].reduce((a, b) => a + b, 0)).toBe(5);
    expect(root.allViews.map((view) => view.type)).toEqual(
      expect.arrayContaining(['timeSeries', 'histogram']),
    );
  });
});

describe('a parameter set while the model runs', () => {
  it('reaches the model s root attributes, so that an mview can make it live', () => {
    const counter: Model = upgradedModel({
      schemaVersion: 2,
      id: 'counter',
      language: 'typescript',
      attributes: {
        step: { type: 'integer', default: 1 },
        total: { type: 'integer', default: 0, gatherData: true },
      },
      acts: {
        tick: { kind: 'rule', targets: ['next'] },
        next: {
          kind: 'evaluate',
          selected: 'tick',
          function: 'add',
          inputs: [{ attribute: 'total' }, { attribute: 'step' }],
          targets: ['keep'],
        },
        keep: {
          kind: 'set',
          selected: 'tick',
          attribute: 'total',
          parameter: { evaluate: 'next' },
        },
      },
    });
    for (const execution of ['interpreted', 'generated'] as const) {
      const root = new RootScape(
        compileModel(counter, {
          mview: { schemaVersion: 1, id: 'counter', live: ['step'] },
          execution,
        }),
        { seed: 1 },
      );
      root.run(2);
      root.setParameter('step', 10);
      root.run(2);
      expect(root.data.latest('counter.total.sum'), execution).toBe(22);
    }
  });
});

describe('several views of a lattice, each with a style', () => {
  const look = (color: string) => ({
    kind: '2d' as const,
    acts: {
      look: { kind: 'rule' as const, space: 'board', targets: ['paint'] },
      paint: { kind: 'evaluate' as const, selected: 'look', function: color, targets: ['shape'] },
      shape: {
        kind: 'evaluate' as const,
        selected: 'look',
        function: 'shapeRectangle',
        targets: ['fill'],
      },
      fill: { kind: 'evaluate' as const, selected: 'look', function: 'graphicFill' },
    },
  });
  const tiles: Model = upgradedModel({
    schemaVersion: 2,
    id: 'tiles',
    language: 'typescript',
    spaces: {
      board: {
        kind: 'grid',
        neighborhood: 'moore',
        dimensions: ['width', 'height'],
        cells: 'tile',
        attributes: {
          width: { type: 'integer', default: 2 },
          height: { type: 'integer', default: 2 },
        },
      },
    },
    acts: {
      setUp: { kind: 'build' },
    },
    agents: {
      tile: { kind: 'agent', styles: { redStyle: look('colorRed'), blueStyle: look('colorBlue') } },
    },
  });

  it('draw a lattice once for each, with the style the view names', () => {
    const views: MView = {
      schemaVersion: 1,
      id: 'tiles',
      views: {
        red: { kind: 'space', space: 'board', title: 'Red' },
        blue: { kind: 'space', space: 'board', title: 'Blue', style: 'blueStyle' },
      },
    };
    expect(checkMView(views, tiles)).toEqual([]);
    const root = new RootScape(compileModel(tiles, { mview: views }), { seed: 1 });
    const grids = root.allViews.filter((view) => view.type === 'grid') as unknown as {
      title: string;
      cellColor: (cell: unknown) => number;
    }[];
    expect(grids.map((view) => view.title)).toEqual(['Red', 'Blue']);
    const cell = (root.scapes.find((s) => s.members.length === 4)!.members as unknown[])[0];
    expect(grids.map((view) => view.cellColor(cell))).toEqual([colors.red, colors.blue]);
    const wrong: MView = {
      ...views,
      views: { nobody: { kind: 'space', space: 'board', style: 'greenStyle' } },
    };
    expect(checkMView(wrong, tiles).map((d) => d.message)).toEqual([
      expect.stringContaining('No agent of the model has a style `greenStyle`'),
    ]);
  });
});

describe('a measure of some of the agents', () => {
  const crowd: Model = {
    ...people,
    id: 'crowd',
    agents: {
      person: {
        ...people.agents!['person']!,
        attributes: {
          wealth: { type: 'real' },
          side: { type: 'state', options: { left: {}, right: {} } },
        },
        acts: {
          ...(people.agents!['person'] as unknown as { acts: Record<string, never> }).acts,
          pick: {
            kind: 'initialize',
            targets: ['toss', 'keep'],
          } as never,
          toss: {
            kind: 'evaluate',
            selected: 'pick',
            function: 'randomState',
            inputs: [{ attribute: 'person.side' }],
            targets: ['setSide'],
          } as never,
          setSide: {
            kind: 'set',
            selected: 'pick',
            attribute: 'person.side',
            parameter: { evaluate: 'toss' },
          } as never,
          keep: {
            kind: 'set',
            selected: 'pick',
            attribute: 'person.wealth',
            parameter: { literal: 1 },
          } as never,
        },
      },
    },
  };
  const views: MView = {
    schemaVersion: 1,
    id: 'crowd',
    views: {
      lefts: {
        kind: 'chart',
        title: 'Left',
        series: [
          {
            measure: 'average',
            agent: 'person',
            attribute: 'wealth',
            where: { attribute: 'side', value: 'left' },
          },
        ],
      },
    },
  };

  it('is checked, labelled and recorded for only those agents', () => {
    expect(checkMView(views, crowd)).toEqual([]);
    const bad: MView = {
      ...views,
      views: {
        lefts: {
          kind: 'chart',
          title: 'Bad',
          series: [
            {
              measure: 'average',
              agent: 'person',
              attribute: 'wealth',
              where: { attribute: 'side', value: 'middle' },
            },
            { measure: 'count', agent: 'person', where: { attribute: 'side', value: 'left' } },
            {
              measure: 'average',
              agent: 'person',
              attribute: 'wealth',
              where: { attribute: 'wealth', value: true },
            },
          ],
        },
      },
    };
    expect(checkMView(bad, crowd).map((d) => d.path)).toEqual([
      'views.lefts.series[0].where.value',
      'views.lefts.series[1].where',
      'views.lefts.series[2].where',
    ]);
    const root = new RootScape(compileModel(crowd, { mview: views }), { seed: 3 });
    root.run(1);
    const members = root.scapes.find((s) => s.members.length === 5)!.members as unknown as {
      values: unknown[];
    }[];
    const lefts = members.filter((p) => p.values[1] === 'left').length;
    expect(root.data.latest('person.wealth@side=left.count')).toBe(lefts);
    expect(root.data.latest('person.wealth@side=left.mean')).toBe(lefts > 0 ? 1 : 0);
    expect(root.allViews.find((v) => v.type === 'timeSeries')?.labels).toEqual({
      'person.wealth@side=left.mean': 'Mean wealth (left)',
    });
  });
});

describe('a chart of values worked out from measurements', () => {
  const left = { measure: 'count', agent: 'person', attribute: 'side', qualifier: 'left' } as const;
  const all = { measure: 'count', agent: 'person' } as const;
  const crowd: Model = {
    ...people,
    id: 'crowd',
    agents: {
      person: {
        kind: 'agent',
        attributes: {
          wealth: { type: 'real' },
          side: { type: 'state', options: { left: {}, right: {} } },
        },
        acts: {
          pick: { kind: 'initialize', targets: ['toss'] },
          toss: {
            kind: 'evaluate',
            selected: 'pick',
            function: 'randomState',
            inputs: [{ attribute: 'person.side' }],
            targets: ['setSide'],
          },
          setSide: {
            kind: 'set',
            selected: 'pick',
            attribute: 'person.side',
            parameter: { evaluate: 'toss' },
          },
        },
      },
    },
  };
  const views: MView = {
    schemaVersion: 1,
    id: 'crowd',
    views: {
      shares: {
        kind: 'chart',
        title: 'Shares',
        series: [
          { formula: { ratio: [left, all] }, label: 'Left share' },
          { formula: { scale: { ratio: [left, all] }, by: 100 }, label: 'Percent' },
          { formula: { product: [left, all] }, label: 'Left times all', color: '#ff0000' },
          {
            formula: {
              ratio: [
                left,
                { measure: 'count', agent: 'person', attribute: 'side', qualifier: 'right' },
              ],
            },
            label: 'Left to right',
          },
          { formula: { root: { product: [left, all] } }, label: 'Root' },
        ],
      },
      notLeft: {
        kind: 'chart',
        title: 'Not left',
        series: [
          {
            measure: 'average',
            agent: 'person',
            attribute: 'wealth',
            where: { attribute: 'side', value: 'left', not: true },
          },
        ],
      },
    },
  };

  it('are checked, and recorded as series of their own', () => {
    expect(checkMView(views, crowd)).toEqual([]);
    const wrong: MView = {
      ...views,
      views: {
        shares: {
          kind: 'chart',
          title: 'Wrong',
          series: [
            { formula: { ratio: [left, { measure: 'count', agent: 'nobody' }] }, label: 'x' },
          ],
        },
      },
    };
    expect(checkMView(wrong, crowd).map((d) => d.path)).toEqual([
      'views.shares.series[0].formula[1].agent',
    ]);
    const root = new RootScape(compileModel(crowd, { mview: views }), { seed: 3 });
    root.run(1);
    const lefts = root.data.latest('person.side.left');
    expect(root.data.latest('formula.shares.0')).toBeCloseTo(lefts / 5);
    expect(root.data.latest('formula.shares.1')).toBeCloseTo((lefts / 5) * 100);
    expect(root.data.latest('formula.shares.2')).toBeCloseTo(lefts * 5);
    const rights = root.data.latest('person.side.right');
    expect(root.data.latest('formula.shares.3')).toBeCloseTo(rights === 0 ? 0 : lefts / rights);
    expect(root.data.latest('formula.shares.4')).toBeCloseTo(Math.sqrt(lefts * 5));
    const chart = root.allViews.find((v) => v.title === 'Shares') as unknown as {
      series: string[];
      labels: Record<string, string>;
    };
    expect(chart.series).toEqual([
      'formula.shares.0',
      'formula.shares.1',
      'formula.shares.2',
      'formula.shares.3',
      'formula.shares.4',
    ]);
    expect(chart.labels['formula.shares.0']).toBe('Left share');
    // the free: not on the left
    expect(root.data.series.map((s) => s.id)).toContain('person.wealth@side!=left.mean');
  });
});
