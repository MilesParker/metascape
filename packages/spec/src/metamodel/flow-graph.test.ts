// SPDX-License-Identifier: EPL-2.0
import { describe, expect, it } from 'vitest';
import { analyseFlows, termsOf } from './flow-graph';
import type { Act } from './types';

// Epidemic's Transmission rule (models/mscape/amp/epidemic), cut down.
const acts: Record<string, Act> = {
  transmission: { kind: 'rule', targets: ['potentialExposure'] },
  potentialExposure: {
    kind: 'select',
    selected: 'transmission',
    agent: 'individual',
    where: [
      { function: 'neighbor' },
      {
        function: 'identical',
        inputs: [{ attribute: 'individual.status' }, { option: 'individual.status.susceptible' }],
      },
    ],
    targets: ['transmissionDraw'],
    cardinality: 'one',
  },
  transmissionDraw: { kind: 'evaluate', selected: 'potentialExposure', function: 'randomUnit' },
  neighbours: {
    kind: 'select',
    selected: 'transmission',
    agent: 'individual',
    where: [{ function: 'neighbor' }],
    cardinality: 'all',
  },
  neighbourCount: { kind: 'evaluate', selected: 'neighbours', function: 'count' },
};

describe('the flow graph', () => {
  const graph = analyseFlows(acts, termsOf());

  it('orders acts upstream first, then as written', () => {
    expect(graph.ordered.map((node) => node.id)).toEqual(Object.keys(acts));
  });

  it('finds the set a select describes', () => {
    const selection = graph.nodes.get('potentialExposure')!.selection!;
    expect(selection.terms.map((term) => term.spatial)).toEqual(['neighbor', undefined]);
    expect([...selection.spatial.keys()]).toEqual(['neighbor']);
    expect(selection.cardinality).toBe('one');
    expect(selection.every).toBe(false);
    expect(selection.standing).toBe(false);
  });

  it('takes a select no flow reaches as standing on its own', () => {
    const selection = graph.nodes.get('neighbours')!.selection!;
    expect(selection.standing).toBe(true);
    expect(selection.every).toBe(true);
  });
});
