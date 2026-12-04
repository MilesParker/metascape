// SPDX-License-Identifier: EPL-2.0
import { RootScape, type Agent, type Scape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { checkModel } from './check';
import { compileModel, generationReport } from './interpreter';
import type { Holder, InterpAgent } from './runtime';
import type { Model, PickCount } from './types';
import { upgradedModel } from './upgrade';

/*
 * A rule's `pick` (MetaABM's ASchedule.pick, "how many agents to execute the schedule against"):
 * the rule runs for that many of the agents in a period, drawn at random without replacement.
 * Each bug counts the periods it acted in, and the scape counts the acts of the period.
 */

function model(pick: PickCount | undefined, bugs = 10): Model {
  return upgradedModel({
    schemaVersion: 2,
    id: 'test',
    language: 'typescript',
    attributes: {
      bugCount: { type: 'integer', default: bugs },
      perPeriod: { type: 'integer', derived: true },
      share: { type: 'real', default: 0.5 },
      acted: { type: 'integer' },
    },
    acts: {
      build: { kind: 'build', targets: ['createBugs'] },
      createBugs: {
        kind: 'create',
        selected: 'build',
        agent: 'bug',
        agentCount: { attribute: 'bugCount' },
      },
      fifth: { kind: 'derive', attribute: 'perPeriod', targets: ['bugsOverFive'] },
      bugsOverFive: {
        kind: 'evaluate',
        selected: 'fifth',
        function: 'div',
        inputs: [{ attribute: 'bugCount' }, { literal: 5 }],
      },
      clear: { kind: 'rule', targets: ['none'] },
      none: { kind: 'set', selected: 'clear', attribute: 'acted', parameter: { constant: 'zero' } },
    },
    agents: {
      bug: {
        kind: 'agent',
        label: 'Bug',
        pluralLabel: 'Bugs',
        attributes: { turns: { type: 'integer' }, x: { type: 'integer' } },
        acts: {
          act: { kind: 'rule', ...(pick !== undefined && { pick }), targets: ['more', 'oneMore'] },
          more: {
            kind: 'evaluate',
            selected: 'act',
            function: 'increment',
            inputs: [{ attribute: 'bug.turns' }],
            targets: ['count'],
          },
          count: {
            kind: 'set',
            selected: 'act',
            attribute: 'bug.turns',
            parameter: { evaluate: 'more' },
          },
          oneMore: {
            kind: 'evaluate',
            selected: 'act',
            function: 'increment',
            inputs: [{ attribute: 'acted' }],
            targets: ['countActed'],
          },
          countActed: {
            kind: 'set',
            selected: 'act',
            attribute: 'acted',
            parameter: { evaluate: 'oneMore' },
          },
        },
      },
    },
  });
}

type Bug = InterpAgent & Holder;
const value = (holder: Holder, id: string) =>
  holder.values[holder.info.attribute.get(id)!.index] as number;

function run(m: Model, execution: 'interpreted' | 'generated', periods: number, seed = 1) {
  const compiled = compileModel(m, { execution });
  if (execution === 'generated') expect(generationReport(compiled)!.interpreted).toEqual([]);
  const root = new RootScape(compiled, { seed });
  const perPeriod: number[] = [];
  for (let t = 0; t < periods; t++) {
    root.run(1);
    perPeriod.push(value(root.scapes[0]!.members[0] as unknown as Holder, 'acted'));
  }
  const bugs = (root.scapes.find((s) => s.name === 'Bugs') as Scape<Agent>)
    .members as unknown as Bug[];
  return { perPeriod, turns: bugs.map((bug) => value(bug, 'turns')) };
}

describe("a rule's pick", () => {
  it('passes the checker as a number or an integer attribute of the model', () => {
    expect(checkModel(model(3))).toEqual([]);
    expect(checkModel(model({ attribute: 'perPeriod' }))).toEqual([]);
    expect(checkModel(model({ attribute: 'bugCount' }))).toEqual([]);
  });

  for (const execution of ['interpreted', 'generated'] as const) {
    it(`runs the rule for that many agents a period, each at most once (${execution})`, () => {
      const { perPeriod, turns } = run(model(3), execution, 40);
      expect(perPeriod).toEqual(Array.from({ length: 40 }, () => 3));
      expect(turns.reduce((a, b) => a + b, 0)).toBe(120);
      // Drawn afresh each period: every bug gets turns, about 12 each.
      expect(Math.min(...turns)).toBeGreaterThan(3);
    });

    it(`reads the count from an attribute each period (${execution})`, () => {
      expect(run(model({ attribute: 'perPeriod' }, 20), execution, 5).perPeriod).toEqual([
        4, 4, 4, 4, 4,
      ]);
    });

    it(`runs for every agent when the count is as many or more (${execution})`, () => {
      expect(run(model(25), execution, 3).perPeriod).toEqual([10, 10, 10]);
      expect(run(model(0), execution, 3).perPeriod).toEqual([0, 0, 0]);
      expect(run(model(undefined), execution, 3).perPeriod).toEqual([10, 10, 10]);
    });
  }

  it('draws the same agents interpreted and generated', () => {
    expect(run(model(3), 'generated', 10, 7)).toEqual(run(model(3), 'interpreted', 10, 7));
  });

  it('is an error unless a whole number or an integer attribute of the model', () => {
    const messages = (pick: PickCount) => checkModel(model(pick)).map((d) => d.message);
    expect(messages(-1)).toEqual([expect.stringContaining('a whole number, not -1')]);
    expect(messages(2.5)).toEqual([expect.stringContaining('a whole number, not 2.5')]);
    expect(messages({ attribute: 'share' })).toEqual([
      expect.stringContaining('must be an integer attribute'),
    ]);
    expect(messages({ attribute: 'bug.x' })).toEqual([
      expect.stringContaining('is not an attribute of the model or of a scape that holds `bug`'),
    ]);
  });
});
