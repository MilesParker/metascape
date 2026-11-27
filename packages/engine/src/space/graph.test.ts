// SPDX-License-Identifier: EPL-2.0
import { describe, expect, it } from 'vitest';
import {
  Agent,
  CellOccupant,
  HostCell,
  Random,
  RootScape,
  Scape,
  type Model,
  type ParameterSchema,
} from '../index';
import { connectRandom, connectRing, connectSmallWorld, Graph, type GraphOptions } from './index';

function makeAgents(count: number, seed = 1): { agents: Agent[]; scape: Scape<Agent> } {
  const model: Model<ParameterSchema> & { scape: Scape<Agent> } = {
    name: 'net',
    parameters: {},
    scape: undefined as unknown as Scape<Agent>,
    build(root: RootScape) {
      model.scape = root.add(
        new Scape<Agent>({ name: 'nodes', size: count, prototypeAgent: () => new Agent() }),
      );
    },
  };
  new RootScape(model, { seed });
  return { agents: [...model.scape.members], scape: model.scape };
}

/** A graph: the space of a scape of links, which agents living in other scapes join as they are linked. */
const graph = (options: GraphOptions = {}): Graph =>
  new Scape({ name: 'links', space: new Graph(options) }).space as Graph;

const ids = (agents: readonly Agent[] | undefined) => agents?.map((a) => a.id);

describe('Graph (undirected)', () => {
  it('connects, rejects self-links and duplicates, and disconnects', () => {
    const { agents } = makeAgents(3);
    const [a, b, c] = agents as [Agent, Agent, Agent];
    const net = graph();
    expect(net.directed).toBe(false);
    expect(net.connect(a, b)).toBe(true);
    expect(net.connect(a, b)).toBe(false);
    expect(net.connect(b, a)).toBe(false);
    expect(net.connect(a, a)).toBe(false);
    expect(net.isConnected(a, b)).toBe(true);
    expect(net.isConnected(b, a)).toBe(true);
    expect(net.isConnected(a, c)).toBe(false);
    expect(net.edgeCount).toBe(1);
    expect(net.disconnect(b, a)).toBe(true);
    expect(net.disconnect(b, a)).toBe(false);
    expect(net.isConnected(a, b)).toBe(false);
    expect(net.edgeCount).toBe(0);
  });

  it('lists neighbors in order of link creation, and edges once each', () => {
    const { agents } = makeAgents(4);
    const [a, b, c, d] = agents as [Agent, Agent, Agent, Agent];
    const net = graph();
    net.connect(a, c);
    net.connect(a, b);
    net.connect(d, a);
    expect(ids(net.neighbors(a))).toEqual([c.id, b.id, d.id]);
    expect(ids(net.inNeighbors(a))).toEqual([c.id, b.id, d.id]);
    expect(net.degree(a)).toBe(3);
    expect(net.degree(b)).toBe(1);
    expect(net.neighbors(new Agent())).toEqual([]);
    const edges = [...net.edges()].map(([x, y]) => [x.id, y.id]);
    expect(edges).toHaveLength(3);
    expect(net.edgeCount).toBe(3);
    const keys = new Set(edges.map(([x, y]) => [x, y].sort().join()));
    expect(keys.size).toBe(3);
  });

  it('disconnectAll and clear remove links', () => {
    const { agents } = makeAgents(4);
    const [a, b, c, d] = agents as [Agent, Agent, Agent, Agent];
    const net = graph();
    net.connect(a, b);
    net.connect(a, c);
    net.connect(c, d);
    net.disconnectAll(a);
    expect(net.degree(a)).toBe(0);
    expect(net.isConnected(b, a)).toBe(false);
    expect(net.edgeCount).toBe(1);
    net.clear();
    expect(net.edgeCount).toBe(0);
    expect(net.neighbors(c)).toEqual([]);
  });
});

