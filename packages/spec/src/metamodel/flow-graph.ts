// SPDX-License-Identifier: EPL-2.0
//
// The structure of the flows of an agent's or style's acts in the mscape model
// (derived from the MetaABM metamodel; see ./types.ts): the graph of acts, the
// order flows run in, and the set each select describes. The interpreter
// (./flows.ts) and generated code compile from this analysis, and editors show
// it, so that what is shown is what runs.
//
// A select says in its own fields which agents it takes (`where`,
// `cardinality`, `by`, `includeSelf`), so the graph's shape carries no meaning
// of its own beyond the order of the flows: everything after a select comes
// after the choice, and its `else` after a choice of nothing.
import { coreLibrary } from './core-library';
import { coreFunctions, type FunctionImplementation, type SpatialTerm } from './functions';
import { actsOf } from './model-index';
import {
  ROOT_ACT_KINDS,
  type Act,
  type ActId,
  type Cardinality,
  type Choice,
  type Library,
  type SelectAct,
  type Term,
  type Value,
} from './types';

/** An act in a flow. */
export type FlowAct = Act;

export type Role = 'root' | 'select' | 'create' | 'control' | 'statement';

/** How many agents of a select's set flow on: its `cardinality`, by kind. */
export type CardinalityKind = 'one' | 'all' | 'draw' | 'sample';

/** Which agent a select of cardinality one takes: its `by`, by kind. */
export type ChoiceKind = 'nearest' | 'minimize' | 'maximize';

export interface FlowNode {
  readonly id: ActId;
  readonly act: FlowAct;
  /** Position in the order the acts are written. */
  readonly order: number;
  readonly role: Role;
  /** The acts the flow goes on to; for a select, once for each agent it takes. */
  readonly targets: FlowNode[];
  /** For a select, the acts of its `else`: where the flow goes when it takes nothing. */
  readonly otherwise: FlowNode[];
  /** The acts whose flow comes here, by `targets` or by `else`. */
  readonly sources: FlowNode[];
  /** Position in the order flows run: upstream first, then the order written. */
  topo: number;
  /** For a select, the set it describes. */
  readonly selection: FlowSelection | undefined;
}

/** A term of a select's `where`, with the spatial term its function is, if it is one. */
export interface FlowTerm {
  readonly term: Term;
  /** Its position in the `where`. */
  readonly index: number;
  readonly spatial: SpatialTerm | undefined;
}

/** The set a select describes, and how many of it flow on. */
export interface FlowSelection {
  readonly select: FlowNode;
  /** The terms of its `where`, in order. */
  readonly terms: readonly FlowTerm[];
  /** The first term for each spatial term. */
  readonly spatial: ReadonlyMap<SpatialTerm, FlowTerm>;
  readonly cardinality: CardinalityKind;
  /** How many `draw` or `sample` takes. */
  readonly count: Value | undefined;
  /** With cardinality one, which agent is taken; without it, one at random. */
  readonly by: ChoiceKind | undefined;
  /** The value `minimize` or `maximize` takes the extreme of. */
  readonly byValue: Value | undefined;
  /** Whether every agent of the set flows on (cardinality `all`). */
  readonly every: boolean;
  readonly includeSelf: boolean;
  /**
   * Whether no flow reaches the select: it stands on its own, and is worked out
   * where it is named (by an aggregate, or by a value read from it).
   */
  readonly standing: boolean;
}

/** The acts of an agent or style, as a graph. */
export interface FlowGraph {
  /** Every act, by its ID. */
  readonly nodes: ReadonlyMap<ActId, FlowNode>;
  /** Every act, in the order flows run: upstream first, then the order written. */
  readonly ordered: readonly FlowNode[];
}

/** The spatial term a function is, if it is one. */
export type TermOf = (functionId: string) => SpatialTerm | undefined;

const ROOT_KINDS: ReadonlySet<string> = new Set(ROOT_ACT_KINDS);
export const LOGIC_KINDS: ReadonlySet<string> = new Set(['and', 'or', 'not']);

export function roleOf(act: FlowAct): Role {
  if (ROOT_KINDS.has(act.kind)) return 'root';
  if (act.kind === 'select') return 'select';
  if (act.kind === 'create') return 'create';
  if (act.kind === 'query' || LOGIC_KINDS.has(act.kind)) return 'control';
  return 'statement';
}

/** The kind of a select's `cardinality`, and the count it names. */
export function cardinalityOf(cardinality: Cardinality): {
  kind: CardinalityKind;
  count: Value | undefined;
} {
  if (typeof cardinality === 'string') return { kind: cardinality, count: undefined };
  if ('draw' in cardinality) return { kind: 'draw', count: cardinality.draw };
  return { kind: 'sample', count: cardinality.sample };
}

/** The kind of a select's `by`, and the value it ranks by. */
export function choiceOf(by: Choice | undefined): {
  kind: ChoiceKind | undefined;
  value: Value | undefined;
} {
  if (by === undefined || typeof by === 'string') return { kind: by, value: undefined };
  if ('minimize' in by) return { kind: 'minimize', value: by.minimize };
  return { kind: 'maximize', value: by.maximize };
}

