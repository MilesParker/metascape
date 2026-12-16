// SPDX-License-Identifier: EPL-2.0
import {
  Array2D,
  Array2DMoore,
  Array2DVonNeumann,
  type Model,
  Graph,
  Random,
  RootScape,
  Scape,
  Singleton,
} from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { suiteLoaders } from '../../../catalog/suites';
import { cellAway, cellToward, nearestMatch } from './lattice-space';
import { BionTile } from './lattice-model';
import * as steps from './steps';
import { stepConfigs } from './steps';
import { GraphNode, nearestNode, nodeAway, nodeToward, pathLength } from './graph';

const suite = await suiteLoaders['ascape-bionland-coded']!();

type Loose = Readonly<Record<string, unknown>>;

/** Everything that distinguishes one run from another: the series and where every agent is. */
function fingerprint(root: RootScape): string {
  const agents = root.scapes.map((scape) =>
    scape.members.map((m) => {
      const a = m as unknown as Loose;
      const cell = a['hostCell'] as { x: number; y: number } | undefined;
      const node = a['node'] as { id: number } | undefined;
      return [cell?.x, cell?.y, node?.id, a['x'], a['y'], a['storedEnergy']];
    }),
  );
  return root.data.toCSV() + JSON.stringify(agents);
}

function run(model: Model, seed: number, periods: number): RootScape {
  const root = new RootScape(model, { seed });
  root.run(periods);
  return root;
}

describe('every Bionland model', () => {
  for (const model of suite.models) {
    it(`${model.name} builds, runs and is deterministic`, () => {
      const a = run(model, 7, 25);
      const b = run(model, 7, 25);
      const c = run(model, 8, 25);
      expect(a.iteration).toBeGreaterThanOrEqual(20);
      expect(a.views.length).toBeGreaterThanOrEqual(2);
      expect(fingerprint(a)).toBe(fingerprint(b));
      expect(fingerprint(a)).not.toBe(fingerprint(c));
    });
  }

  it('has unique names, in the suite and per legacy class', () => {
    const names = suite.models.map((m) => m.name);
    expect(new Set(names).size).toBe(names.length);
    for (const model of suite.models) {
      expect(model.provenance?.lineage?.at(-1)?.source).toMatch(
        /^org\.ascape\.examples\.bionland\./,
      );
      expect(model.description?.length).toBeGreaterThan(20);
    }
  });
});

function grid(root: RootScape, name = 'Bionland'): Array2D<BionTile> {
  return root.findScape<BionTile>(name).space as Array2D<BionTile>;
}

describe('initial conditions', () => {
  const count = (model: Model, scape: string): number =>
    new RootScape(model, { seed: 1 }).findScape(scape).size;
  const byName = (name: string): Model => suite.models.find((m) => m.name === name) as Model;

  it('places 100 bions in Step A and Step B', () => {
    expect(count(byName('Bionland: Step A (coded)'), 'Bions')).toBe(100);
    expect(count(byName('Bionland: Step B (coded)'), 'Bions')).toBe(100);
  });

  it('sizes the three species from the density', () => {
    // floor(625 * 0.28 / 3) = 58, floor(190 * 0.10 / 3) = 6, floor(190 * 0.28 / 3) = 17
    expect(count(byName('Bionland: Step C (coded)'), 'Red')).toBe(58);
    expect(count(byName('Bionland: Step M (coded)'), 'Blue')).toBe(58);
    expect(count(byName('Bionland: Step P (coded)'), 'Orange')).toBe(6);
    expect(count(byName('Bionland: Full Model (coded)'), 'Red')).toBe(17);
    expect(count(byName('Bionland: Data Run N (coded)'), 'Red')).toBe(9);
  });

  it('keeps single occupancy and places every bion', () => {
    for (const model of suite.models) {
      const root = run(model, 3, 15);
      const lattice = root.scapes.find((s) => s.space instanceof Array2D)?.space as
        Array2D<BionTile> | undefined;
      if (!lattice) continue;
      for (const tile of lattice.members) expect(tile.occupants.length).toBeLessThanOrEqual(1);
      for (const scape of root.scapes) {
        if (scape === lattice.scape || scape.space.geometry === 'singleton') continue;
        for (const bion of scape.members)
          expect((bion as unknown as Loose)['hostCell']).toBeDefined();
      }
    }
  });
});

