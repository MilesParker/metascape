// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { modelsOf } from '../../../catalog/suites';

const models = (await modelsOf('metascape-examples')) as Model[];
const mscape = models.find((m) => m.name === 'Boids')!;

interface Boid {
  x: number;
  y: number;
  values: unknown[];
  info: { attribute: Map<string, { index: number }> };
}
const flock = (root: RootScape): Boid[] =>
  [...root.scapes.find((s) => s.name === 'Boids')!.members] as unknown as Boid[];
const read = (b: Boid, id: string) => b.values[b.info.attribute.get(id)!.index] as number;

describe('Boids (mscape)', () => {
  it('has its charts and live parameters', () => {
    const live = (name: string) => (mscape.parameters[name] as { live?: boolean }).live;
    for (const name of ['minSeparation', 'separationWeight', 'maxSpeed', 'maxTurn']) {
      expect(live(name), name).toBe(true);
    }
    const root = new RootScape(mscape as never, { seed: 1 });
    expect(root.allViews.map((v) => v.title)).toEqual(
      expect.arrayContaining(['Flock', 'Polarization', 'Nearest-neighbor distance']),
    );
  });

  it('starts with 150 boids in the plane, at speeds from the starting speed to the maximum', () => {
    const root = new RootScape(mscape as never, { seed: 4 });
    const start = flock(root);
    expect(start).toHaveLength(150);
    for (const b of start) {
      expect(read(b, 'velocity')).toBeGreaterThanOrEqual(0.5);
      expect(read(b, 'velocity')).toBeLessThanOrEqual(1);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x).toBeLessThan(100);
    }
  });

  it('is deterministic by seed', () => {
    const csv = (seed: number) => {
      const root = new RootScape(mscape as never, { seed });
      root.run(10);
      return root.data.toCSV();
    };
    expect(csv(2)).toBe(csv(2));
    expect(csv(2)).not.toBe(csv(3));
  });

  it('turns each boid by at most the maximum turn, keeps its speed within limits and moves it along its heading', () => {
    const root = new RootScape(mscape as never, { seed: 6 });
    const apart = (a: number, from: number) => ((((a - from) % 100) + 150) % 100) - 50;
    const maxTurn = (20 * Math.PI) / 180;
    for (let period = 0; period < 12; period++) {
      const before = flock(root).map((b) => ({ at: [b.x, b.y], heading: read(b, 'heading') }));
      root.iterate();
      flock(root).forEach((b, i) => {
        const heading = read(b, 'heading');
        const velocity = read(b, 'velocity');
        const old = before[i]!;
        let turn = heading - old.heading;
        turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
        expect(Math.abs(turn)).toBeLessThanOrEqual(maxTurn + 1e-9);
        expect(velocity).toBeGreaterThanOrEqual(0.4 - 1e-9);
        expect(velocity).toBeLessThanOrEqual(1 + 1e-9);
        expect(apart(b.x, old.at[0]!)).toBeCloseTo(velocity * Math.cos(heading), 9);
        expect(apart(b.y, old.at[1]!)).toBeCloseTo(velocity * Math.sin(heading), 9);
      });
    }
  });

  it('flocks: the boids come to agree on a heading', () => {
    const root = new RootScape(mscape as never, { seed: 3 });
    const start = root.data.latest('formula.polarization.0')!;
    root.run(150);
    expect(root.data.latest('formula.polarization.0')!).toBeGreaterThan(Math.max(0.7, start));
  });
});
