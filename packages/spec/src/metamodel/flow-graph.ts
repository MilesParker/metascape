// SPDX-License-Identifier: EPL-2.0
//
// The structure of the flows of an agent's or style's acts in the mscape model
// (derived from the MetaABM metamodel; see ./types.ts): the graph of acts, the
// order flows run in, and the set each select describes. The interpreter
// (./flows.ts) and generated code compile from this analysis, and editors show
// it, so that what is shown is what runs.
//
// In a model, a select's region (the queries after it, the logic acts joining
// them and the evaluates they read on each candidate) says which agents it
// takes; `regionOf` finds it, as AMF's generators did, and `compileActs`
// (./compile.ts) makes it into the fields of a compiled select, which the
// interpreter and generated code run. In a compiled select everything after it
// comes after the choice, and its `else` after a choice of nothing. An
// aggregate after a select gathers it: what lies between them is worked out on
// each agent the select takes, and the flow goes on from the aggregate, once.
import { coreLibrary } from './core-library';
import {
  coreFunctions,
  TAKE_FUNCTIONS,
  type FunctionImplementation,
  type SpatialTerm,
  type TakeFunction,
} from './functions';
import { actsOf } from './model-index';
import {
  ROOT_ACT_KINDS,
  type Act,
  type ActId,
  type Cardinality,
  type Choice,
  type CompiledAct,
  type CompiledSelect,
  type Library,
  type Term,
  type Value,
} from './types';

/** An act in a flow: as a model has it, or compiled (`compileActs`). */
export type FlowAct = Act | CompiledAct;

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
  /** For a compiled select, the set it describes. */
  readonly selection: FlowSelection | undefined;
  /**
   * In a model's acts: for a select, its region; for a query, logic act or
   * evaluate in a select's region, that region.
   */
  region: FlowRegion | undefined;
  /**
   * For a select that aggregates gather (`gather`): the aggregates over it
   * that its flow reaches first. The flow goes on from them, once, where it
   * reached the select, and not on from the select for each agent it takes.
   */
  gathers: FlowNode[];
  /**
   * For an act between a select and the aggregates that gather it: the select.
   * It is worked out on each agent the select takes, by the aggregates.
   */
  gatheredBy: FlowNode | undefined;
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
   * where it is named. Only a select worked out on each candidate of another
   * select's `where`, or in a derive's value, stands so.
   */
  readonly standing: boolean;
}

/**
 * A select of a model and the acts after it that say which agents it takes,
 * as AMF's generators read them (`inferascape.ext`, `infer.ext`): the queries on
 * the select reached from it through queries alone, a query that is a condition
 * on each candidate only straight from the select (`conditionForState`) or from
 * the evaluates it reads on each candidate, and the logic acts fed only by those.
 * Past the region the flow goes on with the agents taken; a query after it tests
 * the agent taken.
 */
export interface FlowRegion {
  readonly select: FlowNode;
  /** The queries, logic acts and evaluates of the region, the select not included. */
  readonly members: ReadonlySet<FlowNode>;
  /** The evaluates worked out on each candidate, before the queries that read them. */
  readonly candidates: ReadonlySet<FlowNode>;
  /** The queries that say which agents are taken, or that the searching agent may be. */
  readonly takes: ReadonlyMap<TakeFunction, FlowNode>;
  /** The acts of the region (the select included) whose flow leaves it with the agents taken. */
  readonly leaves: readonly FlowNode[];
  /** The acts the flow goes on to with the agents taken. */
  readonly next: readonly FlowNode[];
  /** The `not` after the region: where the flow goes when nothing is found. */
  readonly otherwise: FlowNode | undefined;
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

const TAKES: ReadonlySet<string> = new Set(TAKE_FUNCTIONS);

/** Whether a function is a take: `all`, `nearest`, `minimize`, `maximize`, `draw`, `sample`, `includeSelf`. */
export const isTake = (functionId: string): functionId is TakeFunction => TAKES.has(functionId);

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
export function analyseFlows(acts: Record<ActId, FlowAct> | undefined, termOf: TermOf): FlowGraph {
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
      region: undefined,
      gathers: [],
      gatheredBy: undefined,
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
    if (node.act.cardinality === undefined) regionOf(node, ordered, termOf);
    else (node as { selection: FlowSelection }).selection = selectionOf(node, node.act, termOf);
  }
  return { nodes, ordered };
}

