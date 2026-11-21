// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { prisonersDilemma } from '../../../coded/metascape/prisoners-dilemma/prisoners-dilemma';
import { expectSameModels, seeds, type Params } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';

const models = (await modelsOf('metascape-examples')) as Model[];
const mscape = models.find((m) => m.name === "Demographic Prisoner's Dilemma")!;

const measures = {
  cooperators: { coded: 'cooperators', mscape: 'player.strategy.cooperate', floor: 3 },
  defectors: { coded: 'defectors', mscape: 'player.strategy.defect', floor: 3 },
  wealth: { coded: 'wealth.mean', mscape: 'player.wealth.mean', floor: 1 },
};

describe("Demographic Prisoner's Dilemma (mscape)", () => {
  it('has the coded model s parameters (the grid size is the torus s width and height) and summary', () => {
    for (const name of Object.keys(prisonersDilemma.parameters)) {
      if (name === 'size') continue;
      expect(mscape.parameters, name).toHaveProperty(name);
      expect(mscape.parameters[name]!.default, name).toBe(
        (prisonersDilemma.parameters as Params)[name]!.default,
      );
    }
    expect(mscape.parameters['torus.width']!.default).toBe(
      (prisonersDilemma.parameters as Params)['size']!.default,
    );
    expect(mscape.parameters['torus.height']!.default).toBe(
      (prisonersDilemma.parameters as Params)['size']!.default,
    );
    expect(mscape.summary).toBe(prisonersDilemma.summary);
    const root = new RootScape(mscape as never, { seed: 1 });
    expect(root.allViews.map((v) => v.title)).toEqual(
      expect.arrayContaining(['Torus', 'Population by strategy', 'Cooperators and defectors']),
    );
  });

  it('is deterministic by seed, and caps the players at the sites', () => {
    const csv = (seed: number) => {
      const root = new RootScape(mscape as never, { seed });
      root.run(10);
      return root.data.toCSV();
    };
    expect(csv(2)).toBe(csv(2));
    expect(csv(2)).not.toBe(csv(3));
    const crowded = new RootScape(mscape as never, {
      seed: 1,
      parameters: { initialAgents: 2000, 'torus.width': 5, 'torus.height': 5 } as never,
    });
    expect(crowded.data.latest('player.count')).toBeLessThanOrEqual(25);
  });

  it('stops when the players are extinct', () => {
    const root = new RootScape(mscape as never, {
      seed: 3,
      parameters: { maxAge: 3, birthThreshold: 1000 } as never,
    });
    root.run(50);
    expect(root.data.latest('player.count')).toBe(0);
    expect(root.period).toBeLessThan(50);
  });

  it('matches the coded model over many seeds', { timeout: 240_000 }, () => {
    expectSameModels({
      coded: prisonersDilemma,
      mscape,
      seeds: seeds(20),
      periods: [3, 10, 20, 50, 100],
      measures,
    });
  });

  it('matches it without movement', { timeout: 240_000 }, () => {
    expectSameModels({
      coded: prisonersDilemma,
      mscape,
      seeds: seeds(16),
      periods: [20, 60],
      measures,
      codedParameters: { moves: false },
      mscapeParameters: { moves: false },
    });
  });
});
