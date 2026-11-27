// SPDX-License-Identifier: EPL-2.0
//
// The structure of the flows of an agent's or style's acts in the mscape model
// (derived from the MetaABM metamodel; see ./types.ts): the graph of acts, the
// order flows run in, the region of each select and the places where a flow
// leaves it. The interpreter (./flows.ts) and generated code compile from this
// analysis, and editors show it, so that what is shown is what runs.
import { coreLibrary } from './core-library';
import { coreFunctions, type FunctionImplementation, type SpatialTerm } from './functions';
import { actsOf } from './model-index';
import { ROOT_ACT_KINDS, type Act, type ActId, type Library } from './types';

/** An act in a flow: any act but a group. */
export type FlowAct = Exclude<Act, { kind: 'group' }>;

export type Role = 'root' | 'select' | 'create' | 'control' | 'statement';

/** How many agents a flow takes from a select's set where it leaves the region. */
export type Cardinality = 'one' | 'all' | 'nearest' | 'minimize' | 'maximize' | 'draw' | 'sample';

export interface FlowNode {
  readonly id: ActId;
  readonly act: FlowAct;
  /** Position in the order the acts are written. */
  readonly order: number;
  readonly role: Role;
  readonly targets: FlowNode[];
  readonly sources: FlowNode[];
  /** Position in the order flows run: upstream first, then the order written. */
  topo: number;
  /** For a select, its region; for a query or logic act in a region, that region. */
  region: FlowRegion | undefined;
}

/**
 * A select and the queries and logic acts attached to it, which together
 * describe a set of agents.
 */
export interface FlowRegion {
  readonly select: FlowNode;
  readonly members: Set<FlowNode>;
  /** Where flows leave the region, upstream first. */
  readonly exits: FlowExit[];
}

/** A place where a flow leaves a select's region, choosing from the set the region describes. */
export interface FlowExit {
  readonly node: FlowNode;
  readonly region: FlowRegion;
  /** The members of the region upstream of the exit, the exit included. */
  readonly upstream: Set<FlowNode>;
  /** The first query upstream of the exit for each spatial term. */
  readonly terms: ReadonlyMap<SpatialTerm, FlowNode>;
  readonly cardinality: Cardinality;
  /** Whether every agent of the set is chosen (`all`), rather than one. */
  readonly every: boolean;
  /**
   * Whether the exit is the select's else: a `none` that negates no query, fed by the select
   * and its spatial terms alone. The flow goes on past it, with the select unbound, when the
   * terms upstream of it find nothing (MetaABM's `ANone` after a select, which the Ascape
   * generator writes as the `else` of `if (found != null)`).
   */
  readonly otherwise: boolean;
}

/** The acts of an agent or style, as a graph. */
export interface FlowGraph {
  /** Every act, by its path. */
  readonly nodes: ReadonlyMap<ActId, FlowNode>;
  /** Every act, in the order flows run: upstream first, then the order written. */
  readonly ordered: readonly FlowNode[];
}

/** The spatial term a query names, if its function is one. */
export type TermOf = (act: FlowAct) => SpatialTerm | undefined;

const ROOT_KINDS: ReadonlySet<string> = new Set(ROOT_ACT_KINDS);
export const LOGIC_KINDS: ReadonlySet<string> = new Set(['all', 'any', 'none']);

export function roleOf(act: FlowAct): Role {
  if (ROOT_KINDS.has(act.kind)) return 'root';
  if (act.kind === 'select') return 'select';
  if (act.kind === 'create') return 'create';
  if (act.kind === 'query' || LOGIC_KINDS.has(act.kind)) return 'control';
  return 'statement';
}

/**
 * Analyses the acts of an agent or style: links them, orders them, and finds
 * the region of each select and its exits. `termOf` says which queries are
 * spatial terms, as the function implementations have it.
 */
export function analyseFlows(acts: Record<ActId, Act> | undefined, termOf: TermOf): FlowGraph {
  const nodes = new Map<ActId, FlowNode>();
  actsOf(acts).forEach(([id, act], order) => {
    nodes.set(id, {
      id,
      act,
      order,
      role: roleOf(act),
      targets: [],
      sources: [],
      topo: 0,
      region: undefined,
    });
  });
  for (const node of nodes.values()) {
    for (const target of node.act.targets ?? []) {
      // A target that is not there (the checker reports it; an abstract type's flow may lead to
      // an act only the types that extend it have) is left out.
      const to = nodes.get(target);
      if (!to) continue;
      node.targets.push(to);
      to.sources.push(node);
    }
  }
  const ordered = topologicalOrder(nodes);
  regions(ordered, termOf);
  for (const node of ordered) {
    const region = node.role === 'select' ? node.region! : undefined;
    if (!region) continue;
    for (const member of [...region.members].sort((a, b) => a.topo - b.topo)) {
      if (member.targets.some((target) => !region.members.has(target))) {
        region.exits.push(exitOf(member, region, termOf));
      }
    }
  }
  return { nodes, ordered };
}