describe('Graph (directed)', () => {
  it('keeps the direction of links', () => {
    const { agents } = makeAgents(3);
    const [a, b, c] = agents as [Agent, Agent, Agent];
    const net = graph({ directed: true });
    expect(net.directed).toBe(true);
    expect(net.connect(a, b)).toBe(true);
    expect(net.connect(b, a)).toBe(true);
    expect(net.connect(a, c)).toBe(true);
    expect(net.connect(a, c)).toBe(false);
    expect(net.isConnected(a, c)).toBe(true);
    expect(net.isConnected(c, a)).toBe(false);
    expect(ids(net.neighbors(a))).toEqual([b.id, c.id]);
    expect(ids(net.inNeighbors(a))).toEqual([b.id]);
    expect(ids(net.inNeighbors(c))).toEqual([a.id]);
    expect(net.degree(a)).toBe(2);
    expect(net.degree(c)).toBe(0);
    expect(net.edgeCount).toBe(3);
    expect(net.disconnect(a, b)).toBe(true);
    expect(net.isConnected(b, a)).toBe(true);
    expect(net.edgeCount).toBe(2);
    net.disconnectAll(a);
    expect(net.edgeCount).toBe(0);
  });

  it('respects direction in paths', () => {
    const { agents } = makeAgents(3);
    const [a, b, c] = agents as [Agent, Agent, Agent];
    const net = graph({ directed: true });
    net.connect(a, b);
    net.connect(b, c);
    expect(net.distance(a, c)).toBe(2);
    expect(net.distance(c, a)).toBe(Infinity);
    expect(net.shortestPath(c, a)).toBeUndefined();
  });
});

describe('dead agents', () => {
  it('are never returned and links are pruned', () => {
    const { agents } = makeAgents(4);
    const [a, b, c, d] = agents as [Agent, Agent, Agent, Agent];
    const net = graph();
    net.connect(a, b);
    net.connect(a, c);
    net.connect(b, d);
    expect(net.edgeCount).toBe(3);
    b.die();
    expect(ids(net.neighbors(a))).toEqual([c.id]);
    expect(net.degree(a)).toBe(1);
    expect(net.isConnected(a, b)).toBe(false);
    expect(net.neighbors(b)).toEqual([]);
    expect(net.degree(d)).toBe(0);
    expect(net.edgeCount).toBe(1);
    expect([...net.edges()].flat().includes(b)).toBe(false);
    expect(net.distance(a, d)).toBe(Infinity);
    expect(net.findWithin(a, 5)).toEqual([c]);
  });

  it('are pruned from inNeighbors, edges and paths in a directed network', () => {
    const { agents } = makeAgents(3);
    const [a, b, c] = agents as [Agent, Agent, Agent];
    const net = graph({ directed: true });
    net.connect(a, b);
    net.connect(b, c);
    b.die();
    expect(net.inNeighbors(c)).toEqual([]);
    expect(net.shortestPath(a, c)).toBeUndefined();
    expect(net.edgeCount).toBe(0);
  });

  it('cannot be connected', () => {
    const { agents } = makeAgents(2);
    const [a, b] = agents as [Agent, Agent];
    b.die();
    const net = graph();
    expect(net.connect(a, b)).toBe(false);
    expect(net.connect(new Agent(), a)).toBe(false);
  });
});

describe('paths', () => {
  // 0-1-2-3-4 with a shortcut 0-5-4, and an isolated node 6.
  const build = () => {
    const { agents } = makeAgents(7);
    const net = graph();
    for (const [i, j] of [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [0, 5],
      [5, 4],
    ] as const) {
      net.connect(agents[i] as Agent, agents[j] as Agent);
    }
    return { net, n: agents };
  };

  it('finds agents within some hops in breadth-first order', () => {
    const { net, n } = build();
    expect(ids(net.findWithin(n[0] as Agent, 0))).toEqual([]);
    expect(ids(net.findWithin(n[0] as Agent, 1))).toEqual([1, 5]);
    expect(ids(net.findWithin(n[0] as Agent, 2))).toEqual([1, 5, 2, 4]);
    expect(ids(net.findWithin(n[0] as Agent, 10))).toEqual([1, 5, 2, 4, 3]);
    expect(ids(net.findWithin(n[6] as Agent, 3))).toEqual([]);
  });

  it('measures hop distances', () => {
    const { net, n } = build();
    const d = (i: number, j: number) => net.distance(n[i] as Agent, n[j] as Agent);
    expect(d(0, 0)).toBe(0);
    expect(d(0, 1)).toBe(1);
    expect(d(0, 4)).toBe(2);
    expect(d(1, 4)).toBe(3);
    expect(d(2, 5)).toBe(3);
    expect(d(0, 6)).toBe(Infinity);
  });

  it('returns shortest paths including both ends', () => {
    const { net, n } = build();
    expect(ids(net.shortestPath(n[0] as Agent, n[4] as Agent))).toEqual([0, 5, 4]);
    expect(ids(net.shortestPath(n[1] as Agent, n[3] as Agent))).toEqual([1, 2, 3]);
    expect(ids(net.shortestPath(n[2] as Agent, n[2] as Agent))).toEqual([2]);
    expect(net.shortestPath(n[0] as Agent, n[6] as Agent)).toBeUndefined();
  });
});

