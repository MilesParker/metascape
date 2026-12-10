// SPDX-License-Identifier: EPL-2.0
import { describe, expect, it } from 'vitest';
import { compileActs } from './compile';
import { analyseFlows, termsOf } from './flow-graph';
import type { Act, CompiledSelect } from './types';

// Epidemic's Transmission rule (models/mscape/amp/epidemic), cut down.
const acts: Record<string, Act> = {
  transmission: { kind: 'rule', targets: ['potentialExposure', 'neighbours'] },
  potentialExposure: {
    kind: 'select',
    selected: 'transmission',
    agent: 'individual',
    targets: ['potentialExposureNeighbor', 'susceptible'],
  },
  potentialExposureNeighbor: {
    kind: 'query',
    selected: 'potentialExposure',
    function: 'neighbor',
    targets: ['potentialExposureFound'],
  },
  susceptible: {
    kind: 'query',
    selected: 'potentialExposure',
    function: 'identical',
    inputs: [{ attribute: 'individual.status' }, { option: 'individual.status.susceptible' }],
    targets: ['potentialExposureFound'],
  },
  potentialExposureFound: {
    kind: 'and',
    selected: 'potentialExposure',
    targets: ['transmissionDraw'],
  },
  transmissionDraw: { kind: 'evaluate', selected: 'potentialExposure', function: 'randomUnit' },
  neighbours: {
    kind: 'select',
    selected: 'transmission',
    agent: 'individual',
    targets: ['neighboursNeighbor'],
  },
  neighboursNeighbor: {
    kind: 'query',
    selected: 'neighbours',
    function: 'neighbor',
    targets: ['neighboursAll'],
  },
  neighboursAll: {
    kind: 'query',
    selected: 'neighbours',
    function: 'all',
    targets: ['neighbourCount'],
  },
  neighbourCount: { kind: 'evaluate', selected: 'neighbours', function: 'count' },
};

describe('the flow graph', () => {
  const graph = analyseFlows(acts, termsOf());

  it('orders acts upstream first, then as written', () => {
    expect(graph.ordered.map((node) => node.id)).toEqual([
      'transmission',
      'potentialExposure',
      'potentialExposureNeighbor',
      'susceptible',
      'potentialExposureFound',
      'transmissionDraw',
      'neighbours',
      'neighboursNeighbor',
      'neighboursAll',
      'neighbourCount',
    ]);
  });

  it('finds the queries of a select, and where the flow leaves them', () => {
    const region = graph.nodes.get('potentialExposure')!.region!;
    expect([...region.members].map((node) => node.id).sort()).toEqual([
      'potentialExposureFound',
      'potentialExposureNeighbor',
      'susceptible',
    ]);
    expect(region.leaves.map((node) => node.id)).toEqual(['potentialExposureFound']);
    expect(region.next.map((node) => node.id)).toEqual(['transmissionDraw']);
    expect(region.takes.size).toBe(0);
    expect([...graph.nodes.get('neighbours')!.region!.takes.keys()]).toEqual(['all']);
  });

  it('compiles the queries into the set a select describes', () => {
    const compiled = compileActs(acts, termsOf());
    expect(compiled.problems).toEqual([]);
    const select = compiled.acts['potentialExposure'] as CompiledSelect;
    expect(select.where!.map((term) => term.function)).toEqual(['neighbor', 'identical']);
    expect(select.cardinality).toBe('one');
    expect(select.targets).toEqual(['transmissionDraw']);
    expect((compiled.acts['neighbours'] as CompiledSelect).cardinality).toBe('all');
    expect(compiled.origins.get('potentialExposure')!.where).toEqual([
      'potentialExposureNeighbor',
      'susceptible',
    ]);
  });
});
