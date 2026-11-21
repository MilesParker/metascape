// SPDX-License-Identifier: EPL-2.0
import { describe, expect, it } from 'vitest';
import { analyseFlows, termsOf } from './flow-graph';
import type { Act } from './types';

// Epidemic's Transmission rule (models/mscape/amp/epidemic), cut down.
const acts: Record<string, Act> = {
  transmission: { kind: 'rule', targets: ['infectious'] },
  infectious: { kind: 'any', selected: 'transmission', targets: ['potentialExposure'] },
  potentialExposure: {
    kind: 'select',
    selected: 'transmission',
    agent: 'individual',
    targets: ['vulnerableNeighbor'],
  },
  vulnerableNeighbor: {
    kind: 'query',
    selected: 'potentialExposure',
    function: 'neighbor',
    targets: ['susceptible'],
  },
  susceptible: {
    kind: 'query',
    selected: 'potentialExposure',
    function: 'identical',
    inputs: [{ attribute: 'individual.status' }, { option: 'individual.status.susceptible' }],
    targets: ['transmissionDraw'],
  },
  transmissionDraw: { kind: 'evaluate', selected: 'potentialExposure', function: 'randomUnit' },
};

describe('the flow graph', () => {
  const graph = analyseFlows(acts, termsOf());

  it('orders acts upstream first', () => {
    expect(graph.ordered.map((node) => node.id)).toEqual(Object.keys(acts));
  });

  it('finds a select’s region and where the flow leaves it', () => {
    const select = graph.nodes.get('potentialExposure')!;
    const region = select.region!;
    // A query that is not spatial and follows another query filters what was chosen.
    expect([...region.members].map((node) => node.id)).toEqual([
      'potentialExposure',
      'vulnerableNeighbor',
    ]);
    expect(region.exits.map((exit) => [exit.node.id, exit.cardinality])).toEqual([
      ['vulnerableNeighbor', 'one'],
    ]);
    expect(graph.nodes.get('susceptible')!.region).toBeUndefined();
  });
});
