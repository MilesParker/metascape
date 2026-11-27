// SPDX-License-Identifier: EPL-2.0
import { RootScape, type Agent, type Scape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { checkModel } from './check';
import { compileModel, generationReport } from './interpreter';
import type { Holder, InterpAgent } from './runtime';
import type { Model } from './types';

/*
 * A select's else: a `none` that the select's spatial terms alone feed negates no query, so it is
 * the select's "found nothing". MetaABM's Ascape generator wrote it as the `else` of
 * `if (found != null)` (`EndBlock` in Java.xpt, `BeginQuerySingle` in ScapeAspect.xpt). Here a bug
 * looks for a free neighbouring cell: it counts a find if there is one, and a miss if there is not.
 */

function model(bugs: number): Model {
  return {
    schemaVersion: 2,
    id: 'test',
    language: 'typescript',
    attributes: { bugCount: { type: 'integer', default: bugs } },
    acts: {
      build: { kind: 'build', targets: ['createBugs', 'fill'] },
      createBugs: {
        kind: 'create',
        selected: 'build',
        agent: 'bug',
        agentCount: { attribute: 'bugCount' },
      },
      fill: {
        kind: 'buildGrid',
        selected: 'build',
        agents: ['bug'],
        space: 'grid',
        fillAgent: 'cell',
      },
    },
    agents: {
      bug: {
        kind: 'agent',
        label: 'Bug',
        pluralLabel: 'Bugs',
        attributes: { found: { type: 'integer' }, missed: { type: 'integer' } },
        acts: {
          start: { kind: 'initialize', space: 'grid', targets: ['home'] },
          home: {
            kind: 'select',
            selected: 'start',
            agent: 'cell',
            space: 'grid',
            targets: ['homeFree'],
          },
          homeFree: {
            kind: 'query',
            selected: 'home',
            function: 'available',
            targets: ['settle'],
          },
          settle: { kind: 'move', selected: 'start', destination: 'home' },
          look: { kind: 'rule', targets: ['room'] },
          room: {
            kind: 'select',
            selected: 'look',
            agent: 'cell',
            space: 'grid',
            targets: ['near'],
          },
          near: { kind: 'query', selected: 'room', function: 'neighbor', targets: ['free'] },
          free: {
            kind: 'query',
            selected: 'room',
            function: 'available',
            targets: ['oneMore', 'noRoom'],
          },
          oneMore: {
            kind: 'evaluate',
            selected: 'look',
            function: 'increment',
            inputs: [{ attribute: 'bug.found' }],
            targets: ['countFound'],
          },
          countFound: {
            kind: 'set',
            selected: 'look',
            attribute: 'bug.found',
            parameter: { evaluate: 'oneMore' },
          },
          noRoom: { kind: 'none', selected: 'room', targets: ['oneMiss'] },
          oneMiss: {
            kind: 'evaluate',
            selected: 'look',
            function: 'increment',
            inputs: [{ attribute: 'bug.missed' }],
            targets: ['countMissed'],
          },
          countMissed: {
            kind: 'set',
            selected: 'look',
            attribute: 'bug.missed',
            parameter: { evaluate: 'oneMiss' },
          },
        },
      },
      cell: { kind: 'agent', label: 'Cell' },
    },
    spaces: {
      grid: {
        kind: 'grid',
        label: 'Grid',
        neighborhood: 'vonNeumann',
        borderRule: 'periodic',
        dimensions: ['width', 'height'],
        attributes: {
          width: { type: 'integer', default: 3 },
          height: { type: 'integer', default: 3 },
        },
      },
    },
  };
}

function counts(m: Model, execution: 'interpreted' | 'generated'): [number, number][] {
  const compiled = compileModel(m, { execution });
  if (execution === 'generated') expect(generationReport(compiled)!.interpreted).toEqual([]);
  const root = new RootScape(compiled, { seed: 1 });
  root.run(4);
  const bugs = root.scapes.find((scape) => scape.name === 'Bugs') as Scape<Agent>;
  return bugs.members.map((member) => {
    const bug = member as unknown as InterpAgent & Holder;
    const at = (id: string) => bug.values[bug.info.attribute.get(id)!.index] as number;
    return [at('found'), at('missed')];
  });
}

describe("a select's else", () => {
  it('passes the checker', () => {
    expect(checkModel(model(1))).toEqual([]);
  });

  for (const execution of ['interpreted', 'generated'] as const) {
    it(`goes on past the none only when nothing is found (${execution})`, () => {
      // Alone on the grid, a bug always finds a free neighbour.
      expect(counts(model(1), execution)).toEqual([[4, 0]]);
      // With every cell taken, none does.
      expect(counts(model(9), execution)).toEqual(Array.from({ length: 9 }, () => [0, 4]));
    });
  }
});