describe('generators', () => {
  const edgeKeys = (net: Graph) =>
    [...net.edges()].map(([a, b]) => `${Math.min(a.id, b.id)}-${Math.max(a.id, b.id)}`).sort();

  it('connectRing gives each agent k neighbors on each side', () => {
    const { agents } = makeAgents(10);
    const net = connectRing(graph(), agents, 2);
    expect(net.edgeCount).toBe(20);
    for (const agent of agents) expect(net.degree(agent)).toBe(4);
    expect(net.isConnected(agents[0] as Agent, agents[8] as Agent)).toBe(true);
    expect(net.isConnected(agents[0] as Agent, agents[3] as Agent)).toBe(false);
    expect(() => connectRing(graph(), agents, -1)).toThrow(RangeError);
  });

  it('connectRing handles small and directed cases', () => {
    const { agents } = makeAgents(3);
    expect(connectRing(graph(), agents, 5).edgeCount).toBe(3);
    const directed = connectRing(graph({ directed: true }), agents, 1);
    expect(directed.edgeCount).toBe(6);
    expect(connectRing(graph(), [], 2).edgeCount).toBe(0);
  });

  it('connectRandom respects the extremes and gives plausible density', () => {
    const { agents } = makeAgents(30);
    expect(connectRandom(graph(), agents, 0, new Random(1)).edgeCount).toBe(0);
    expect(connectRandom(graph(), agents, 1, new Random(1)).edgeCount).toBe((30 * 29) / 2);
    expect(connectRandom(graph({ directed: true }), agents, 1, new Random(1)).edgeCount).toBe(
      30 * 29,
    );
    const net = connectRandom(graph(), agents, 0.3, new Random(2));
    expect(net.edgeCount).toBeGreaterThan(80);
    expect(net.edgeCount).toBeLessThan(180);
  });

  it('connectRandom is reproducible for a seed', () => {
    const { agents } = makeAgents(25);
    const make = (seed: number) => edgeKeys(connectRandom(graph(), agents, 0.2, new Random(seed)));
    expect(make(7)).toEqual(make(7));
    expect(make(7)).not.toEqual(make(8));
  });

  it('connectSmallWorld keeps the edge count with no self or duplicate links', () => {
    const { agents } = makeAgents(40);
    for (const p of [0, 0.1, 0.5, 1]) {
      const net = connectSmallWorld(graph(), agents, 3, p, new Random(5));
      expect(net.edgeCount).toBe(120);
      const keys = edgeKeys(net);
      expect(new Set(keys).size).toBe(keys.length);
      for (const [a, b] of net.edges()) expect(a).not.toBe(b);
      let total = 0;
      for (const agent of agents) total += net.degree(agent);
      expect(total).toBe(240);
    }
    const ring = connectSmallWorld(graph(), agents, 3, 0, new Random(5));
    expect(edgeKeys(ring)).toEqual(edgeKeys(connectRing(graph(), agents, 3)));
  });

  it('connectSmallWorld rewires and shortens paths, reproducibly', () => {
    const { agents } = makeAgents(60);
    const ring = connectRing(graph(), agents, 2);
    const small = connectSmallWorld(graph(), agents, 2, 0.3, new Random(9));
    expect(edgeKeys(small)).not.toEqual(edgeKeys(ring));
    const a = agents[0] as Agent;
    const b = agents[30] as Agent;
    expect(small.distance(a, b)).toBeLessThanOrEqual(ring.distance(a, b));
    const again = connectSmallWorld(graph(), agents, 2, 0.3, new Random(9));
    expect(edgeKeys(again)).toEqual(edgeKeys(small));
  });

  it('connectSmallWorld works on a directed network and when nothing can be rewired', () => {
    const { agents } = makeAgents(10);
    const net = connectSmallWorld(graph({ directed: true }), agents, 2, 1, new Random(3));
    expect(net.edgeCount).toBe(40);
    for (const [a, b] of net.edges()) expect(a).not.toBe(b);
    const { agents: tiny } = makeAgents(3);
    expect(connectSmallWorld(graph(), tiny, 1, 1, new Random(1)).edgeCount).toBe(3);
  });
});