/** Finds a model select's region (see `FlowRegion`) and marks its members. */
function regionOf(select: FlowNode, ordered: readonly FlowNode[], termOf: TermOf): void {
  const on = (node: FlowNode) =>
    'selected' in node.act && node.act.selected === select.id && node.region === undefined;
  const isCondition = (node: FlowNode) =>
    node.act.kind === 'query' &&
    termOf(node.act.function) === undefined &&
    !isTake(node.act.function);
  // The evaluates worked out on each candidate: on the select, fed only by it or by others so,
  // and leading only to others so or to the conditions and takes (`minimize`) that read them.
  const candidates = new Set<FlowNode>();
  const pending = [...select.targets];
  while (pending.length > 0) {
    const node = pending.pop()!;
    if (candidates.has(node) || node.act.kind !== 'evaluate' || !on(node)) continue;
    candidates.add(node);
    pending.push(...node.targets);
  }
  for (let changed = true; changed;) {
    changed = false;
    for (const node of candidates) {
      const fed = node.sources.every((source) => source === select || candidates.has(source));
      const leads =
        node.targets.length > 0 &&
        node.targets.every(
          (target) =>
            candidates.has(target) ||
            (on(target) &&
              target.act.kind === 'query' &&
              termOf(target.act.function) === undefined),
        );
      if (!fed || !leads) {
        candidates.delete(node);
        changed = true;
      }
    }
  }
  const members = new Set<FlowNode>(candidates);
  const within = (node: FlowNode) => node === select || members.has(node);
  for (const node of ordered) {
    if (node.topo <= select.topo || members.has(node) || !on(node)) continue;
    if (node.act.kind === 'query') {
      const fed = isCondition(node)
        ? node.sources.every((source) => source === select || candidates.has(source))
        : node.sources.every(
            (source) =>
              source === select ||
              candidates.has(source) ||
              (members.has(source) && source.act.kind === 'query'),
          );
      if (fed) members.add(node);
    } else if (LOGIC_KINDS.has(node.act.kind) && node.sources.every(within)) {
      members.add(node);
    }
  }
  // A `not` that ends the region, after the select and its spatial terms alone, is where the flow
  // goes when nothing is found (AMF's `ANone` after a select, the `else` of its search).
  const upstream = (node: FlowNode, found = new Set<FlowNode>()): Set<FlowNode> => {
    for (const source of node.sources) {
      if (members.has(source) && !found.has(source)) {
        found.add(source);
        upstream(source, found);
      }
    }
    return found;
  };
  const otherwise = [...members].find(
    (node) =>
      node.act.kind === 'not' &&
      node.targets.every((target) => !members.has(target)) &&
      [...upstream(node)].every(
        (member) =>
          LOGIC_KINDS.has(member.act.kind) || (member.act.kind === 'query' && !isCondition(member)),
      ),
  );
  const leaves: FlowNode[] = [];
  const next = new Set<FlowNode>();
  for (const node of [select, ...members]) {
    if (node === otherwise) continue;
    const out = node.targets.filter((target) => !members.has(target));
    if (out.length === 0) continue;
    leaves.push(node);
    for (const target of out) next.add(target);
  }
  const takes = new Map<TakeFunction, FlowNode>();
  for (const node of members) {
    if (node.act.kind === 'query' && isTake(node.act.function) && !takes.has(node.act.function)) {
      takes.set(node.act.function, node);
    }
  }
  const region: FlowRegion = {
    select,
    members,
    candidates,
    takes,
    leaves,
    next: [...next].sort((a, b) => a.topo - b.topo),
    otherwise,
  };
  select.region = region;
  for (const member of members) member.region = region;
}

function selectionOf(select: FlowNode, act: CompiledSelect, termOf: TermOf): FlowSelection {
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

/**
 * Marks the selects that aggregates gather, and what lies between: from a
 * select, the evaluates its flow reaches, up to the aggregates over it
 * (`isAggregate` says which evaluates are aggregates). A select gathered so
 * has only evaluates after it before its aggregates; anything else after it
 * (the checker reports it) leaves it a select whose flow goes on for each
 * agent it takes.
 */
export function gather(graph: FlowGraph, isAggregate: (node: FlowNode) => boolean): void {
  for (const select of graph.ordered) {
    if (select.act.kind !== 'select') continue;
    const region = new Set<FlowNode>();
    const exits = new Set<FlowNode>();
    let plain = select.otherwise.length > 0;
    const pending = [...select.targets];
    while (pending.length > 0 && !plain) {
      const node = pending.pop()!;
      if (region.has(node) || exits.has(node)) continue;
      if (node.act.kind !== 'evaluate') plain = true;
      else if (node.act.selected === select.id && isAggregate(node)) exits.add(node);
      else {
        region.add(node);
        pending.push(...node.targets);
      }
    }
    if (plain || exits.size === 0) continue;
    select.gathers = [...exits].sort((a, b) => a.topo - b.topo);
    for (const node of region) node.gatheredBy = select;
  }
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
export function selectValues(act: CompiledSelect, path: ValuePath): [Value, ValuePath][] {
  const values: [Value, ValuePath][] = [];
  const { kind, count } = cardinalityOf(act.cardinality ?? 'one');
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
export function valuesWithPaths(act: FlowAct, path: ValuePath): [Value, ValuePath][] {
  const values: [Value, ValuePath][] = [];
  if (act.kind === 'derive' && act.value !== undefined && !('multiValue' in act.value)) {
    values.push([act.value, [...path, 'value']]);
  }
  if (act.kind === 'select' && act.cardinality !== undefined) {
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
export function valuesOf(act: FlowAct): Value[] {
  return valuesWithPaths(act, []).map(([value]) => value);
}

/**
 * The acts an act names: its selection, and the evaluates and selections its
 * values name. What no flow reaches is worked out where it is named.
 */
export function namesOf(act: FlowAct): ActId[] {
  const names = new Set<ActId>();
  if ('selected' in act && act.selected !== undefined) names.add(act.selected);
  for (const value of valuesOf(act)) {
    if ('evaluate' in value) names.add(value.evaluate);
    else if ('attribute' in value && value.selected !== undefined) names.add(value.selected);
  }
  return [...names];
}