/**
 * Analyses the acts of an agent or style: links them, orders them, and works
 * out the set each select describes. `termOf` says which functions are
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
      otherwise: [],
      sources: [],
      topo: 0,
      selection: undefined,
    });
  });
  for (const node of nodes.values()) {
    const link = (ids: readonly ActId[] | undefined, into: FlowNode[]) => {
      for (const target of ids ?? []) {
        // A target that is not there (the checker reports it; an abstract type's flow may lead to
        // an act only the types that extend it have) is left out.
        const to = nodes.get(target);
        if (!to) continue;
        into.push(to);
        to.sources.push(node);
      }
    };
    link(node.act.targets, node.targets);
    if (node.act.kind === 'select') link(node.act.else, node.otherwise);
  }
  const ordered = topologicalOrder(nodes);
  for (const node of ordered) {
    if (node.act.kind !== 'select') continue;
    (node as { selection: FlowSelection }).selection = selectionOf(node, node.act, termOf);
  }
  return { nodes, ordered };
}

function selectionOf(select: FlowNode, act: SelectAct, termOf: TermOf): FlowSelection {
  const terms = (act.where ?? []).map((term, index) => ({
    term,
    index,
    spatial: termOf(term.function),
  }));
  const spatial = new Map<SpatialTerm, FlowTerm>();
  for (const term of terms) {
    if (term.spatial !== undefined && !spatial.has(term.spatial)) spatial.set(term.spatial, term);
  }
  // A select read before the checker has seen it may lack its cardinality; it takes one.
  const { kind, count } = cardinalityOf(act.cardinality ?? 'one');
  const by = kind === 'one' ? choiceOf(act.by) : { kind: undefined, value: undefined };
  return {
    select,
    terms,
    spatial,
    cardinality: kind,
    count,
    by: by.kind,
    byValue: by.value,
    every: kind === 'all',
    includeSelf: act.includeSelf === true,
    standing: select.sources.length === 0,
  };
}

/**
 * Which functions are spatial terms, as the interpreter has it: by the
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
  return (functionId) => terms.get(functionId);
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
    for (const target of [...node.targets, ...node.otherwise]) {
      const left = remaining.get(target)! - 1;
      remaining.set(target, left);
      if (left === 0) ready.push(target);
    }
  }
  return ordered;
}

/** A place in an act, from the act: its field names and list positions. */
export type ValuePath = readonly PropertyKey[];

/** The values of a select's cardinality and `by`, with their paths. */
export function selectValues(act: SelectAct, path: ValuePath): [Value, ValuePath][] {
  const values: [Value, ValuePath][] = [];
  const { kind, count } = cardinalityOf((act.cardinality as Cardinality | undefined) ?? 'one');
  if (count) values.push([count, [...path, 'cardinality', kind]]);
  const by = choiceOf(act.by);
  if (by.value) values.push([by.value, [...path, 'by', by.kind!]]);
  return values;
}

/**
 * The values an act reads, with their paths: a set's parameter, a count, the
 * inputs of a query or evaluate, the inputs of a select's terms and the values
 * of its cardinality and `by`, a derive's value, a move's heading and distance.
 */
export function valuesWithPaths(act: Act, path: ValuePath): [Value, ValuePath][] {
  const values: [Value, ValuePath][] = [];
  if (act.kind === 'derive' && !('multiValue' in act.value)) {
    values.push([act.value, [...path, 'value']]);
  }
  if (act.kind === 'select') {
    act.where?.forEach((term, index) => {
      term.inputs?.forEach((input, i) => {
        if (!('multiValue' in input)) values.push([input, [...path, 'where', index, 'inputs', i]]);
      });
    });
    values.push(...selectValues(act, path));
  }
  if (act.kind === 'set') values.push([act.parameter, [...path, 'parameter']]);
  if ((act.kind === 'create' || act.kind === 'load') && act.agentCount) {
    values.push([act.agentCount, [...path, 'agentCount']]);
  }
  if (act.kind === 'move') {
    if (act.heading) values.push([act.heading, [...path, 'heading']]);
    if (act.distance) values.push([act.distance, [...path, 'distance']]);
  }
  if (act.kind === 'query' || act.kind === 'evaluate') {
    act.inputs?.forEach((input, index) => {
      if (!('multiValue' in input)) values.push([input, [...path, 'inputs', index]]);
    });
  }
  return values;
}

/** The values an act reads. */
export function valuesOf(act: Act): Value[] {
  return valuesWithPaths(act, []).map(([value]) => value);
}

/**
 * The acts an act names: its selection, and the evaluates and selections its
 * values name. What no flow reaches is worked out where it is named.
 */
export function namesOf(act: Act): ActId[] {
  const names = new Set<ActId>();
  if ('selected' in act && act.selected !== undefined) names.add(act.selected);
  for (const value of valuesOf(act)) {
    if ('evaluate' in value) names.add(value.evaluate);
    else if ('attribute' in value && value.selected !== undefined) names.add(value.selected);
  }
  return [...names];
}
