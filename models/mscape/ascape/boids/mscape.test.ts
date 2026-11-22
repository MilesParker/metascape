// SPDX-License-Identifier: EPL-2.0
import { Random, RootScape, type Model } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { placeObstacle } from '../../../coded/ascape/boids/boids';
import { expectSameModels, expectSameStatistics, observe, seeds } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';

const mscape = ((await modelsOf('ascape-boids')) as Model[])[0] as Model;
const coded = ((await modelsOf('ascape-boids-coded')) as Model[])[0] as Model;

interface Boid {
  x: number;
  y: number;
  moveTo(x: number, y: number): void;
  values: unknown[];
  info: { attribute: Map<string, { index: number }> };
}
const boidsOf = (root: RootScape): Boid[] =>
  [...root.scapes.find((s) => s.name === 'Boids')!.members] as unknown as Boid[];
const read = (boid: Boid, id: string): number | string | boolean =>
  boid.values[boid.info.attribute.get(id)!.index] as never;

const MEASURES = {
  'red heading agreement': {
    coded: 'redPolarization',
    mscape: 'formula.agreement.0',
    floor: 0.03,
  },
  'blue heading agreement': {
    coded: 'bluePolarization',
    mscape: 'formula.agreement.1',
    floor: 0.05,
  },
  'red distance to nearest mate': {
    coded: 'redNearestMate',
    mscape: 'boid.mateDistance@team=red.mean',
    floor: 0.3,
  },
  'blue distance to nearest mate': {
    coded: 'blueNearestMate',
    mscape: 'boid.mateDistance@team=blue.mean',
    floor: 0.3,
  },
} as const;

describe('Boids (Ascape) as an mscape model', () => {
  it('is named as the coded one is, with " (coded)" on that one', () => {
    expect(mscape.name).toBe('Boids (Ascape)');
    expect(coded.name).toBe('Boids (Ascape) (coded)');
  });

  it('starts with 25 red and 25 blue boids and no obstacles, as the coded one does', () => {
    const root = new RootScape(mscape as never, { seed: 1 });
    const boids = boidsOf(root);
    expect(boids.filter((b) => read(b, 'team') === 'red')).toHaveLength(25);
    expect(boids.filter((b) => read(b, 'team') === 'blue')).toHaveLength(25);
    expect(root.scapes.find((s) => s.name === 'Obstacles')!.size).toBe(0);
    for (const b of boids) {
      expect(read(b, 'velocity')).toBe(1);
      expect(read(b, 'heading')).toBeGreaterThanOrEqual(0);
      expect(read(b, 'heading')).toBeLessThan(2 * Math.PI);
    }
    const more = new RootScape(mscape as never, {
      seed: 1,
      parameters: { numObstacles: 7, numRedBoids: 3, numBlueBoids: 0 } as never,
    });
    expect(more.scapes.find((s) => s.name === 'Obstacles')!.size).toBe(7);
    expect(boidsOf(more)).toHaveLength(3);
  });

  it('is the same run for a seed, another for another seed', () => {
    const where = (seed: number) => {
      const root = new RootScape(mscape as never, { seed });
      root.run(8);
      return JSON.stringify(boidsOf(root).map((b) => [b.x, b.y]));
    };
    expect(where(3)).toBe(where(3));
    expect(where(3)).not.toBe(where(4));
  });

  it('moves every boid its velocity along its heading each period, round the edge of the plane', () => {
    const root = new RootScape(mscape as never, { seed: 2 });
    root.run(5);
    for (let period = 0; period < 5; period++) {
      const before = boidsOf(root).map((b) => [b.x, b.y] as const);
      root.iterate();
      boidsOf(root).forEach((b, i) => {
        const along = (a: number, from: number) => ((((a - from) % 50) + 75) % 50) - 25;
        const dx = along(b.x, before[i]![0]);
        const dy = along(b.y, before[i]![1]);
        expect(Math.hypot(dx, dy)).toBeCloseTo(1, 6);
        expect(Math.atan2(dy, dx)).toBeCloseTo(
          Math.atan2(
            Math.sin(read(b, 'heading') as number),
            Math.cos(read(b, 'heading') as number),
          ),
          6,
        );
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x).toBeLessThan(50);
      });
    }
  });

  it('leaves red boids on a straight line while there are no obstacles, as the original does', () => {
    const root = new RootScape(mscape as never, { seed: 5 });
    const red = boidsOf(root).filter((b) => read(b, 'team') === 'red');
    const headings = red.map((b) => read(b, 'heading'));
    root.run(60);
    expect(red.map((b) => read(b, 'heading'))).toEqual(headings);
  });

  it('turns a boid away from an obstacle that is in range', () => {
    const root = new RootScape(mscape as never, {
      seed: 1,
      parameters: { numObstacles: 1, numRedBoids: 1, numBlueBoids: 0 } as never,
    });
    const [boid] = boidsOf(root) as [Boid];
    const [obstacle] = [...root.scapes.find((s) => s.name === 'Obstacles')!.members] as unknown as [
      Boid,
    ];
    obstacle.moveTo(25, 25);
    boid.moveTo(24, 25.5);
    root.iterate();
    // Straight away from the obstacle: (-1, 0.5) is half a turn on from the direction to it.
    const away = Math.PI + Math.atan2(25 - 25.5, 25 - 24);
    expect(read(boid, 'heading')).toBeCloseTo(away, 9);
  });

  it('agrees with the coded port over many seeds, without obstacles', { timeout: 600_000 }, () => {
    expectSameModels({
      coded,
      mscape,
      seeds: seeds(40),
      periods: [20, 50, 150],
      measures: MEASURES,
    });
  });

  it('agrees with the coded port over many seeds, with obstacles', { timeout: 600_000 }, () => {
    const list = seeds(40);
    const periods = [20, 50, 150];
    const SERIES = Object.entries(MEASURES);
    const fromCoded: Record<number, Record<string, number[]>> = {};
    for (const seed of list) {
      const root = new RootScape(coded as never, { seed });
      // Obstacles at random places, as the mscape model puts them.
      const random = new Random(seed + 1000);
      for (let i = 0; i < 10; i++) placeObstacle(root, random.float() * 50, random.float() * 50);
      let at = 0;
      for (const period of periods) {
        root.run(period - at);
        at = period;
        for (const [name, measure] of SERIES) {
          ((fromCoded[period] ??= {})[name] ??= []).push(root.data.latest(measure.coded)!);
        }
      }
    }
    const fromMscape = observe(
      mscape,
      Object.fromEntries(SERIES.map(([name, m]) => [name, m.mscape])),
      list,
      periods,
      { numObstacles: 10 },
    );
    for (const period of periods) {
      for (const [name, measure] of SERIES) {
        expectSameStatistics(
          fromCoded[period]![name]!,
          fromMscape[period]![name]!,
          `${name} at period ${period}, with obstacles`,
          measure.floor,
        );
      }
    }
  });
});
