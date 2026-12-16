// SPDX-License-Identifier: EPL-2.0
import { type HostCell, type ModelCode, Random, RootScape, runExperiment } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { Chromosome } from './chromosome';
import {
  pd2dga,
  pd2dgaClosest,
  pd2dgaFurthest,
  pd2dgaMulti,
  pd2dgaMultiple,
  pd2dgaMultipleTo,
  pd2dgaPreference,
} from './models';
import { pd2dgaMultiDesign, pd2dgaMultipleDesign, pd2dgaMultipleToDesign } from './experiments';
import { suiteLoaders } from '../../../catalog/suites';
import { genomeColor, type GaPlayer } from './spatial-ipd';

const suite = await suiteLoaders['brookings-spatial-ipd-coded']!();

const make = (model: ModelCode, seed: number, parameters: Record<string, number> = {}) =>
  new RootScape(model as never, { seed, parameters: parameters as never });
const csv = (model: ModelCode, seed: number, periods: number): string => {
  const root = make(model, seed);
  root.run(periods);
  return root.data.toCSV();
};
const playersOf = (root: RootScape) => [
  ...(root.findScape('Players') as unknown as Iterable<GaPlayer>),
];

describe('Chromosome', () => {
  it('crosses over a prefix, keeping the genes between the two', () => {
    const a = new Chromosome(5);
    const b = new Chromosome(5);
    b.encoding.fill(1);
    a.crossover(b, 2);
    expect(a.toString()).toBe('DDCCC');
    expect(b.toString()).toBe('CCDDD');
    a.crossover(b, 0);
    expect(a.toString()).toBe('DDCCC');
  });

  it('measures Hamming distance as a share and mutates by probability', () => {
    const a = new Chromosome(4);
    const b = new Chromosome(4);
    b.encoding.set([1, 1, 0, 0]);
    expect(a.hammingDistance(b)).toBe(0.5);
    const random = new Random(1);
    a.mutate(random, 0);
    expect(a.toString()).toBe('CCCC');
    a.mutate(random, 1);
    expect(a.toString()).toBe('DDDD');
  });
});

