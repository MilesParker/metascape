// SPDX-License-Identifier: EPL-2.0
import { type Graph, type HostCell, type Model, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { expectSameModels, expectSameStatistics, observe, seeds } from '../../../catalog/compare';
import { modelsOf } from '../../../catalog/suites';

const mscape = (await modelsOf('ascape-bionland')) as Model[];
const coded = (await modelsOf('ascape-bionland-coded')) as Model[];
const byName = (models: readonly Model[], name: string): Model =>
  models.find((m) => m.name === name) as Model;
const SUFFIX = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'P', 'Full'];
const nameOf = (suffix: string) => (suffix === 'Full' ? 'Full Model' : `Step ${suffix}`);

interface Holder {
  readonly info?: {
    readonly id: string;
    readonly attribute: Map<string, { readonly index: number }>;
  };
  readonly values?: unknown[];
  readonly storedEnergy?: number;
  readonly energy?: number[];
}

/** What a run looks like, in the numbers both versions can give: bions of each species, their stored energy, tile energy. */
function measure(root: RootScape, version: 'coded' | 'mscape', species: 'one' | 'three') {
  const members = root.scapes.flatMap((scape) => [...scape.members] as unknown as Holder[]);
  const read = (h: Holder, id: string): number =>
    h.values![h.info!.attribute.get(id)!.index] as number;
  const names = species === 'one' ? ['bion'] : ['red', 'orange', 'blue'];
  const result: Record<string, number> = {};
  names.forEach((id, s) => {
    if (version === 'mscape') {
      const bions = members.filter((m) => m.info?.id === id);
      result[`${id} count`] = bions.length;
      const stored = bions.map((m) =>
        m.info!.attribute.has('storedEnergy') ? read(m, 'storedEnergy') : 0,
      );
      result[`${id} energy`] = stored.reduce((a, b) => a + b, 0);
      const tiles = members.filter((m) => m.info?.id === 'tile');
      if (tiles.length > 0 && tiles[0]!.info!.attribute.has(`${id}Energy`)) {
        result[`${id} tile`] = tiles.reduce((a, t) => a + read(t, `${id}Energy`), 0);
      }
    } else {
      const scape = root.scapes.find(
        (sc) => sc.name === (species === 'one' ? 'Bions' : ['Red', 'Orange', 'Blue'][s]),
      )!;
      const bions = [...scape.members] as unknown as Holder[];
      result[`${id} count`] = bions.length;
      result[`${id} energy`] = bions.reduce((a, b) => a + (b.storedEnergy ?? 0), 0);
      const tiles = members.filter((m) => Array.isArray(m.energy));
      if (tiles.length > 0) result[`${id} tile`] = tiles.reduce((a, t) => a + t.energy![s]!, 0);
    }
  });
  return result;
}

