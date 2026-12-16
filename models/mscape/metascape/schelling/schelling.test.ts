// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { modelsOf } from '../../../catalog/suites';

const models = (await modelsOf('metascape-schelling')) as Model[];
const mscape = models.find((m) => m.name === 'Schelling segregation')!;

const make = (seed: number, parameters: object = {}) =>
  new RootScape(mscape as never, { seed, parameters: parameters as never });

describe('Schelling segregation (mscape)', () => {
  it('is deterministic by seed', () => {
    const csv = (seed: number) => {
      const root = make(seed);
      root.run(10);
      return root.data.toCSV();
    };
    expect(csv(1)).toBe(csv(1));
    expect(csv(1)).not.toBe(csv(2));
  });

  it('puts the ratio of the residents in the first group, and one resident on a site', () => {
    const root = make(3, { ratio: 0.3, density: 0.5 });
    const residents = root.findScape('Residents') as unknown as {
      readonly members: readonly {
        readonly values: unknown[];
        readonly info: { readonly attributes: readonly { readonly id: string }[] };
      }[];
    };
    const group = residents.members[0]!.info.attributes.findIndex((a) => a.id === 'group');
    expect(residents.members).toHaveLength(800);
    expect(residents.members.filter((m) => m.values[group] === 'groupA')).toHaveLength(240);
  });

  it('stops once nobody is unhappy', () => {
    const root = make(5);
    root.run(100);
    expect(root.data.latest('resident.unhappy')).toBe(0);
    expect(root.period).toBeLessThan(100);
  });
});