/** The model of each step configuration, by its key. */
const MODELS = {
  e: steps.stepE,
  g: steps.stepG,
  h: steps.stepH,
  i: steps.stepI,
  j: steps.stepJ,
  k: steps.stepK,
  l: steps.stepL,
  m: steps.stepM,
  p: steps.stepP,
  full: steps.fullModel,
};

describe('energy', () => {
  it('keeps tile energy between 0 and 1', () => {
    for (const key of ['e', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'p', 'full'] as const) {
      const model = suite.models.find((m) => m.build === MODELS[key].build) as Model;
      const root = run(model, 5, 60);
      for (const tile of grid(root, stepConfigs[key].territoryName).members) {
        for (const e of tile.energy) {
          expect(e).toBeGreaterThanOrEqual(-1e-12);
          expect(e).toBeLessThanOrEqual(1 + 1e-12);
        }
      }
    }
  });

  it('conserves tile energy under diffusion without evaporation or bions leaving any', () => {
    for (const name of [
      'Bionland: Step J (coded)',
      'Bionland: Step K (coded)',
      'Bionland: Step L (coded)',
    ]) {
      const model = suite.models.find((m) => m.name === name) as Model;
      const root = new RootScape(model, {
        seed: 2,
        parameters: { bionEnergyLeakage: 0, bionEnergyConsumption: 0 },
      });
      const lattice = grid(root);
      for (const tile of lattice.members) tile.energy[0] = root.random.float();
      const total = (): number => lattice.members.reduce((s, t) => s + (t.energy[0] as number), 0);
      const before = total();
      root.run(10);
      expect(total()).toBeCloseTo(before, 8);
    }
  });

  it('evaporation drains Step K tile energy', () => {
    const model = suite.models.find((m) => m.name === 'Bionland: Step K (coded)') as Model;
    const root = new RootScape(model, {
      seed: 2,
      parameters: { bionEnergyLeakage: 0, bionEnergyConsumption: 0, evaporationRate: 0.1 },
    });
    const lattice = grid(root);
    for (const tile of lattice.members) tile.energy[2] = 1;
    root.run(5);
    for (const tile of lattice.members) expect(tile.energy[2]).toBeCloseTo(0.9 ** 5, 8);
  });

  it('lets bions in Step G split (here from a high start), bounded by the lattice', () => {
    const model = suite.models.find((m) => m.name === 'Bionland: Step G (coded)') as Model;
    const root = new RootScape(model, { seed: 4, parameters: { initialStoredEnergy: 2.5 } });
    const start = root.scapes.slice(1).reduce((s, sc) => s + sc.size, 0);
    let changed = false;
    for (let i = 0; i < 20; i++) {
      root.iterate();
      const total = root.scapes.slice(1).reduce((s, sc) => s + sc.size, 0);
      expect(total).toBeLessThanOrEqual(625);
      if (total > start) changed = true;
    }
    expect(changed).toBe(true);
  });

  it("lets the full model's population change by fission and death", () => {
    const root = new RootScape(
      suite.models.find((m) => m.name === 'Bionland: Full Model (coded)') as Model,
      { seed: 4 },
    );
    const total = (): number => root.scapes.slice(1).reduce((n, sc) => n + sc.size, 0);
    const start = total();
    root.run(100);
    expect(total()).not.toBe(start);
    expect(total()).toBeLessThanOrEqual(190);
  });

  it('stops the data runs at their legacy periods', () => {
    const model = suite.models.find(
      (m) => m.name === 'Bionland: Data Run (Full Model) (coded)',
    ) as Model;
    expect(new RootScape(model, { seed: 1 }).run(1000)).toBe(50);
    const o = suite.models.find((m) => m.name === 'Bionland: Data Run O (coded)') as Model;
    expect(new RootScape(o, { seed: 1 }).run(1000)).toBe(500);
  });
});

