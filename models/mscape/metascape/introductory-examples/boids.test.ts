// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { boids } from '../../../coded/metascape/boids/boids';
import { expectSameModels, seeds, type Params } from '../../../catalog/compare';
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
const velocity = (b: Boid): [number, number] => [
  b.values[b.info.attribute.get('vx')!.index] as number,
  b.values[b.info.attribute.get('vy')!.index] as number,
];

describe('Boids (mscape)', () => {
  it('has the coded model s parameters, summary, explorations and charts', () => {
    for (const name of Object.keys(boids.parameters)) {
      const own = name === 'size' ? 'world.size' : name;
      expect(mscape.parameters, name).toHaveProperty(own);
      expect(mscape.parameters[own]!.default, name).toBe(
        (boids.parameters as Params)[name]!.default,
      );
    }
    expect(mscape.summary).toBe(boids.summary);
    expect(mscape.explorations?.map((e) => [e.title, e.parameters])).toEqual(
      boids.explorations?.map((e) => [e.title, e.parameters]),
    );
    const live = (model: Model, name: string) => (model.parameters[name] as Params[string]).live;
    for (const name of ['minSeparation', 'separationWeight', 'maxSpeed', 'maxTurn']) {
      expect(live(mscape, name), name).toBe(true);
    }
    const root = new RootScape(mscape as never, { seed: 1 });
    expect(root.allViews.map((v) => v.title)).toEqual(
      expect.arrayContaining(['Flock', 'Polarization', 'Nearest-neighbor distance']),
    );
  });

  it('starts with 150 boids in the plane, at speeds from half the maximum to the maximum', () => {
    const root = new RootScape(mscape as never, { seed: 4 });
    const start = flock(root);
    expect(start).toHaveLength(150);
    for (const b of start) {
      const [vx, vy] = velocity(b);
      const speed = Math.hypot(vx, vy);
      expect(speed).toBeGreaterThanOrEqual(0.5 - 1e-9);
      expect(speed).toBeLessThanOrEqual(1 + 1e-9);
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

  it('turns each boid by at most the maximum turn, keeps its speed within limits and moves it by its velocity', () => {
    const root = new RootScape(mscape as never, { seed: 6 });
    const apart = (a: number, from: number) => ((((a - from) % 100) + 150) % 100) - 50;
    for (let period = 0; period < 12; period++) {
      const before = flock(root).map((b) => ({ at: [b.x, b.y], v: velocity(b) }));
      root.iterate();
      flock(root).forEach((b, i) => {
        const [vx, vy] = velocity(b);
        const old = before[i]!;
        let turn = Math.atan2(vy, vx) - Math.atan2(old.v[1], old.v[0]);
        turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
        expect(Math.abs(turn)).toBeLessThanOrEqual(0.35 + 1e-9);
        const speed = Math.hypot(vx, vy);
        expect(speed).toBeGreaterThanOrEqual(0.4 - 1e-9);
        expect(speed).toBeLessThanOrEqual(1 + 1e-9);
        expect(apart(b.x, old.at[0]!)).toBeCloseTo(vx, 9);
        expect(apart(b.y, old.at[1]!)).toBeCloseTo(vy, 9);
      });
    }
  });

  it('flocks: the boids come to agree on a heading', () => {
    const root = new RootScape(mscape as never, { seed: 3 });
    const start = root.data.latest('formula.polarization.0')!;
    root.run(150);
    expect(root.data.latest('formula.polarization.0')!).toBeGreaterThan(Math.max(0.7, start));
  });

  it(
    'matches the coded model over many seeds, and in its explorations',
    { timeout: 600_000 },
    () => {
      const measures = {
        polarization: { coded: 'polarization', mscape: 'formula.polarization.0', floor: 0.05 },
        'nearest-neighbor distance': {
          coded: 'nearestDistance',
          mscape: 'boid.nearestDistance.mean',
          floor: 0.1,
        },
      };
      const same = (parameters: object, many: number, periods: number[]) =>
        expectSameModels({
          coded: boids,
          mscape,
          seeds: seeds(many),
          periods,
          measures,
          codedParameters: parameters,
          mscapeParameters: parameters,
        });
      same({}, 24, [5, 20, 60, 120]);
      for (const e of boids.explorations ?? []) same(e.parameters ?? {}, 12, [20, 100]);
    },
  );
});
