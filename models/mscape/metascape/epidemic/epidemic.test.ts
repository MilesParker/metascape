// SPDX-License-Identifier: EPL-2.0
import { type Agent, Graph, type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { mean } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';

const models = (await modelsOf('metascape-epidemic')) as Model[];
const mscape = models.find((m) => m.name === 'Epidemic (SIR on a small-world network)')!;

describe('Epidemic (SIR on a small-world network), as an mscape model', () => {
  it('is deterministic by seed', () => {
    const csv = (seed: number) => {
      const root = new RootScape(mscape as never, { seed });
      root.run(15);
      return root.data.toCSV();
    };
    expect(csv(2)).toBe(csv(2));
    expect(csv(2)).not.toBe(csv(3));
  });

  it('links each person to k on each side, and rewires a share of the links', () => {
    for (const [rewire, degree] of [
      [0, 8],
      [0.2, 8],
    ] as const) {
      const root = new RootScape(mscape as never, { seed: 3, parameters: { rewire } as never });
      const people = root.scapes.find((scape) => scape.space instanceof Graph)!;
      const graph = people.space as Graph<Agent>;
      const degrees = [...people.members].map((person) => graph.neighbors(person).length);
      expect(mean(degrees)).toBeCloseTo(degree, 0);
      if (rewire === 0) expect(new Set(degrees)).toEqual(new Set([8]));
    }
  });

  it('stops when no one is infected', () => {
    const root = new RootScape(mscape as never, { seed: 5 });
    root.run(200);
    expect(root.period).toBeLessThan(200);
    expect(root.data.latest('person.health.infected')).toBe(0);
  });
});