describe('movement rules', () => {
  const world = (
    width: number,
    height: number,
    kind: 'moore' | 'vonNeumann' = 'moore',
  ): Array2D<BionTile> => {
    const root = new RootScape(
      {
        name: 'T',
        parameters: {},
        build(s) {
          s.add(
            new Scape<BionTile>({
              name: 'g',
              space: new (kind === 'vonNeumann' ? Array2DVonNeumann : Array2DMoore)(),
              extent: [width, height],
              prototypeAgent: () => new BionTile(),
            }),
          );
        },
      },
      { seed: 1 },
    );
    return root.findScape<BionTile>('g').space as Array2D<BionTile>;
  };

  it('steps toward a target the short way round a torus', () => {
    const g = world(25, 25);
    const next = cellToward(g, g.at(1, 1) as BionTile, g.at(24, 1) as BionTile);
    expect([next.x, next.y]).toEqual([0, 1]);
    const next2 = cellToward(g, g.at(5, 5) as BionTile, g.at(8, 2) as BionTile);
    expect([next2.x, next2.y]).toEqual([6, 4]);
  });

  it('steps away from a target', () => {
    const g = world(25, 25);
    const random = new Random(1);
    const next = cellAway(g, g.at(5, 5) as BionTile, g.at(7, 5) as BionTile, false, random);
    expect(next.x).toBe(4);
  });

  it('finds the nearest match by Euclidean distance below the vision', () => {
    const g = world(25, 25);
    const random = new Random(1);
    const origin = g.at(10, 10) as BionTile;
    const near = g.at(12, 11) as BionTile;
    const far = g.at(10, 16) as BionTile;
    const is = (c: BionTile): boolean => c === near || c === far;
    expect(nearestMatch(g, origin, is, 8, false, random)).toBe(near);
    expect(nearestMatch(g, origin, (c) => c === far, 6, false, random)).toBeUndefined();
    expect(nearestMatch(g, origin, (c) => c === far, 7, false, random)).toBe(far);
  });

  it('uses ring distance on the ring', () => {
    const g = world(190, 1);
    const random = new Random(1);
    const origin = g.at(2, 0) as BionTile;
    const target = g.at(188, 0) as BionTile;
    expect(nearestMatch(g, origin, (c) => c === target, 4, true, random)).toBe(target);
    expect(nearestMatch(g, origin, (c) => c === target, 3, true, random)).toBeUndefined();
  });
});

describe('graph steps', () => {
  it('Step S starts with a ring, so every node has at least two links', () => {
    const model = suite.models.find((m) => m.name === 'Bionland: Step S (coded)') as Model;
    const root = new RootScape(model, { seed: 3 });
    expect(root.data.latest('Links')).toBeGreaterThanOrEqual(100);
  });

  it('finds nearest, toward and away on a small path graph', () => {
    const network = new Graph<GraphNode>({ directed: true });
    let nodes: GraphNode[] = [];
    const root = new RootScape(
      {
        name: 'T',
        parameters: {},
        build(s) {
          const scape = s.add(
            new Scape<GraphNode>({
              name: 'n',
              space: network,
              size: 5,
              prototypeAgent: () => new GraphNode(),
            }),
          );
          s.add(new Scape({ name: 'links', space: new Singleton() })).addInitialRule('Link', () => {
            nodes = [...scape.members];
            // 0 - 1 - 2 - 3, and 4 on its own.
            for (let i = 0; i < 3; i++) {
              network.connect(nodes[i] as GraphNode, nodes[i + 1] as GraphNode);
              network.connect(nodes[i + 1] as GraphNode, nodes[i] as GraphNode);
            }
          });
        },
      },
      { seed: 1 },
    );
    const random = root.random;
    const [n0, n1, n2, n3, n4] = nodes as [GraphNode, GraphNode, GraphNode, GraphNode, GraphNode];
    expect(pathLength(network, n0, n3)).toBe(3);
    expect(pathLength(network, n0, n0)).toBe(0);
    expect(Number.isNaN(pathLength(network, n0, n4))).toBe(true);
    expect(nearestNode(network, n0, (n) => n === n3 || n === n2, 5, random)).toBe(n2);
    expect(nearestNode(network, n0, (n) => n === n3, 2, random)).toBeUndefined();
    expect(nodeToward(network, n0, n3, random)).toBe(n1);
    expect(nodeAway(network, n1, n0, random)).toBe(n2);
    expect(nodeToward(network, n0, n4, random)).toBe(n0);
  });
});
