// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { modelsOf } from '../../../catalog/suites';

const models = (await modelsOf('metascape-wolf-sheep')) as Model[];
const mscape = models.find((m) => m.name === 'Wolf Sheep Predation')!;

describe('Wolf Sheep Predation (mscape)', () => {
  it('is deterministic by seed', () => {
    const csv = (seed: number) => {
      const root = new RootScape(mscape as never, { seed });
      root.run(15);
      return root.data.toCSV();
    };
    expect(csv(2)).toBe(csv(2));
    expect(csv(2)).not.toBe(csv(3));
  });

  it('stops when no sheep and no wolves are left, and not before', () => {
    const none = new RootScape(mscape as never, {
      seed: 4,
      parameters: { initialSheep: 0, initialWolves: 0 } as never,
    });
    none.run(5);
    expect(none.period).toBeLessThan(5);
    // Only the wolves gone does not stop it.
    const sheepOnly = new RootScape(mscape as never, {
      seed: 4,
      parameters: { initialSheep: 20, initialWolves: 0 } as never,
    });
    sheepOnly.run(5);
    expect(sheepOnly.period).toBe(5);
  });
});
