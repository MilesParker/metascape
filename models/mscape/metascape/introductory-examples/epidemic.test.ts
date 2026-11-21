// SPDX-License-Identifier: EPL-2.0
import { type Agent, Graph, type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { epidemic } from '../../../coded/metascape/epidemic/epidemic';
import { expectSameModels, mean, seeds, type Params } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';

const models = (await modelsOf('metascape-examples')) as Model[];
const mscape = models.find((m) => m.name === 'Epidemic (SIR on a small-world network)')!;

const measures = {
  infected: { coded: 'infected', mscape: 'person.health.infected', floor: 2 },
  recovered: { coded: 'recovered', mscape: 'person.health.recovered', floor: 2 },
  everInfected: { coded: 'everInfected', mscape: 'person.everInfected', floor: 2 },
};

describe('Epidemic (SIR on a small-world network), as an mscape model', () => {
  it('has the coded model s parameters, live parameters, explorations and summary', () => {
    for (const name of Object.keys(epidemic.parameters)) {
      // the population is the length of the ring
      const own = name === 'population' ? 'ring.population' : name;
      expect(mscape.parameters, name).toHaveProperty(own);
      expect(mscape.parameters[own]!.default, name).toBe(
        (epidemic.parameters as Params)[name]!.default,
      );
      expect(mscape.parameters[own]!.live, name).toBe((epidemic.parameters as Params)[name]!.live);
    }
    expect(mscape.explorations?.map((e) => e.title)).toEqual(
      epidemic.explorations?.map((e) => e.title),
    );
    expect(mscape.summary).toBe(epidemic.summary);
  });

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

  it('infects everyone in reach at once when transmission is certain, as the coded model does', () => {
    const parameters = { rewire: 0, transmission: 1, initialInfected: 1 };
    for (const model of [epidemic, mscape]) {
      const root = new RootScape(model as never, { seed: 1, parameters: parameters as never });
      root.run(4);
      expect(root.data.latest(model === mscape ? 'person.health.infected' : 'infected')).toBe(33);
    }
  });

  it('stops when no one is infected', () => {
    const root = new RootScape(mscape as never, { seed: 5 });
    root.run(200);
    expect(root.period).toBeLessThan(200);
    expect(root.data.latest('person.health.infected')).toBe(0);
  });

  it('matches the coded model over many seeds', { timeout: 240_000 }, () => {
    expectSameModels({
      coded: epidemic,
      mscape,
      seeds: seeds(60),
      periods: [6, 12, 20, 30, 60],
      measures,
    });
  });

  it(
    'matches it with shortcuts, with a fast disease, and with immunity that wears off',
    {
      timeout: 240_000,
    },
    () => {
      for (const parameters of [
        { rewire: 0.2 },
        { rewire: 0.01, transmission: 0.2 },
        { immunityPeriod: 20 },
      ]) {
        expectSameModels({
          coded: epidemic,
          mscape,
          seeds: seeds(24),
          periods: [8, 16, 30, 80],
          measures,
          codedParameters: parameters,
          mscapeParameters: parameters,
        });
      }
    },
  );
});