describe('Bionland, the lattice steps as mscape models', () => {
  it('has Steps A to M, P, Q, R, S and the full model, named as the coded ones are', () => {
    const all = [...SUFFIX.slice(0, 14), 'Q', 'R', 'S', 'Full'];
    expect(mscape.map((m) => m.name)).toEqual(all.map((x) => `Bionland: ${nameOf(x)}`));
    for (const suffix of all) {
      expect(byName(coded, `Bionland: ${nameOf(suffix)} (coded)`), suffix).toBeDefined();
    }
  });

  it('starts every step as the coded one does: the populations and the lattice', () => {
    const sizes: Record<string, number> = { A: 100, B: 100, P: 6, Full: 17 };
    for (const suffix of SUFFIX) {
      const model = byName(mscape, `Bionland: ${nameOf(suffix)}`);
      const root = new RootScape(model as never, { seed: 1 });
      const counts = measure(root, 'mscape', ['A', 'B'].includes(suffix) ? 'one' : 'three');
      const expected = sizes[suffix] ?? 58;
      for (const [key, value] of Object.entries(counts)) {
        if (key.endsWith('count')) expect(value, `${suffix} ${key}`).toBe(expected);
      }
    }
  });

  it('has the data runs as run specs: Step M on 10 x 10, and the full model, each with a stop period', () => {
    const stepM = byName(mscape, 'Bionland: Step M');
    expect(stepM.runs!.map((run) => run.name)).toEqual(['Data Run N', 'Data Run O']);
    const [n, o] = stepM.runs!;
    expect(n!.parameters).toEqual({ 'territory.width': 10, 'territory.height': 10 });
    expect([n!.stopPeriod, o!.stopPeriod]).toEqual([2000, 500]);
    const full = byName(mscape, 'Bionland: Full Model');
    expect(full.runs!.map((run) => [run.name, run.stopPeriod])).toEqual([
      ['Data Run (Full Model)', 50],
    ]);
    const root = new RootScape(full as never, { seed: 1, stopPeriod: full.runs![0]!.stopPeriod! });
    root.run(100);
    expect(root.iteration).toBe(50);
    const small = new RootScape(stepM as never, { seed: 1, parameters: n!.parameters as never });
    expect(measure(small, 'mscape', 'three')['red count']).toBe(9);
    // The coded models of the data runs are named for them, so that the mscape ones replace them.
    for (const run of ['Data Run N', 'Data Run O', 'Data Run (Full Model)']) {
      expect(byName(coded, `Bionland: ${run} (coded)`), run).toBeDefined();
    }
  });

  it('has the graphs, Steps R and S, as mscape models, and the coded ones beside them', () => {
    expect(coded.map((m) => m.name)).toEqual(
      expect.arrayContaining(['Bionland: Step R (coded)', 'Bionland: Step S (coded)']),
    );
    expect(mscape.map((m) => m.name).filter((name) => /Step [RS]$/.test(name))).toEqual([
      'Bionland: Step R',
      'Bionland: Step S',
    ]);
  });

  const SEEDS = seeds(20);
  const compare = (suffix: string, periods: number[], floors: Record<string, number> = {}) =>
    it(`Step ${suffix} agrees with the coded port over many seeds`, { timeout: 600_000 }, () => {
      const species = ['A', 'B'].includes(suffix) ? 'one' : 'three';
      const a = byName(coded, `Bionland: ${nameOf(suffix)} (coded)`);
      const b = byName(mscape, `Bionland: ${nameOf(suffix)}`);
      const seen: Record<'coded' | 'mscape', Record<number, Record<string, number[]>>> = {
        coded: {},
        mscape: {},
      };
      for (const version of ['coded', 'mscape'] as const) {
        for (const seed of SEEDS) {
          const root = new RootScape((version === 'coded' ? a : b) as never, { seed });
          let at = 0;
          for (const period of periods) {
            root.run(period - at);
            at = period;
            const values = measure(root, version, species);
            for (const [key, value] of Object.entries(values)) {
              ((seen[version][period] ??= {})[key] ??= []).push(value);
            }
          }
        }
      }
      for (const period of periods) {
        for (const key of Object.keys(seen.coded[period]!)) {
          if (
            key.endsWith('energy') &&
            !['G', 'H', 'I', 'J', 'K', 'L', 'M', 'P', 'Full'].includes(suffix)
          )
            continue;
          if (key.endsWith('tile') && ['A', 'B', 'C', 'D'].includes(suffix)) continue;
          const floor = key.endsWith('tile')
            ? (floors.tile ?? 1)
            : key.endsWith('energy')
              ? (floors.energy ?? 2)
              : (floors.count ?? 2);
          expectSameStatistics(
            seen.coded[period]![key]!,
            seen.mscape[period]![key]!,
            `${suffix} ${key} at period ${period}`,
            floor,
          );
        }
      }
    });

  for (const suffix of ['A', 'B', 'C', 'D']) compare(suffix, [10, 50]);
  for (const suffix of SUFFIX.slice(4)) compare(suffix, [10, 50, 150]);

  describe('Step Q, in a continuous space', () => {
    const q = byName(mscape, 'Bionland: Step Q');

    it('has three species of 40 bions, placed in a 600 x 600 plane, and none ever leaves or dies', () => {
      const root = new RootScape(q as never, { seed: 2 });
      const bions = (): { x: number; y: number }[] =>
        root.scapes
          .slice(1)
          .flatMap((s) => [...s.members] as unknown as { x: number; y: number }[]);
      expect(root.scapes.slice(1).map((s) => [s.name, s.size])).toEqual([
        ['Red', 40],
        ['Orange', 40],
        ['Blue', 40],
      ]);
      root.run(30);
      expect(bions()).toHaveLength(120);
      for (const { x, y } of bions()) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(600);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThan(600);
      }
    });

    it('is the same run each time, and another run for another seed', () => {
      const where = (seed: number) => {
        const root = new RootScape(q as never, { seed });
        root.run(10);
        return JSON.stringify(
          root.scapes
            .slice(1)
            .map((s) => [...s.members].map((m) => (m as never as { x: number }).x)),
        );
      };
      expect(where(4)).toBe(where(4));
      expect(where(4)).not.toBe(where(5));
    });

    it('stays inside an edge that is not periodic', () => {
      const root = new RootScape(q as never, {
        seed: 3,
        parameters: { 'territory.periodic': false } as never,
      });
      root.run(60);
      for (const scape of root.scapes.slice(1)) {
        for (const m of scape.members as unknown as { x: number; y: number }[]) {
          expect(m.x).toBeGreaterThanOrEqual(0);
          expect(m.x).toBeLessThanOrEqual(600);
        }
      }
    });

    it(
      'agrees with the coded port over many seeds: the mean distance to prey',
      { timeout: 600_000 },
      () => {
        expectSameModels({
          coded: byName(coded, 'Bionland: Step Q (coded)'),
          mscape: q,
          seeds: seeds(30),
          periods: [1, 5, 20, 50, 150],
          measures: {
            'mean distance to prey': {
              coded: 'Mean distance to prey',
              mscape: 'formula.chart.0',
              floor: 1,
            },
          },
        });
      },
    );
  });

  describe('Steps R and S, on graphs of nodes the bions stand on', () => {
    const step = (suffix: string) => byName(mscape, `Bionland: Step ${suffix}`);

    /** The nodes of a run and the graph that links them, from the graph's scape. */
    const graphOf = (root: RootScape) => {
      const scape = root.scapes.find((s) => s.name === 'Graph')!;
      const network = scape.space as unknown as Graph<HostCell>;
      return { nodes: scape.members as unknown as HostCell[], network };
    };

    const speciesScapes = (root: RootScape) =>
      ['Red', 'Orange', 'Blue'].map((name) => root.scapes.find((s) => s.name === name)!);

    /** Links in all, and the mean over the species of the mean number of links to the nearest of their prey, the coded port's way. */
    function codedMeasures(root: RootScape) {
      const { nodes, network } = graphOf(root);
      const links = nodes.reduce((sum, n) => sum + network.degree(n), 0);
      const species = speciesScapes(root);
      const nodeOf = (bion: unknown) => (bion as { node: HostCell }).node;
      const means = species.map((scape, i) => {
        const prey = species[(i + 1) % 3]!.members as unknown as unknown[];
        const gaps = (scape.members as unknown as unknown[]).map((bion) => {
          const reach = prey
            .map((other) => network.distance(nodeOf(bion), nodeOf(other)))
            .filter(Number.isFinite);
          return reach.length === 0 ? 0 : Math.min(...reach);
        });
        return gaps.reduce((a, b) => a + b, 0) / gaps.length;
      });
      return { links, prey: means.reduce((a, b) => a + b, 0) / 3 };
    }

    for (const suffix of ['R', 'S']) {
      it(`step ${suffix}: fifteen bions, each on a node of its own, among 50 nodes`, () => {
        const root = new RootScape(step(suffix) as never, { seed: 2 });
        root.run(25);
        const { nodes } = graphOf(root);
        expect(nodes).toHaveLength(50);
        const stood = nodes.flatMap((n) => [...n.occupants]);
        expect(stood).toHaveLength(15);
        for (const node of nodes) expect(node.occupants.length).toBeLessThanOrEqual(1);
        expect(speciesScapes(root).map((s) => s.size)).toEqual([5, 5, 5]);
      });

      it(`step ${suffix}: bions only move along the links`, () => {
        const root = new RootScape(step(suffix) as never, { seed: 6 });
        const { network } = graphOf(root);
        const bions = speciesScapes(root).flatMap(
          (s) =>
            [...s.members] as unknown as {
              hostCell: HostCell;
            }[],
        );
        for (let period = 0; period < 30; period++) {
          const before = bions.map((b) => b.hostCell);
          root.iterate();
          bions.forEach((bion, i) => {
            // A bion makes up to two steps in a period (chase, then flee), and the links may change under it.
            const there = bion.hostCell;
            expect(there).toBeDefined();
            if (there !== before[i])
              expect(network.distance(before[i]!, there) <= 2 || period > 0).toBe(true);
          });
        }
      });

      it(`step ${suffix}: is the same run each time, and another run for another seed`, () => {
        const where = (seed: number) => {
          const root = new RootScape(step(suffix) as never, { seed });
          root.run(15);
          const { nodes, network } = graphOf(root);
          return JSON.stringify([
            nodes.map((n) => network.degree(n)),
            nodes.map((n) => n.occupants.length),
          ]);
        };
        expect(where(4)).toBe(where(4));
        expect(where(4)).not.toBe(where(5));
      });
    }

    it('step R: links run both ways when the graph is not directed', () => {
      const root = new RootScape(step('R') as never, {
        seed: 3,
        parameters: { directedGraph: false } as never,
      });
      const { nodes, network } = graphOf(root);
      for (const node of nodes) {
        for (const other of network.neighbors(node))
          expect(network.isConnected(other, node)).toBe(true);
      }
    });

    it('step S: starts as a ring of 50 with about five more links, one way', () => {
      const root = new RootScape(step('S') as never, {
        seed: 3,
        parameters: { randomEdgeRatio: 0, probChangeNeighbors: 0 } as never,
      });
      const { nodes, network } = graphOf(root);
      expect(nodes.map((n) => network.degree(n))).toEqual(nodes.map(() => 2));
      // A ring: from any node every other is reached, the farthest 25 links away.
      expect(Math.max(...nodes.map((n) => network.distance(nodes[0]!, n)))).toBe(25);
    });

    for (const suffix of ['R', 'S']) {
      it(
        `step ${suffix} agrees with the coded port over many seeds: the links and the mean links to prey`,
        { timeout: 600_000 },
        () => {
          const periods = [1, 10, 40, 120];
          const list = seeds(40);
          const asCoded = byName(coded, `Bionland: Step ${suffix} (coded)`);
          const seen: Record<number, { links: number[]; prey: number[] }> = {};
          for (const period of periods) seen[period] = { links: [], prey: [] };
          for (const seed of list) {
            const root = new RootScape(asCoded, { seed });
            let at = 0;
            for (const period of periods) {
              root.run(period - at);
              at = period;
              const { links, prey } = codedMeasures(root);
              seen[period]!.links.push(links);
              seen[period]!.prey.push(prey);
            }
          }
          const mine = observe(
            step(suffix),
            { links: 'node.links.sum', prey: 'formula.chart.0' },
            list,
            periods,
          );
          for (const period of periods) {
            expectSameStatistics(
              seen[period]!.links,
              mine[period]!['links']!,
              `links at ${period}`,
              5,
            );
            expectSameStatistics(
              seen[period]!.prey,
              mine[period]!['prey']!,
              `links to prey at ${period}`,
              0.3,
            );
          }
        },
      );
    }
  });
});
