// SPDX-License-Identifier: EPL-2.0
import { RootScape, type Agent, type Scape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { checkModel, checkSuiteMethods } from './check';
import { compileModel, generationReport } from './interpreter';
import { collectMethods, defineMethod, type MethodImplementations } from './method';
import type { Holder, InterpAgent } from './runtime';
import type { Model } from './types';
import { defineValueMethod } from './value-method';
import { upgradedModel } from './upgrade';

/*
 * Value methods (R21): functions a suite provides, called where a library function is called.
 * Here each bug finds the other bug whose `size` gives the greatest `score` with its own, and
 * keeps the score: the select chooses the agents, the value method only computes.
 */

const score = defineValueMethod(
  {
    label: 'Score',
    description: 'The product of two sizes, less their difference.',
    inputs: { mine: 'real', theirs: { type: 'real', label: 'Theirs' } },
    output: 'real',
  },
  ({ mine, theirs }) => mine * theirs - Math.abs(mine - theirs),
);
const tally = defineValueMethod({ inputs: { items: 'vector' }, output: 'integer' }, ({ items }) =>
  items.reduce<number>((sum, item) => sum + Number(item), 0),
);
const double = defineValueMethod({ inputs: { items: 'vector' }, output: 'real[]' }, ({ items }) =>
  items.map((item) => Number(item) * 2),
);
const bigger = defineValueMethod(
  { inputs: { a: 'real', b: 'real' }, output: 'boolean' },
  ({ a, b }) => a > b,
);

const methods: MethodImplementations = new Map([
  ['score', score],
  ['tally', tally],
  ['double', double],
  ['bigger', bigger],
]);

function model(): Model {
  return upgradedModel({
    schemaVersion: 2,
    id: 'test',
    language: 'typescript',
    acts: {
      build: { kind: 'build', targets: ['createBugs'] },
      createBugs: {
        kind: 'create',
        selected: 'build',
        agent: 'bug',
        agentCount: { literal: 6 },
      },
    },
    agents: {
      bug: {
        kind: 'agent',
        label: 'Bug',
        pluralLabel: 'Bugs',
        attributes: {
          size: { type: 'real' },
          best: { type: 'real' },
          counts: { type: 'integer', size: 3, default: [1, 2, 3] },
          doubled: { type: 'real', size: 3 },
          sum: { type: 'integer' },
          wins: { type: 'integer' },
        },
        acts: {
          start: { kind: 'initialize', targets: ['draw'] },
          draw: { kind: 'evaluate', selected: 'start', function: 'randomUnit', targets: ['grow'] },
          grow: {
            kind: 'set',
            selected: 'start',
            attribute: 'bug.size',
            parameter: { evaluate: 'draw' },
          },
          look: { kind: 'rule', targets: ['partner', 'sumCounts', 'doubleCounts'] },
          partner: { kind: 'select', selected: 'look', agent: 'bug', targets: ['most'] },
          most: {
            kind: 'query',
            selected: 'partner',
            function: 'maximize',
            inputs: [{ evaluate: 'theirScore' }],
            targets: ['keep', 'compare'],
          },
          theirScore: {
            kind: 'evaluate',
            selected: 'partner',
            function: 'score',
            inputs: [{ attribute: 'bug.size', selected: 'look' }, { attribute: 'bug.size' }],
          },
          keep: {
            kind: 'set',
            selected: 'look',
            attribute: 'bug.best',
            parameter: { evaluate: 'theirScore' },
          },
          compare: {
            kind: 'query',
            selected: 'look',
            function: 'bigger',
            inputs: [{ attribute: 'bug.size' }, { attribute: 'bug.size', selected: 'partner' }],
            targets: ['oneMore'],
          },
          oneMore: {
            kind: 'evaluate',
            selected: 'look',
            function: 'increment',
            inputs: [{ attribute: 'bug.wins' }],
            targets: ['countWin'],
          },
          countWin: {
            kind: 'set',
            selected: 'look',
            attribute: 'bug.wins',
            parameter: { evaluate: 'oneMore' },
          },
          sumCounts: {
            kind: 'evaluate',
            selected: 'look',
            function: 'tally',
            inputs: [{ attribute: 'bug.counts' }],
            targets: ['setSum'],
          },
          setSum: {
            kind: 'set',
            selected: 'look',
            attribute: 'bug.sum',
            parameter: { evaluate: 'sumCounts' },
          },
          doubleCounts: {
            kind: 'evaluate',
            selected: 'look',
            function: 'double',
            inputs: [{ attribute: 'bug.counts' }],
            targets: ['setDoubled'],
          },
          setDoubled: {
            kind: 'set',
            selected: 'look',
            attribute: 'bug.doubled',
            parameter: { evaluate: 'doubleCounts' },
          },
        },
      },
    },
  });
}

type Bug = InterpAgent & Holder;
const value = (bug: Bug, id: string) => bug.values[bug.info.attribute.get(id)!.index];

function bugs(m: Model, execution: 'interpreted' | 'generated', given = methods): Bug[] {
  const compiled = compileModel(m, { execution, methods: given });
  if (execution === 'generated') expect(generationReport(compiled)!.interpreted).toEqual([]);
  const root = new RootScape(compiled, { seed: 3 });
  root.run(2);
  const scape = root.scapes.find((s) => s.name === 'Bugs') as Scape<Agent>;
  return scape.members as unknown as Bug[];
}

const messages = (m: Model, given = methods) =>
  checkModel(m, undefined, given).map((d) => d.message);

describe('value methods (R21)', () => {
  it('pass the checker, typed by their declarations', () => {
    expect(checkModel(model(), undefined, methods)).toEqual([]);
  });

  for (const execution of ['interpreted', 'generated'] as const) {
    it(`are called by evaluates and queries, and by a selection for each candidate (${execution})`, () => {
      const found = bugs(model(), execution);
      const sizes = found.map((bug) => value(bug, 'size') as number);
      found.forEach((bug, i) => {
        const others = sizes.filter((_, j) => j !== i);
        const best = Math.max(
          ...others.map((theirs) => sizes[i]! * theirs - Math.abs(sizes[i]! - theirs)),
        );
        expect(value(bug, 'best')).toBeCloseTo(best, 12);
        expect(value(bug, 'sum')).toBe(6);
        expect(value(bug, 'doubled')).toEqual([2, 4, 6]);
      });
      // A bug wins when it is bigger than the partner it chose; each period counts once.
      expect(found.some((bug) => (value(bug, 'wins') as number) > 0)).toBe(true);
    });
  }

  it('give the same run interpreted and generated', () => {
    const run = (execution: 'interpreted' | 'generated') =>
      bugs(model(), execution).map((bug) => [value(bug, 'best'), value(bug, 'wins')]);
    expect(run('generated')).toEqual(run('interpreted'));
  });

  it('are an error where unknown, named by the call', () => {
    const m = model();
    (m.agents!.bug!.acts!.theirScore as { function: string }).function = 'scor';
    expect(checkModel(m, undefined, methods)).toEqual([
      expect.objectContaining({
        path: 'agents.bug.acts.theirScore.function',
        message: expect.stringMatching(
          /`scor` is not a function of the library or a value method of the suite.*`score`/,
        ),
      }),
    ]);
  });

  it('are an error with the wrong number of inputs', () => {
    const m = model();
    (m.agents!.bug!.acts!.theirScore as { inputs: unknown[] }).inputs.pop();
    expect(checkModel(m, undefined, methods)).toEqual([
      expect.objectContaining({
        path: 'agents.bug.acts.theirScore.inputs',
        message: '`score` takes 2 inputs (mine, theirs); this evaluate has 1.',
      }),
    ]);
  });

  it('are an error with an input of the wrong type, vectors included', () => {
    const m = model();
    (m.agents!.bug!.acts!.theirScore as { inputs: unknown[] }).inputs[1] = { literal: 'big' };
    (m.agents!.bug!.acts!.sumCounts as { inputs: unknown[] }).inputs[0] = {
      attribute: 'bug.size',
    };
    // A vector where a single value goes is not taken item by item, as a library function's is.
    (m.agents!.bug!.acts!.theirScore as { inputs: unknown[] }).inputs[0] = {
      attribute: 'bug.counts',
      selected: 'look',
    };
    const found = checkModel(m, undefined, methods).filter((d) => d.severity === 'error');
    expect(found.map((d) => d.path).sort()).toEqual([
      'agents.bug.acts.sumCounts.inputs[0]',
      'agents.bug.acts.theirScore.inputs[0]',
      'agents.bug.acts.theirScore.inputs[1]',
    ]);
    expect(found.map((d) => d.message).join('\n')).toContain('Input `theirs` of `score`');
  });

  it('are typed by their declared result where they are used', () => {
    const m = model();
    // `score` returns a real, which an integer attribute does not take.
    (m.agents!.bug!.acts!.keep as { attribute: string }).attribute = 'bug.sum';
    expect(messages(m)).toEqual([expect.stringContaining('real')]);
    const n = model();
    // `bigger` returns a boolean, so it may be a query; `score` may not.
    (n.agents!.bug!.acts!.compare as { function: string }).function = 'score';
    expect(messages(n)).toEqual([expect.stringContaining('is not a condition')]);
  });

  it('are an error where a library function has the same name', () => {
    const m = model();
    (m.agents!.bug!.acts!.theirScore as { function: string }).function = 'max';
    const clash = new Map([...methods, ['max', score]]);
    expect(checkModel(m, undefined, clash)).toEqual([
      expect.objectContaining({
        path: 'agents.bug.acts.theirScore.function',
        severity: 'error',
        message: expect.stringContaining(
          '`max` is both a function of the library and a value method',
        ),
      }),
    ]);
  });

  it('do not implement a method act of their name', () => {
    const m = model();
    m.agents!.bug!.acts!.score = { kind: 'method', selected: 'look' };
    (m.agents!.bug!.acts!.setSum as { targets?: string[] }).targets = ['score'];
    expect(messages(m)).toEqual([
      expect.stringContaining("`score` of the suite's methods is a value method"),
    ]);
  });

  it('fail, naming the method, when they return the wrong type', () => {
    const wrong = new Map([
      ...methods,
      [
        'score',
        defineValueMethod({ inputs: { a: 'real', b: 'real' }, output: 'real' }, () => 'x' as never),
      ],
    ]);
    expect(() => bugs(model(), 'interpreted', wrong)).toThrow(
      'Value method `score` returned "x", which is not a real.',
    );
  });

  it('are gathered from a methods folder with the act methods', async () => {
    const eat = defineMethod(() => {});
    const found = await collectMethods({
      'a.ts': () => Promise.resolve({ eat, score }),
      'b.ts': () => Promise.resolve({ tally }),
    });
    expect([...found.keys()]).toEqual(['eat', 'score', 'tally']);
  });

  it('are warned of when no model of the suite calls them', () => {
    expect(checkSuiteMethods([model()], methods)).toEqual([]);
    expect(checkSuiteMethods([model()], new Map([...methods, ['unused', score]]))).toEqual([
      expect.objectContaining({
        severity: 'warning',
        message: expect.stringContaining('the value method `unused`'),
      }),
    ]);
  });
});
