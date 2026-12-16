// SPDX-License-Identifier: EPL-2.0
import { RootScape, type Model } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { expectSameModels, seeds } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';

const mscape = ((await modelsOf('ascape-traffic')) as Model[])[0] as Model;
const coded = ((await modelsOf('ascape-traffic-coded')) as Model[])[0] as Model;

interface Car {
  hostCell: { x: number; y: number };
  values: unknown[];
  info: { attribute: Map<string, { index: number }> };
  context: { state: { read(holder: Car, attribute: unknown): unknown } };
}
const carsOf = (root: RootScape): Car[] =>
  [...root.scapes.find((s) => s.name === 'Cars')!.members] as unknown as Car[];
/** An attribute of a car, derived ones worked out as the model works them out. */
const read = (car: Car, id: string): number | string | boolean =>
  car.context.state.read(car, car.info.attribute.get(id)) as never;

const LENGTH = 80;
const LANES = 6;

/**
 * The legacy tests, worked out by hand from where the cars are: `carAhead` and `carBehind`
 * keep the last occupied tile of their loop and test the gap with the loop's counter less one,
 * and `isOpen` asks for a free tile beside with neither test passing from it.
 */
function legacyTests(cars: readonly Car[]) {
  const at = new Map(cars.map((car) => [`${car.hostCell.x},${car.hostCell.y}`, car]));
  const on = (x: number, y: number) => at.get(`${(x + LENGTH) % LENGTH},${y}`);
  const found = (me: Car, x: number, y: number, distance: number, way: 1 | -1) => {
    let farthest: Car | undefined;
    let cells: number;
    for (cells = 1; cells <= distance; cells++) farthest = on(x + way * cells, y) ?? farthest;
    return (
      farthest !== undefined &&
      (read(me, 'location') as number) - (read(farthest, 'location') as number) + cells - 1 <=
        distance
    );
  };
  return (car: Car) => {
    const { x, y } = car.hostCell;
    const safe = read(car, 'safeDistance') as number;
    const open = (lane: number) =>
      lane >= 0 &&
      lane < LANES &&
      !on(x, lane) &&
      !found(car, x, lane, safe, -1) &&
      !found(car, x, lane, safe, 1);
    return {
      carAhead: found(car, x, y, safe, 1),
      carBehind: found(car, x, y, safe * 2, -1),
      leftOpen: open(y - 1),
      rightOpen: open(y + 1),
    };
  };
}

describe('Traffic (Ascape) as an mscape model', () => {
  it('is named as the coded one is, with " (coded)" on that one', () => {
    expect(mscape.name).toBe('Traffic Model (Ascape)');
    expect(coded.name).toBe('Traffic Model (Ascape) (coded)');
  });

  it('starts with 216 cars (45% of the tiles) on distinct tiles, all defectors, at the back of their tiles', () => {
    const root = new RootScape(mscape as never, { seed: 1 });
    const cars = carsOf(root);
    expect(cars).toHaveLength(216);
    expect(new Set(cars.map((c) => `${c.hostCell.x},${c.hostCell.y}`)).size).toBe(216);
    for (const car of cars) {
      expect(read(car, 'behavior')).toBe('defector');
      expect(read(car, 'location')).toBe(0);
      expect(read(car, 'actualSpeed')).toBe(read(car, 'desiredSpeed'));
      expect(read(car, 'desiredSpeed')).toBeGreaterThanOrEqual(60);
      expect(read(car, 'desiredSpeed')).toBeLessThan(90);
      expect(read(car, 'safeDistance')).toBeGreaterThanOrEqual(1);
      expect(read(car, 'safeDistance')).toBeLessThan(3);
    }
    const all = new RootScape(mscape as never, {
      seed: 1,
      parameters: { portionCooperator: 1, trafficDensity: 0.25 } as never,
    });
    expect(carsOf(all)).toHaveLength(120);
    expect(carsOf(all).every((car) => read(car, 'behavior') === 'cooperator')).toBe(true);
  });

  it('works out the car ahead, the car behind and the open lanes as the legacy tests do', () => {
    for (const portionCooperator of [0, 1]) {
      for (const seed of [1, 2, 3]) {
        const root = new RootScape(mscape as never, {
          seed,
          parameters: { portionCooperator } as never,
        });
        for (const period of [1, 10, 40]) {
          root.run(period - root.period);
          const cars = carsOf(root);
          const legacy = legacyTests(cars);
          for (const car of cars) {
            const want = legacy(car);
            for (const [id, value] of Object.entries(want)) expect(read(car, id), id).toBe(value);
          }
        }
      }
    }
  });

  it('keeps one car to a tile, speeds at or above 0 and locations within the tile', () => {
    const root = new RootScape(mscape as never, {
      seed: 7,
      parameters: { portionCooperator: 0.5 } as never,
    });
    for (let t = 0; t < 100; t++) {
      root.iterate();
      const cars = carsOf(root);
      expect(new Set(cars.map((c) => `${c.hostCell.x},${c.hostCell.y}`)).size).toBe(216);
      for (const car of cars) {
        expect(read(car, 'actualSpeed')).toBeGreaterThanOrEqual(0);
        expect(read(car, 'location')).toBeGreaterThanOrEqual(0);
        expect(read(car, 'location')).toBeLessThanOrEqual(160);
      }
    }
  });

  it('is the same run for a seed, another for another seed', () => {
    const where = (seed: number) => {
      const root = new RootScape(mscape as never, { seed });
      root.run(20);
      return JSON.stringify(carsOf(root).map((c) => [c.hostCell.x, c.hostCell.y]));
    };
    expect(where(3)).toBe(where(3));
    expect(where(3)).not.toBe(where(4));
  });

  for (const portionCooperator of [0, 0.5, 1]) {
    it(`agrees with the coded model over 40 seeds at the legacy density, with a portion cooperating of ${portionCooperator}`, () => {
      expectSameModels({
        coded,
        mscape,
        seeds: seeds(40),
        periods: [5, 20, 100],
        measures: {
          speed: { coded: 'speed.mean', mscape: 'car.actualSpeed.mean', floor: 0.3 },
          frustration: { coded: 'frustration.mean', mscape: 'car.frustration.mean', floor: 0.3 },
        },
        codedParameters: { portionCooperator, trafficDensity: 0.5 },
        mscapeParameters: { portionCooperator, trafficDensity: 0.5 },
      });
    }, 120_000);
  }

  it('agrees with the coded model in heavy traffic', () => {
    expectSameModels({
      coded,
      mscape,
      seeds: seeds(40),
      periods: [20, 100],
      measures: {
        speed: { coded: 'speed.mean', mscape: 'car.actualSpeed.mean', floor: 0.3 },
        frustration: { coded: 'frustration.mean', mscape: 'car.frustration.mean', floor: 0.3 },
      },
      codedParameters: { trafficDensity: 0.8 },
      mscapeParameters: { trafficDensity: 0.8 },
    });
  }, 120_000);
});