/**
 * Which queries are spatial terms, as the interpreter has it: by the
 * functions of `library` (default: the core library) that have an
 * implementation, from the core functions and then `functions`.
 */
export function termsOf(
  library: Library = coreLibrary,
  functions: Readonly<Record<string, FunctionImplementation>> = {},
): TermOf {
  const implementations = { ...coreFunctions, ...functions };
  const terms = new Map<string, SpatialTerm>();
  const visit = (lib: Library) => {
    for (const id of Object.keys(lib.functions ?? {})) {
      const impl = Object.hasOwn(implementations, id) ? implementations[id] : undefined;
      if (impl?.kind === 'spatial') terms.set(id, impl.term);
    }
    for (const sub of Object.values(lib.subs ?? {})) visit(sub);
  };
  visit(library);
  return (act) => (act.kind === 'query' ? terms.get(act.function) : undefined);
}

/** Upstream first; among acts free to go, the one written first. */
function topologicalOrder(nodes: ReadonlyMap<ActId, FlowNode>): FlowNode[] {
  const remaining = new Map<FlowNode, number>();
  for (const node of nodes.values()) remaining.set(node, node.sources.length);
  const ready = [...nodes.values()].filter((node) => node.sources.length === 0);
  const ordered: FlowNode[] = [];
  while (ready.length > 0) {
    ready.sort((a, b) => a.order - b.order);
    const node = ready.shift()!;
    node.topo = ordered.length;
    ordered.push(node);
    for (const target of node.targets) {
      const left = remaining.get(target)! - 1;
      remaining.set(target, left);
      if (left === 0) ready.push(target);
    }
  }
  return ordered;
}

/**
 * A select's region: the select, the queries reached from it through
 * queries alone (a query that is not spatial only straight from the
 * select), and the logic acts fed only by those. Past a logic act, queries
 * filter what was chosen (R18); so does a query that is not spatial and
 * follows another query, as the generators had it (the Demographic
 * Prisoner's Dilemma tests the strategy of the neighbour chosen).
 */
function regions(ordered: readonly FlowNode[], termOf: TermOf): void {
  for (const select of ordered) {
    if (select.role !== 'select') continue;
    const members = new Set<FlowNode>([select]);
    const region: FlowRegion = { select, members, exits: [] };
    select.region = region;
    for (const node of ordered) {
      if (node.topo <= select.topo || node.role !== 'control') continue;
      const act = node.act as Extract<FlowAct, { selected: ActId }>;
      if (act.selected !== select.id) continue;
      const fed = node.sources.every(
        (source) => source === select || (members.has(source) && source.act.kind === 'query'),
      );
      if (!fed) continue;
      if (act.kind === 'query') {
        const direct = node.sources.every((source) => source === select);
        if (!direct && termOf(act) === undefined) continue;
      }
      members.add(node);
      node.region = region;
    }
  }
}

/** The members of a region upstream of a node, the node included. */
function upstreamOf(node: FlowNode, region: FlowRegion): Set<FlowNode> {
  const found = new Set<FlowNode>();
  const visit = (at: FlowNode) => {
    if (found.has(at) || !region.members.has(at)) return;
    found.add(at);
    for (const source of at.sources) visit(source);
  };
  visit(node);
  return found;
}

function exitOf(node: FlowNode, region: FlowRegion, termOf: TermOf): FlowExit {
  const upstream = upstreamOf(node, region);
  const terms = new Map<SpatialTerm, FlowNode>();
  for (const member of upstream) {
    const term = termOf(member.act);
    if (term !== undefined && !terms.has(term)) terms.set(term, member);
  }
  const cardinality: Cardinality = terms.has('nearest')
    ? 'nearest'
    : terms.has('minimize')
      ? 'minimize'
      : terms.has('maximize')
        ? 'maximize'
        : terms.has('draw')
          ? 'draw'
          : terms.has('sample')
            ? 'sample'
            : terms.has('all')
              ? 'all'
              : 'one';
  const otherwise =
    node.act.kind === 'none' &&
    [...upstream].every(
      (member) => member === node || member === region.select || termOf(member.act) !== undefined,
    );
  return { node, region, upstream, terms, cardinality, every: terms.has('all'), otherwise };
}
