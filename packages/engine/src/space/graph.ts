// SPDX-License-Identifier: EPL-2.0
import type { Agent } from '../agent';
import { memberCount, Space, type FindOptions, type Geometry, type SpaceSetup } from './space';

export interface GraphOptions {
  /** True if a link from `a` to `b` is not also a link from `b` to `a`. Default false. */
  readonly directed?: boolean;
  /** Whether a node that other agents stand on may hold more than one of them. Default false. */
  readonly multiOccupancy?: boolean;
  /**
   * Whether an agent may be linked to another more than once, each link counting on its own,
   * as each entry of an Ascape network list does. Default false: linking again changes nothing.
   */
  readonly multipleLinks?: boolean;
}

/**
 * A graph of links between the members of a scape. An agent's neighbors are
 * the agents it links to, and distance is the fewest links between two agents.
 *
 * Linking an agent that lives in another scape makes it a member of the
 * graph's scape as well, so a graph can connect agents wherever they live.
 * Links to or from an agent that is no longer alive are never reported and
 * are pruned the next time they are met. Neighbors come back in the order the
 * links were created, so iteration is deterministic.
 *
 * Like a lattice, a graph can be the space of a scape of host cells, and then
 * other agents stand on its nodes and step along its links (a small-world
 * lattice is one such space). Which node is next toward or away from another
 * follows Ascape's breadth-first rule, see {@link toward} and {@link away}.
 */
export class Graph<A extends Agent = Agent> extends Space<A> {
  readonly geometry: Geometry = 'graph';
  readonly directed: boolean;

  readonly #out = new Map<A, Set<A>>();
  readonly #in = new Map<A, Set<A>>();
  readonly #cache = new Map<A, readonly A[]>();
  readonly #multiOccupancy: boolean;
  readonly multipleLinks: boolean;
  /** With multiple links: how many links from an agent to another there are beyond the first. */
  readonly #extra = new Map<A, Map<A, number>>();
  #count = 0;

  constructor(options: GraphOptions = {}) {
    super();
    this.directed = options.directed ?? false;
    this.#multiOccupancy = options.multiOccupancy ?? false;
    this.multipleLinks = options.multipleLinks ?? false;
  }

  override get multiOccupancy(): boolean {
    return this.#multiOccupancy;
  }

  protected override configure(setup: SpaceSetup): void {
    const count = memberCount(setup);
    if (!Number.isInteger(count) || count < 0) {
      throw new RangeError(`Scape "${this.scape.name}": size must be a non-negative integer`);
    }
    this.#count = count;
  }

  /** How many members the space creates when the model is created. */
  get initialSize(): number {
    return this.#count;
  }

