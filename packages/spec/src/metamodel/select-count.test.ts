// SPDX-License-Identifier: EPL-2.0
import { RootScape, type Agent, type Scape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { checkModel } from './check';
import { compileModel, generationReport } from './interpreter';
import type { Holder, InterpAgent } from './runtime';
import type { Model } from './types';

/*
 * The cardinality terms `draw` and `sample`: a selection of a number of agents, with and without
 * replacement. A chooser draws (or samples) twelve of five persons each period, and each person
 * counts how often it was chosen. At the start it also links itself to twelve draws in a network
 * whose links may repeat, and each period every person counts the links it is at the end of.
 */

function model(term: 'draw' | 'sample', multipleLinks: boolean): Model {
  return {
    schemaVersion: 2,
    id: 'test',
    language: 'typescript',
    acts: {
      build: { kind: 'build', targets: ['createChooser', 'createPersons'] },
      createChooser: { kind: 'create', selected: 'build', agent: 'chooser' },
      createPersons: {
        kind: 'create',
        selected: 'build',
        agent: 'person',
        agentCount: { literal: 5 },
      },
    },
    agents: {
      chooser: {
        kind: 'agent',
        label: 'Chooser',
        acts: {
          start: { kind: 'initialize', targets: ['ties'] },
          ties: {
            kind: 'select',
            selected: 'start',
            agent: 'person',
            targets: ['twelveTies'],
          },
          twelveTies: {
            kind: 'query',
            selected: 'ties',
            function: 'draw',
            inputs: [{ literal: 12 }],
            targets: ['tie'],
          },
          tie: {
            kind: 'connect',
            selected: 'start',
            destination: 'ties',
            within: 'net',
          },
          choose: { kind: 'rule', targets: ['chosen', 'linked'] },
          chosen: {
            kind: 'select',
            selected: 'choose',
            agent: 'person',
            targets: ['twelve'],
          },
          twelve: {
            kind: 'query',
            selected: 'chosen',
            function: term,
            inputs: [{ literal: 12 }],
            targets: ['once'],
          },
          once: {
            kind: 'evaluate',
            selected: 'chosen',
            function: 'increment',
            inputs: [{ attribute: 'person.times' }],
            targets: ['countOnce'],
          },
          countOnce: {
            kind: 'set',
            selected: 'chosen',
            attribute: 'person.times',
            parameter: { evaluate: 'once' },
          },
          linked: {
            kind: 'select',
            selected: 'choose',
            agent: 'person',
            space: 'net',
            targets: ['linkedTo', 'everyLink'],
          },
          linkedTo: { kind: 'query', selected: 'linked', function: 'neighbor', targets: ['link'] },
          everyLink: { kind: 'query', selected: 'linked', function: 'all', targets: ['link'] },
          link: { kind: 'all', selected: 'linked', targets: ['oneLink'] },
          oneLink: {
            kind: 'evaluate',
            selected: 'linked',
            function: 'increment',
            inputs: [{ attribute: 'person.links' }],
            targets: ['countLink'],
          },
          countLink: {
            kind: 'set',
            selected: 'linked',
            attribute: 'person.links',
            parameter: { evaluate: 'oneLink' },
          },
        },
      },
      person: {
        kind: 'agent',
        label: 'Person',
        pluralLabel: 'Persons',
        attributes: { times: { type: 'integer' }, links: { type: 'integer' } },
      },
    },
    spaces: {
      net: { kind: 'network', label: 'Ties', directed: true, multipleLinks },
    },
  };
}

function persons(m: Model, execution: 'interpreted' | 'generated', seed: number) {
  const compiled = compileModel(m, { execution });
  if (execution === 'generated') expect(generationReport(compiled)!.interpreted).toEqual([]);
  const root = new RootScape(compiled, { seed });
  root.run(1);
  const scape = root.scapes.find((s) => s.name === 'Persons') as Scape<Agent>;
  return scape.members.map((member) => {
    const person = member as unknown as InterpAgent & Holder;
    const at = (id: string) => person.values[person.info.attribute.get(id)!.index] as number;
    return { times: at('times'), links: at('links') };
  });
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

describe('draw and sample', () => {
  it('pass the checker', () => {
    expect(checkModel(model('draw', true))).toEqual([]);
    expect(checkModel(model('sample', false))).toEqual([]);
  });

  it('cannot be combined with all, or with each other', () => {
    const both = model('draw', true);
    const acts = both.agents!.chooser!.acts!;
    acts.everyChosen = { kind: 'query', selected: 'chosen', function: 'all', targets: ['once'] };
    (acts.chosen as { targets: string[] }).targets.push('everyChosen');
    expect(checkModel(both).map((d) => d.message)).toEqual([
      expect.stringContaining('cannot also choose all of them'),
    ]);
    const twice = model('draw', true);
    const own = twice.agents!.chooser!.acts!;
    own.sampled = {
      kind: 'query',
      selected: 'chosen',
      function: 'sample',
      inputs: [{ literal: 2 }],
      targets: ['once'],
    };
    (own.chosen as { targets: string[] }).targets.push('sampled');
    expect(checkModel(twice).map((d) => d.message)).toEqual([
      expect.stringContaining('at most one of nearest, minimize, maximize, draw and sample'),
    ]);
  });

  for (const execution of ['interpreted', 'generated'] as const) {
    it(`draw chooses with replacement, and links may repeat (${execution})`, () => {
      let repeated = 0;
      for (const seed of [1, 2, 3, 4]) {
        const found = persons(model('draw', true), execution, seed);
        expect(sum(found.map((p) => p.times))).toBe(12);
        expect(sum(found.map((p) => p.links))).toBe(12);
        if (found.some((p) => p.times > 1)) repeated++;
      }
      // Twelve draws of five always repeat one.
      expect(repeated).toBe(4);
    });

    it(`sample chooses each at most once, all of them if there are fewer (${execution})`, () => {
      const found = persons(model('sample', false), execution, 1);
      expect(found.map((p) => p.times)).toEqual([1, 1, 1, 1, 1]);
      // Without multiple links, twelve draws link the chooser to each person at most once.
      expect(found.every((p) => p.links <= 1)).toBe(true);
      expect(sum(found.map((p) => p.links))).toBeGreaterThan(0);
    });
  }

  it('give the same runs interpreted and generated', () => {
    for (const term of ['draw', 'sample'] as const) {
      expect(persons(model(term, true), 'generated', 7)).toEqual(
        persons(model(term, true), 'interpreted', 7),
      );
    }
  });
});