describe('Graph.neighbors caching', () => {
  it('returns the same array until links change, then a fresh one', () => {
    const { agents } = makeAgents(4);
    const [a, b, c, d] = agents as [Agent, Agent, Agent, Agent];
    const net = graph();
    net.connect(a, b);
    const first = net.neighbors(a);
    expect(net.neighbors(a)).toBe(first);
    net.connect(a, c);
    const second = net.neighbors(a);
    expect(second).not.toBe(first);
    expect(ids(second)).toEqual(ids([b, c]));
    expect(net.neighbors(a)).toBe(second);
    // A link of `c` elsewhere does not disturb `a`'s cache.
    net.connect(c, d);
    expect(net.neighbors(a)).toBe(second);
    net.disconnect(a, b);
    expect(ids(net.neighbors(a))).toEqual(ids([c]));
    net.disconnectAll(c);
    expect(net.neighbors(a)).toEqual([]);
    net.clear();
    expect(net.neighbors(c)).toEqual([]);
  });

  it('drops a dead neighbor from the cached result', () => {
    const { agents, scape } = makeAgents(3);
    const [a, b, c] = agents as [Agent, Agent, Agent];
    const net = graph();
    net.connect(a, b);
    net.connect(a, c);
    const before = net.neighbors(a);
    expect(ids(before)).toEqual(ids([b, c]));
    scape.remove(b);
    const after = net.neighbors(a);
    expect(ids(after)).toEqual(ids([c]));
    expect(net.neighbors(a)).toBe(after);
    expect(net.neighbors(b)).toEqual([]);
  });
});

