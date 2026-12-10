// SPDX-License-Identifier: EPL-2.0
import { RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { checkMView } from '../mview/check';
import type { MView } from '../mview/types';
import { checkModel } from './check';
import { hueColor, turnToward, Vector2D } from './functions';
import { compileModel, generationReport } from './interpreter';
import type { InterpAgent } from './runtime';
import type { Act, Model } from './types';

// Two movers in a periodic plane of 10 by 10, at random places.

const model = (acts: Record<string, Act>, attributes: Model['attributes'] = {}): Model => ({
  schemaVersion: 4,
  id: 'test',
  language: 'typescript',
  attributes,
  acts: {
    build: { kind: 'build', targets: ['make'] },
    make: { kind: 'create', selected: 'build', agent: 'mover', agentCount: { literal: 2 } },
  },
  spaces: {
    plane: {
      kind: 'continuous',
      borderRule: 'periodic',
      dimensions: ['size', 'size'],
      occupants: ['mover'],
      attributes: { size: { type: 'real', default: 10 } },
    },
  },
  agents: {
    mover: {
      kind: 'agent',
      label: 'Mover',
      pluralLabel: 'Movers',
      attributes: {
        found: { type: 'vector2D' },
        size: { type: 'real' },
      },
      acts: {
        ...acts,
      },
    },
  },
});

describe('2D vector functions', () => {
  it('turn toward a heading the shorter way round, by at most a limit', () => {
    expect(turnToward(0, 0.2, 0.5)).toBeCloseTo(0.2, 12);
    expect(turnToward(0, 2, 0.5)).toBeCloseTo(0.5, 12);
    // From just short of a half turn to just past it: the shorter way is through π.
    expect(turnToward(3, -3, 1)).toBeCloseTo(-3, 12);
    expect(turnToward(3, -3, 0.1)).toBeCloseTo(3.1, 12);
  });

  it('colour a heading round the wheel, red at 0', () => {
    expect(hueColor(0)).toBe(0xff0000);
    expect(hueColor((2 * Math.PI) / 3)).toBe(0x00ff00);
    expect(hueColor((4 * Math.PI) / 3)).toBe(0x0000ff);
    expect(hueColor(2 * Math.PI)).toBe(0xff0000);
    expect(hueColor(-Math.PI / 2)).toBe(hueColor((3 * Math.PI) / 2));
  });

  it('are values', () => {
    const v = new Vector2D(3, 4);
    expect(v.magnitude).toBe(5);
    expect(Object.isFrozen(v)).toBe(true);
    expect(Vector2D.along(Math.PI / 2, 2).y).toBeCloseTo(2, 12);
  });
});

/** Each period every mover keeps its displacement to the other plus its own along(heading, 1), and the mean of those. */
const steps: Record<string, Act> = {
  look: { kind: 'rule', space: 'plane', targets: ['other'] },
  other: {
    kind: 'select',
    selected: 'look',
    agent: 'mover',
    space: 'plane',
    targets: ['otherWithin'],
  },
  otherWithin: {
    kind: 'query',
    selected: 'other',
    function: 'within',
    inputs: [{ literal: 100, type: 'real' }],
    targets: ['otherAll'],
  },
  otherAll: { kind: 'query', selected: 'other', function: 'all', targets: ['toOther'] },
  toOther: {
    kind: 'evaluate',
    selected: 'other',
    function: 'displacement',
    targets: ['meanWay'],
  },
  facing: {
    kind: 'evaluate',
    selected: 'look',
    function: 'along',
    inputs: [{ attribute: 'mover.heading' }, { literal: 1, type: 'real' }],
    targets: ['both'],
  },
  meanWay: {
    kind: 'evaluate',
    selected: 'other',
    function: 'mean',
    inputs: [{ evaluate: 'toOther' }],
    targets: ['facing'],
  },
  both: {
    kind: 'evaluate',
    selected: 'look',
    function: 'add',
    inputs: [{ evaluate: 'meanWay' }, { evaluate: 'facing' }],
    targets: ['keep'],
  },
  keep: {
    kind: 'set',
    selected: 'look',
    attribute: 'mover.found',
    parameter: { evaluate: 'both' },
    targets: ['length'],
  },
  length: {
    kind: 'evaluate',
    selected: 'look',
    function: 'magnitude',
    inputs: [{ evaluate: 'meanWay' }],
    targets: ['keepSize'],
  },
  keepSize: {
    kind: 'set',
    selected: 'look',
    attribute: 'mover.size',
    parameter: { evaluate: 'length' },
  },
};

describe('2D vectors in a model', () => {
  it('check', () => {
    expect(checkModel(model(steps)).filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('do not mix with numbers', () => {
    const wrong = {
      ...steps,
      both: { ...steps['both']!, inputs: [{ evaluate: 'facing' }, { attribute: 'mover.size' }] },
    } as Record<string, Act>;
    expect(
      checkModel(model(wrong))
        .filter((d) => d.severity === 'error')
        .map((d) => d.message),
    ).toEqual([expect.stringContaining('takes a 2D vector')]);
  });

  for (const execution of ['generated', 'interpreted'] as const) {
    it(`work out the shorter way round, and means and sums of them (${execution})`, () => {
      const compiled = compileModel(model(steps), { execution });
      if (execution === 'generated') expect(generationReport(compiled)?.interpreted).toEqual([]);
      const root = new RootScape(compiled, { seed: 1 });
      root.iterate();
      const movers = root.scapes.find((s) => s.name === 'Movers')!
        .members as unknown as InterpAgent[];
      const shorter = (d: number) => d - 10 * Math.round(d / 10);
      movers.forEach((mover, i) => {
        const other = movers[1 - i]!;
        const way = new Vector2D(shorter(other.x - mover.x), shorter(other.y - mover.y));
        const found = mover.values[mover.info.attribute.get('found')!.index] as Vector2D;
        // Heading 0: along(0, 1) is (1, 0).
        expect(found.x).toBeCloseTo(way.x + 1, 9);
        expect(found.y).toBeCloseTo(way.y, 9);
        expect(mover.values[mover.info.attribute.get('size')!.index]).toBeCloseTo(way.magnitude, 9);
      });
    });
  }
});

describe('a chart formula of 2D vectors', () => {
  const view = (formula: unknown): MView =>
    ({
      schemaVersion: 1,
      id: 'v',
      views: { c: { kind: 'chart', title: 'C', series: [{ formula, label: 'L' }] } },
    }) as MView;
  const polarization = {
    function: 'magnitude',
    inputs: [
      {
        mean: { function: 'along', inputs: [{ attribute: 'heading' }, { literal: 1 }] },
        agent: 'mover',
      },
    ],
  };

  it('checks, and is charted as a number', () => {
    expect(checkMView(view(polarization), model(steps))).toEqual([]);
    expect(checkMView(view(polarization.inputs[0]), model(steps)).map((d) => d.message)).toEqual([
      expect.stringContaining('this formula is a 2D vector'),
    ]);
  });

  it('is worked out over the agents', () => {
    const root = new RootScape(compileModel(model(steps), { mview: view(polarization) }), {
      seed: 1,
    });
    root.iterate();
    // Every mover's heading is 0: they agree.
    expect(root.data.latest('formula.c.0')).toBeCloseTo(1, 12);
  });
});