describe('Spatial IPD (GA) suite', () => {
  it('lists the legacy classes with unique names and provenance', () => {
    expect(suite.models).toHaveLength(8);
    expect(new Set(suite.models.map((m) => m.name)).size).toBe(8);
    for (const model of suite.models) {
      expect(model.provenance?.authors).toBe('Miles T. Parker');
      expect(model.provenance?.references?.[0]?.citation).toBeUndefined();
      expect(model.provenance?.lineage?.at(-1)?.copyright).toBe('Copyright 2000 Miles T. Parker.');
    }
  });

  for (const model of suite.models) {
    describe(model.name, () => {
      it('builds with views and runs 30 periods', () => {
        const root = make(model, 1);
        expect(root.allViews.some((v) => v.type === 'grid')).toBe(true);
        expect(root.allViews.some((v) => v.type === 'timeSeries')).toBe(true);
        root.run(30);
        expect(root.iteration).toBeGreaterThan(0);
      });

      it('is deterministic by seed', () => {
        expect(csv(model, 1, 30)).toBe(csv(model, 1, 30));
        expect(csv(model, 1, 30)).not.toBe(csv(model, 2, 30));
      });
    });
  }

  it('starts with the legacy initial conditions', () => {
    const root = make(pd2dga, 1);
    const players = playersOf(root);
    expect(players).toHaveLength(100);
    expect(root.findScape<HostCell>('Environment').size).toBe(400);
    for (const p of players) {
      expect(p.strategies.encoding).toHaveLength(7);
      expect(p.wealth).toBe(6);
    }
    expect(root.parameters).toMatchObject({
      payoffCC: 3,
      payoffCD: -5,
      payoffDC: 6,
      payoffDD: -2,
      fissionWealth: 20,
      mutationRate: 0,
      mutationProbability: 0.01,
      crossoverProbability: 0.01,
      memorySize: 1,
      trackAll: 0,
    });
  });

  it('keeps genes binary, histories in range and cells single-occupied', () => {
    for (const memorySize of [1, 2]) {
      const root = make(pd2dga, 4, { memorySize });
      const length = 4 ** memorySize + 2 * memorySize + 1;
      for (let t = 0; t < 40; t++) {
        root.iterate();
        for (const p of playersOf(root)) {
          expect(p.strategies.encoding).toHaveLength(length);
          expect(p.strategies.encoding.every((g) => g === 0 || g === 1)).toBe(true);
          expect(p.hostCell?.occupants).toEqual([p]);
          if (p.playRecord) expect(p.playRecord.played).toBeLessThan(4 ** memorySize);
        }
      }
    }
  });

  it('shares play records with the parent after fission (legacy clone quirk)', () => {
    const root = make(pd2dga, 1, { initialWealth: 30, numberOfAgents: 30 });
    root.run(3);
    const players = playersOf(root);
    const parentsRecords = new Set(players.map((p) => p.playRecord).filter(Boolean));
    expect(parentsRecords.size).toBeLessThan(players.filter((p) => p.playRecord).length);
  });

  it('runs with all partners tracked in one shared table', () => {
    const root = make(pd2dga, 3, { trackAll: 1 });
    root.run(30);
    expect(playersOf(root).length).toBeGreaterThan(0);
  });

  it('selects the play rules of each variant, in the legacy rule order', () => {
    const enabled = (model: ModelCode) =>
      (make(model, 1).findScape('Players').rules as { rule: { name: string }; enabled: boolean }[])
        .filter((r) => r.enabled)
        .map((r) => r.rule.name);
    expect(enabled(pd2dga)).toEqual([
      'Random Walk',
      'Play Random Neighbor',
      'Fissioning',
      'Update',
      'Death',
      'Crossover',
      'Mutation',
    ]);
    expect(enabled(pd2dgaClosest)).toContain('Play Closest');
    expect(enabled(pd2dgaClosest)).not.toContain('Play Random Neighbor');
    expect(enabled(pd2dgaFurthest)).toContain('Play Furthest');
    expect(enabled(pd2dgaPreference)).toContain('Play Preference');
    expect(enabled(pd2dgaMultiple)).toEqual(
      expect.arrayContaining(['Play Random Neighbor', 'Play Preference']),
    );
    expect(enabled(pd2dgaMultipleTo)).toEqual(
      expect.arrayContaining(['Play Random Neighbor', 'Play Closest']),
    );
    expect(enabled(pd2dgaMulti)).toEqual(enabled(pd2dga));
    expect(make(pd2dgaPreference, 1).views.length).toBe(make(pd2dga, 1).views.length + 1);
  });

  it('plays the most similar neighbor when closest, the least similar when furthest', () => {
    const root = make(pd2dgaClosest, 2, { numberOfAgents: 200 });
    const centre = playersOf(root).find((p) => p.neighboringOccupants().length >= 2)!;
    const [near, far] = centre.neighboringOccupants() as GaPlayer[];
    centre.strategies.encoding.fill(0);
    near!.strategies.encoding.fill(0);
    far!.strategies.encoding.fill(1);
    for (const n of centre.neighboringOccupants() as GaPlayer[]) {
      if (n !== near && n !== far) n.strategies.encoding.fill(1);
    }
    const chosen: unknown[] = [];
    centre.play = (partner) => chosen.push(partner);
    centre.playClosest();
    expect(chosen).toEqual([near]);
    chosen.length = 0;
    far!.strategies.encoding.fill(1);
    centre.playFurthest();
    expect(chosen[0]).not.toBe(near);
    expect((chosen[0] as GaPlayer).strategies.encoding.every((g) => g === 1)).toBe(true);
  });

  it('closest play sustains a population that furthest play loses', () => {
    const total = (model: ModelCode) =>
      [1, 2, 3].reduce((sum, seed) => {
        const root = make(model, seed);
        root.run(300);
        return sum + root.findScape('Players').size;
      }, 0);
    expect(total(pd2dgaClosest)).toBeGreaterThan(total(pd2dgaFurthest));
  });

  it('gives genomes deterministic colours', () => {
    expect(genomeColor('CDCD')).toBe(genomeColor('CDCD'));
    expect(genomeColor('CDCD')).not.toBe(genomeColor('DDDD'));
  });
});

describe('batch harnesses as experiments', () => {
  it('runs the PD2DGAMultiple sweep (reduced)', () => {
    const rows = runExperiment(
      pd2dgaMultiple as never,
      pd2dgaMultipleDesign({ replicates: 2, maxIterations: 40 }) as never,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ memorySize: 1, iterations: 40 });
    expect(rows[0]).toHaveProperty('cooperateRatio');
    expect(pd2dgaMultipleDesign().replicates).toBe(35);
    expect(pd2dgaMultipleDesign().maxIterations).toBe(1000);
  });

  it('stops PD2DGAMultipleTo runs at extinction', () => {
    const rows = runExperiment(
      pd2dgaMultipleTo as never,
      pd2dgaMultipleToDesign({ replicates: 2, maxIterations: 500 }) as never,
    );
    expect(rows.length).toBe(2);
    const root = make(pd2dgaMultipleTo, 1, { deathAge: 2 });
    root.run(500);
    expect(root.stopReason).toBe('extinct');
    expect(root.findScape('Players').size).toBe(0);
    expect(root.iteration).toBeLessThan(500);
  });

  it('ranks the commonest genomes for PD2DGAMulti', () => {
    const rows = runExperiment(
      pd2dgaMulti as never,
      pd2dgaMultiDesign({ replicates: 1, maxIterations: 20 }, 3) as never,
    );
    const row = rows[0] as Record<string, unknown>;
    expect(typeof row.genome0).toBe('string');
    expect(row.count0 as number).toBeGreaterThanOrEqual(row.count1 as number);
    expect(row.count1 as number).toBeGreaterThanOrEqual(row.count2 as number);
  });
});