describe('Graph as the space of host cells', () => {
  /** Six nodes in a row, linked both ways, and a scape of occupants that stand on them. */
  function row(options: GraphOptions = {}) {
    const found = {} as { nodes: HostCell[]; links: Scape<HostCell>; walkers: Scape<CellOccupant> };
    const model: Model<ParameterSchema> = {
      name: 'row',
      parameters: {},
      build(root: RootScape) {
        found.links = root.add(
          new Scape<HostCell>({
            name: 'nodes',
            size: 6,
            space: new Graph<HostCell>(options),
            prototypeAgent: () => new HostCell(),
          }),
        );
        found.walkers = root.add(
          new Scape<CellOccupant>({
            name: 'walkers',
            size: 2,
            prototypeAgent: () => new CellOccupant(),
          }),
        );
      },
    };
    new RootScape(model, { seed: 4 });
    found.nodes = [...found.links.members];
    const net = found.links.space as Graph<HostCell>;
    for (let i = 0; i + 1 < 6; i++) net.connect(found.nodes[i]!, found.nodes[i + 1]!);
    const [first, second] = [...found.walkers.members];
    for (const walker of [first!, second!]) walker.hostScape = found.links;
    return { ...found, net, first: first!, second: second! };
  }

  /** A directed graph on six host cells, in a model so that it has a random stream. */
  function directed() {
    let links!: Scape<HostCell>;
    const model: Model<ParameterSchema> = {
      name: 'directed',
      parameters: {},
      build(root: RootScape) {
        links = root.add(
          new Scape<HostCell>({
            name: 'nodes',
            size: 6,
            space: new Graph<HostCell>({ directed: true }),
            prototypeAgent: () => new HostCell(),
          }),
        );
      },
    };
    new RootScape(model, { seed: 4 });
    return { net: links.space as Graph<HostCell>, nodes: [...links.members] };
  }

  it('lets agents stand on its nodes, one to a node unless it holds several', () => {
    const { nodes, first, second } = row();
    first.moveTo(nodes[2]!);
    expect(nodes[2]!.occupant).toBe(first);
    expect(nodes[2]!.isAvailable).toBe(false);
    expect(() => second.moveTo(nodes[2]!)).toThrow(/occupied/);
    const several = row({ multiOccupancy: true });
    several.first.moveTo(several.nodes[2]!);
    several.second.moveTo(several.nodes[2]!);
    expect(several.nodes[2]!.occupants).toHaveLength(2);
  });

  it('steps along a link toward or away from another, if the node is free', () => {
    const { nodes, first, second } = row();
    first.moveTo(nodes[1]!);
    second.moveTo(nodes[4]!);
    expect(first.moveToward(second)).toBe(1);
    expect(first.hostCell).toBe(nodes[2]);
    expect(first.moveAway(second)).toBe(1);
    expect(first.hostCell).toBe(nodes[1]);
    first.moveTo(nodes[3]!);
    expect(first.moveToward(second)).toBe(0);
    expect(first.hostCell).toBe(nodes[3]);
    expect(first.neighboringOccupants()).toEqual([second]);
    expect(first.findWithin(2)).toEqual([second]);
  });

  it('goes toward the linked node with fewest links to the target, one that cannot reach it never counting', () => {
    const { net: one, nodes } = directed();
    const [a, b, c, d, e] = nodes as [HostCell, HostCell, HostCell, HostCell, HostCell];
    // a links to b (b to d to e) and to c (which links nowhere).
    one.connect(a, b);
    one.connect(a, c);
    one.connect(b, d);
    one.connect(d, e);
    expect(one.toward(a, e)).toBe(b);
    expect(one.toward(e, a)).toBeUndefined();
    expect(one.toward(c, e)).toBeUndefined();
  });

  it('goes away to the linked node with most links to the target, one that cannot reach it counting as none', () => {
    const { net: one, nodes } = directed();
    const [a, b, c, d, e] = nodes as [HostCell, HostCell, HostCell, HostCell, HostCell];
    one.connect(a, b);
    one.connect(a, c);
    one.connect(b, d);
    one.connect(d, e);
    // b is 2 links from e, c cannot reach it: away from e is b.
    expect(one.away(a, e)).toBe(b);
    // Without a node that reaches it, all count as none, and one of them is chosen anyway.
    const lonely = directed();
    lonely.net.connect(lonely.nodes[0]!, lonely.nodes[2]!);
    lonely.net.connect(lonely.nodes[0]!, lonely.nodes[5]!);
    expect([lonely.nodes[2], lonely.nodes[5]]).toContain(
      lonely.net.away(lonely.nodes[0]!, lonely.nodes[4]!),
    );
    expect(lonely.net.away(lonely.nodes[2]!, lonely.nodes[0]!)).toBeUndefined();
  });
});

describe('Graph with multiple links', () => {
  it('counts each link between two agents on its own, and removes them one at a time', () => {
    const { agents } = makeAgents(3);
    const [a, b, c] = agents as [Agent, Agent, Agent];
    const net = graph({ directed: true, multipleLinks: true });
    expect(net.connect(a, b)).toBe(true);
    expect(net.connect(a, c)).toBe(true);
    expect(net.connect(a, b)).toBe(true);
    expect(net.connect(a, a)).toBe(false);
    expect(ids(net.neighbors(a))).toEqual(ids([b, b, c]));
    expect(net.degree(a)).toBe(3);
    expect(net.edgeCount).toBe(3);
    expect(ids(net.neighbors(b))).toEqual([]);
    expect(ids(net.findWithin(a, 1))).toEqual(ids([b, c]));
    expect(net.disconnect(a, b)).toBe(true);
    expect(ids(net.neighbors(a))).toEqual(ids([b, c]));
    expect(net.disconnect(a, b)).toBe(true);
    expect(net.disconnect(a, b)).toBe(false);
    expect(ids(net.neighbors(a))).toEqual(ids([c]));
  });

  it('keeps both ends of an undirected link in step, and forgets an agent', () => {
    const { agents } = makeAgents(2);
    const [a, b] = agents as [Agent, Agent];
    const net = graph({ multipleLinks: true });
    net.connect(a, b);
    net.connect(b, a);
    expect(ids(net.neighbors(a))).toEqual(ids([b, b]));
    expect(ids(net.neighbors(b))).toEqual(ids([a, a]));
    expect(net.edgeCount).toBe(2);
    net.disconnectAll(b);
    expect(ids(net.neighbors(a))).toEqual([]);
    net.connect(a, b);
    expect(ids(net.neighbors(a))).toEqual(ids([b]));
  });
});