  populate(): void {
    for (let i = 0; i < this.#count; i++) this.scape.newAgent();
  }

  override removed(agent: A): void {
    this.disconnectAll(agent);
  }

  /**
   * Links `a` to `b` (and `b` to `a` if undirected). Returns false, changing
   * nothing, for a self-link, a dead agent, or an existing link unless the
   * graph has multiple links, where it adds another.
   */
  connect(a: A, b: A): boolean {
    if (a === b || !a.alive || !b.alive) return false;
    if (this.#out.get(a)?.has(b)) {
      if (!this.multipleLinks) return false;
      this.#bump(a, b, 1);
      if (!this.directed) this.#bump(b, a, 1);
      return true;
    }
    this.#enrol(a);
    this.#enrol(b);
    this.#add(a, b);
    if (!this.directed) this.#add(b, a);
    return true;
  }

  /**
   * Removes the link from `a` to `b` (both ways if undirected); with multiple links, one of them.
   * Returns whether one existed.
   */
  disconnect(a: A, b: A): boolean {
    this.#sweep(a);
    this.#sweep(b);
    if (!this.#out.get(a)?.has(b)) return false;
    if ((this.#extra.get(a)?.get(b) ?? 0) > 0) {
      this.#bump(a, b, -1);
      if (!this.directed) this.#bump(b, a, -1);
      return true;
    }
    this.#remove(a, b);
    if (!this.directed) this.#remove(b, a);
    return true;
  }

  /** Whether `a` is linked to `b`. */
  isConnected(a: A, b: A): boolean {
    this.#sweep(a);
    this.#sweep(b);
    return this.#out.get(a)?.has(b) ?? false;
  }

  /**
   * The agents `a` links to, in order of link creation; with multiple links, an
   * agent once for each link, after its first. The array is cached until the
   * links of `a` change, so it must be treated as read-only.
   */
  neighbors(a: A): readonly A[] {
    const cached = this.#cache.get(a);
    if (cached && a.alive && cached.every((other) => other.alive)) return cached;
    this.#sweep(a);
    const fresh: A[] = [];
    const extra = this.#extra.get(a);
    for (const other of this.#out.get(a) ?? []) {
      fresh.push(other);
      for (let i = extra?.get(other) ?? 0; i > 0; i--) fresh.push(other);
    }
    this.#cache.set(a, fresh);
    return fresh;
  }

  /** The agents that link to `a`, in order of link creation. Same as `neighbors` if undirected. */
  inNeighbors(a: A): A[] {
    this.#sweep(a);
    return [...(this.#in.get(a) ?? [])];
  }

  /** The number of links from `a`. For a directed graph this is the out-degree. */
  degree(a: A): number {
    this.#sweep(a);
    let extra = 0;
    for (const n of this.#extra.get(a)?.values() ?? []) extra += n;
    return (this.#out.get(a)?.size ?? 0) + extra;
  }

  /** Every link as `[from, to]`; each undirected link appears once. */
  *edges(): IterableIterator<[A, A]> {
    const finished = new Set<A>();
    for (const from of [...this.#out.keys()]) {
      this.#sweep(from);
      const extra = this.#extra.get(from);
      for (const to of this.#out.get(from) ?? []) {
        if (!this.directed && finished.has(to)) continue;
        for (let i = extra?.get(to) ?? 0; i >= 0; i--) yield [from, to];
      }
      finished.add(from);
    }
  }

  /** The number of links; each undirected link counts once. */
  get edgeCount(): number {
    return [...this.edges()].length;
  }

  /** Removes every link to and from `a`. */
  disconnectAll(a: A): void {
    this.#cache.delete(a);
    for (const b of this.#out.get(a) ?? []) this.#in.get(b)?.delete(a);
    for (const b of this.#in.get(a) ?? []) {
      this.#out.get(b)?.delete(a);
      this.#extra.get(b)?.delete(a);
      this.#cache.delete(b);
    }
    this.#extra.delete(a);
    this.#out.delete(a);
    this.#in.delete(a);
  }

  /** Removes every link. */
  clear(): void {
    this.#extra.clear();
    this.#out.clear();
    this.#in.clear();
    this.#cache.clear();
  }

  /** Agents reachable from `a` in at most `hops` links, in breadth-first order. */
  findWithin(a: A, hops: number, options: FindOptions<A> = {}): A[] {
    const { condition, includeSelf } = options;
    const result: A[] = [];
    if (includeSelf && a.alive && (!condition || condition(a))) result.push(a);
    if (!a.alive) return result;
    const seen = new Set<A>([a]);
    let frontier = [a];
    for (let depth = 0; depth < hops && frontier.length > 0; depth++) {
      const next: A[] = [];
      for (const node of frontier) {
        for (const other of this.neighbors(node)) {
          if (seen.has(other)) continue;
          seen.add(other);
          if (!condition || condition(other)) result.push(other);
          next.push(other);
        }
      }
      frontier = next;
    }
    return result;
  }

  /**
   * The node `from` links to that has the fewest links to `to` (random among
   * equals), as Ascape's `findCellTowardBFS` has it: a node that cannot reach
   * `to` never counts, and the answer is `undefined` if none can.
   */
  override toward(from: A, to: A): A | undefined {
    let best = Infinity;
    let found: A[] = [];
    for (const other of this.neighbors(from)) {
      const d = this.distance(other, to);
      if (d < best) {
        best = d;
        found = [other];
      } else if (d === best && Number.isFinite(d)) {
        found.push(other);
      }
    }
    return found.length === 0 ? undefined : this.random.pick(found);
  }

  /**
   * The node `from` links to that has the most links to `to` (random among
   * equals), as Ascape's `findCellAwayBFS` has it: a node that cannot reach
   * `to` counts as having none, and the node may be no farther than `from`
   * is. `undefined` only if `from` links to nothing.
   */
  override away(from: A, to: A): A | undefined {
    let farthest = 0;
    let found: A[] = [];
    for (const other of this.neighbors(from)) {
      const d = this.distance(other, to);
      const links = Number.isFinite(d) ? d : 0;
      if (links > farthest) {
        farthest = links;
        found = [other];
      } else if (links === farthest) {
        found.push(other);
      }
    }
    return found.length === 0 ? undefined : this.random.pick(found);
  }

  /** The fewest links from `a` to `b`, or `Infinity` if `b` cannot be reached. */
  distance(a: A, b: A): number {
    const path = this.shortestPath(a, b);
    return path ? path.length - 1 : Infinity;
  }

  /** A shortest path from `a` to `b`, including both ends, or `undefined` if there is none. */
  shortestPath(a: A, b: A): A[] | undefined {
    if (!a.alive || !b.alive) return undefined;
    if (a === b) return [a];
    const parent = new Map<A, A>();
    const seen = new Set<A>([a]);
    let frontier = [a];
    while (frontier.length > 0) {
      const next: A[] = [];
      for (const node of frontier) {
        for (const other of this.neighbors(node)) {
          if (seen.has(other)) continue;
          seen.add(other);
          parent.set(other, node);
          if (other === b) {
            const path = [b];
            for (let at = b; at !== a;) {
              at = parent.get(at) as A;
              path.push(at);
            }
            return path.reverse();
          }
          next.push(other);
        }
      }
      frontier = next;
    }
    return undefined;
  }

  /** Makes an agent that lives elsewhere a member of the graph's scape. */
  #enrol(agent: A): void {
    const scape = this.scape;
    if (agent.scape !== (scape as unknown)) scape.add(agent, false);
  }

  #add(from: A, to: A): void {
    this.#cache.delete(from);
    let out = this.#out.get(from);
    if (!out) this.#out.set(from, (out = new Set()));
    out.add(to);
    let incoming = this.#in.get(to);
    if (!incoming) this.#in.set(to, (incoming = new Set()));
    incoming.add(from);
  }

  #remove(from: A, to: A): void {
    this.#cache.delete(from);
    this.#extra.get(from)?.delete(to);
    this.#out.get(from)?.delete(to);
    this.#in.get(to)?.delete(from);
  }

  /** Changes the number of links from `from` to `to` beyond the first. */
  #bump(from: A, to: A, by: number): void {
    this.#cache.delete(from);
    let extra = this.#extra.get(from);
    if (!extra) this.#extra.set(from, (extra = new Map()));
    const n = (extra.get(to) ?? 0) + by;
    if (n > 0) extra.set(to, n);
    else extra.delete(to);
  }

  /** Drops links of `a` itself, and of any dead agent among its neighbors. */
  #sweep(a: A): void {
    if (!a.alive) {
      this.disconnectAll(a);
      return;
    }
    for (const set of [this.#out.get(a), this.#in.get(a)]) {
      if (!set) continue;
      for (const other of [...set]) if (!other.alive) this.disconnectAll(other);
    }
  }
}
