// SPDX-License-Identifier: EPL-2.0
import { RootScape, type Agent, type Scape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { checkModel } from './check';
import { compileModel, generationReport } from './interpreter';
import type { Holder, InterpAgent } from './runtime';
import type { Input, Model } from './types';

/*
 * `withinExtents`: what is at most one distance from the origin along X and another along Y,
 * the shorter way round where the space is periodic. Each cell of a 6 by 5 grid counts the other
 * cells within its extents. With extents that are plain values the cells are searched around the
 * cell; with an extent read from the candidate it is a test of every cell, which must find the
 * same. In a continuous space it is a test of each agent's position.
 */

function model(periodic: boolean, dx: Input, dy: Input): Model {
  return {
    schemaVersion: 2,
    id: 'test',
    language: 'typescript',
    acts: {
      build: { kind: 'build', targets: ['fill'] },
      fill: { kind: 'buildGrid', selected: 'build', agents: [], space: 'grid', fillAgent: 'cell' },
    },
    agents: {
      cell: {
        kind: 'agent',
        label: 'Cell',
        attributes: {
          found: { type: 'integer' },
          reach: { type: 'integer', default: 10 },
        },
        acts: {
          look: { kind: 'rule', space: 'grid', targets: ['around'] },
          around: {
            kind: 'select',
            selected: 'look',
            agent: 'cell',
            space: 'grid',
            targets: ['inside', 'every'],
          },
          inside: {
            kind: 'query',
            selected: 'around',
            function: 'withinExtents',
            inputs: [dx, dy],
            targets: ['both'],
          },
          every: { kind: 'query', selected: 'around', function: 'all', targets: ['both'] },
          both: { kind: 'all', selected: 'around', targets: ['oneMore'] },
          oneMore: {
            kind: 'evaluate',
            selected: 'look',
            function: 'increment',
            inputs: [{ attribute: 'cell.found' }],
            targets: ['count'],
          },
          count: {
            kind: 'set',
            selected: 'look',
            attribute: 'cell.found',
            parameter: { evaluate: 'oneMore' },
          },
        },
      },
    },
    spaces: {
      grid: {
        kind: 'grid',
        label: 'Grid',
        neighborhood: 'moore',
        borderRule: periodic ? 'periodic' : 'aperiodic',
        dimensions: ['width', 'height'],
        attributes: {
          width: { type: 'integer', default: 6 },
          height: { type: 'integer', default: 5 },
        },
      },
    },
  };
}

function found(m: Model, execution: 'interpreted' | 'generated'): number[] {
  const compiled = compileModel(m, { execution });
  if (execution === 'generated') expect(generationReport(compiled)!.interpreted).toEqual([]);
  const root = new RootScape(compiled, { seed: 1 });
  root.run(1);
  const cells = root.scapes.find((s) => s.name === 'Grid') as Scape<Agent>;
  return cells.members.map((member) => {
    const cell = member as unknown as InterpAgent & Holder;
    return cell.values[cell.info.attribute.get('found')!.index] as number;
  });
}

const every = (n: number) => Array.from({ length: 30 }, () => n);

function plane(periodic: boolean): Model {
  return {
    schemaVersion: 2,
    id: 'test',
    language: 'typescript',
    acts: {
      build: { kind: 'build', targets: ['bugs', 'place'] },
      bugs: { kind: 'create', selected: 'build', agent: 'bug', agentCount: { literal: 40 } },
      place: { kind: 'buildSpace', selected: 'build', agents: ['bug'], space: 'plane' },
    },
    agents: {
      bug: {
        kind: 'agent',
        label: 'Bug',
        pluralLabel: 'Bugs',
        attributes: { found: { type: 'integer' } },
        acts: {
          look: { kind: 'rule', space: 'plane', targets: ['around'] },
          around: {
            kind: 'select',
            selected: 'look',
            agent: 'bug',
            space: 'plane',
            targets: ['inside', 'every'],
          },
          inside: {
            kind: 'query',
            selected: 'around',
            function: 'withinExtents',
            inputs: [
              { literal: 1.5, type: 'real' },
              { literal: 4, type: 'real' },
            ],
            targets: ['both'],
          },
          every: { kind: 'query', selected: 'around', function: 'all', targets: ['both'] },
          both: { kind: 'all', selected: 'around', targets: ['oneMore'] },
          oneMore: {
            kind: 'evaluate',
            selected: 'look',
            function: 'increment',
            inputs: [{ attribute: 'bug.found' }],
            targets: ['count'],
          },
          count: {
            kind: 'set',
            selected: 'look',
            attribute: 'bug.found',
            parameter: { evaluate: 'oneMore' },
          },
        },
      },
    },
    spaces: {
      plane: {
        kind: 'continuous',
        label: 'Plane',
        borderRule: periodic ? 'periodic' : 'aperiodic',
        dimensions: ['width', 'height'],
        attributes: {
          width: { type: 'real', default: 10 },
          height: { type: 'real', default: 10 },
        },
      },
    },
  };
}

/** What each bug of the plane found, and what it should have, from the positions. */
function inPlane(periodic: boolean, execution: 'interpreted' | 'generated') {
  const compiled = compileModel(plane(periodic), { execution });
  if (execution === 'generated') expect(generationReport(compiled)!.interpreted).toEqual([]);
  const root = new RootScape(compiled, { seed: 3 });
  const bugs = root.scapes.find((s) => s.name === 'Bugs')!.members as unknown as (InterpAgent &
    Holder & { x: number; y: number })[];
  const apart = (p: number, q: number) => {
    const d = Math.abs(p - q);
    return periodic ? Math.min(d, 10 - d) : d;
  };
  const expected = bugs.map(
    (a) => bugs.filter((b) => b !== a && apart(a.x, b.x) <= 1.5 && apart(a.y, b.y) <= 4).length,
  );
  root.run(1);
  const got = bugs.map((bug) => bug.values[bug.info.attribute.get('found')!.index] as number);
  return { got, expected };
}

describe('withinExtents', () => {
  it('passes the checker', () => {
    expect(checkModel(model(true, { literal: 1 }, { literal: 1 }))).toEqual([]);
    expect(checkModel(plane(true))).toEqual([]);
  });

  for (const execution of ['interpreted', 'generated'] as const) {
    it(`on a periodic grid, counts each cell once, the shorter way round (${execution})`, () => {
      // Whole rows: a distance along X wider than the grid reaches each column once.
      expect(found(model(true, { literal: 10 }, { literal: 1 }), execution)).toEqual(every(17));
      // Read from the candidate, so tested on every cell rather than searched around the origin.
      expect(found(model(true, { attribute: 'cell.reach' }, { literal: 1 }), execution)).toEqual(
        every(17),
      );
      expect(found(model(true, { literal: 1 }, { literal: 0 }), execution)).toEqual(every(2));
      expect(found(model(true, { literal: 2 }, { literal: 2 }), execution)).toEqual(every(24));
    });

    it(`on an aperiodic grid, stops at the edges (${execution})`, () => {
      const counts = found(model(false, { literal: 1 }, { literal: 1 }), execution);
      // The corner (0, 0) has three cells around it; a cell inside has eight.
      expect(counts[0]).toBe(3);
      expect(counts[6 + 1]).toBe(8);
      expect(found(model(false, { attribute: 'cell.reach' }, { literal: 0 }), execution)).toEqual(
        every(5),
      );
    });

    it(`in a continuous space, tests each position along each dimension (${execution})`, () => {
      for (const periodic of [true, false]) {
        const { got, expected } = inPlane(periodic, execution);
        expect(got).toEqual(expected);
        expect(got.some((n) => n > 0)).toBe(true);
      }
    });
  }
});
