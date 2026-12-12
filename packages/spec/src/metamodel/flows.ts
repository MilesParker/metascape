// SPDX-License-Identifier: EPL-2.0
//
// Compiles the acts of an agent or style in the mscape model
// (derived from the MetaABM metamodel; see ./types.ts) into closures, once.
//
// Acts are a dataflow language (docs/metamodel-review.md, "Execution
// semantics"). What flows along an edge is an agent with the context of its
// path: here a Frame, which binds each selection made upstream to the agent it
// chose and keeps the values of evaluates. The closures run a flow depth
// first, in the order of the acts, as MetaABM's generators did:
//
// - A root act starts a flow with a frame binding it to the acting agent.
// - A select works out the set its `where` describes, takes from it as its
//   `take` says, and binds itself to each agent taken, in a frame of its own,
//   for the acts after it; when it takes nothing, the flow goes on to its
//   `else`, the select bound to nothing.
// - Queries and logic acts are predicates on frames. Where one has acts after
//   it that are not queries or logic acts (a gate), the flow goes through it
//   when the predicate holds. A gate is decided once, when the flow reaches the
//   last of the acts that feed it, so that every selection it depends on is
//   bound.
// - Every other act fires once for each frame that reaches it.
// - An aggregate after a select gathers it: the select does not go on for
//   each agent it takes; the aggregates search it, work out what lies between
//   on each agent taken, reduce it, and the flow goes on from them, once.
// - An evaluate the flow has reached is remembered on its path; one named
//   that the flow has not reached is worked out where it is named. What no
//   flow reaches (an evaluate or select worked out on each candidate of a
//   select's `where`, or in a derive's value) is worked out so, and a select
//   standing so on the first agent it takes.
import {
  CellOccupant,
  HostCell,
  LocatedAgent,
  type Agent,
  type Cell,
  type Random,
  type Scape,
} from '@metascape/engine';
import {
  combineTypes,
  compileCall,
  coreFunctions,
  elementType,
  isVectorType,
  LAZY_FUNCTIONS,
  resultType,
  StyleAccumulator,
  type AggregateRows,
  type Argument,
  type Call,
  type CallInfo,
  type Datum,
  type FunctionImplementation,
  type InputInfo,
  type SpatialTerm,
  type ValueType,
  Vector2D,
} from './functions';
import { compileActs } from './compile';
import {
  analyseFlows,
  gather,
  LOGIC_KINDS,
  type CardinalityKind,
  type ChoiceKind,
  type FlowAct,
  type FlowNode,
  type FlowSelection,
  type FlowTerm,
  type Role,
} from './flow-graph';
import { createMethod, type MethodFunction, type MethodRunner } from './method';
import {
  type AgentInfo,
  type ModelIndex,
  type OwnerInfo,
  type ScapeInfo,
  type SpaceInfo,
} from './model-index';
import {
  ContinuousInstance,
  enclosing,
  GridInstance,
  hasSites,
  InterpAgent,
  instancesOf,
  isHolder,
  NetworkInstance,
  NoAgentTaken,
  type Holder,
  type RunState,
  type SiteSpace,
  type SpaceInstance,
} from './runtime';
import {
  type Act,
  type CauseAct,
  type ActId,
  type Constant,
  type Input,
  type LibraryFunction,
  type CompiledSelect,
  type Value,
} from './types';

/** A function of the library, with its implementation. */
export interface FunctionEntry {
  readonly fn: LibraryFunction;
  readonly impl: FunctionImplementation;
  /** What an aggregate is given a vector: the library function's `ofVector`, with its implementation. */
  readonly ofVector?: FunctionEntry | undefined;
  /** What the function is given a 2D vector: the library function's `ofVector2D`, with its implementation. */
  readonly ofVector2D?: FunctionEntry | undefined;
}

/** A selection bound to an agent, with what its path has computed. */
export class Frame {
  #memo: Map<string, Datum | undefined> | undefined;

  constructor(
    readonly state: RunState,
    readonly parent: Frame | undefined,
    /** The select-like act this frame binds. */
    readonly select: ActId,
    readonly agent: Agent,
    /** The random stream of the acting agent. */
    readonly random: Random,
  ) {}

  #choices: Map<ActId, readonly Agent[]> | undefined;

  /** The agents a select that stands on its own took where it was named on this path. */
  recallChoice(select: ActId): readonly Agent[] | undefined {
    return this.#choices?.get(select) ?? this.parent?.recallChoice(select);
  }

  rememberChoice(select: ActId, agents: readonly Agent[]): void {
    (this.#choices ??= new Map()).set(select, agents);
  }

  find(select: ActId): Frame | undefined {
    return this.select === select ? this : this.parent?.find(select);
  }

  /** The agent a selection is bound to. */
  agentOf(select: ActId): Agent {
    const frame = this.find(select);
    if (!frame) throw new Error(`Internal error: \`${select}\` is not bound on this path`);
    return frame.agent;
  }

  /** The bottom frame: the root act's. */
  get root(): Frame {
    return this.parent ? this.parent.root : this;
  }

  /** A value remembered on this frame itself. */
  own(key: string): { value: Datum | undefined } | undefined {
    return this.#memo?.has(key) ? { value: this.#memo.get(key) } : undefined;
  }

  /** The same bindings on a frame of their own: what one arrival at a set of gates decides on. */
  arrival(): Frame {
    return new Frame(this.state, this, this.select, this.agent, this.random);
  }

  /** A value remembered on this path. */
  recall(key: string): { value: Datum | undefined } | undefined {
    return this.own(key) ?? this.parent?.recall(key);
  }

  remember(key: string, value: Datum | undefined): void {
    (this.#memo ??= new Map()).set(key, value);
  }
}

/** What a flow goes on to from an act: an act to fire, or a gate and the acts after it. */
export type Unit =
  | { readonly kind: 'fire'; readonly topo: number; readonly target: Node }
  | {
      readonly kind: 'gate';
      readonly topo: number;
      /** The query or logic act decided, on a frame of its own for each arrival. */
      readonly gate: Node;
      /** The acts after the gate, upstream first. */
      readonly after: readonly Node[];
      readonly predicate: (frame: Frame) => boolean;
    };

/** An act of the flow graph (./flow-graph.ts), compiled. */
export interface Node extends FlowNode {
  readonly targets: Node[];
  readonly otherwise: Node[];
  readonly sources: Node[];
  readonly selection: Selection | undefined;
  /** What the flow goes on to from this act: for a select, from each agent it takes. */
  units: Unit[];
  /** For a select, what the flow goes on to when it takes nothing (its `else`). */
  elseUnits: Unit[];
  /** Fires the act on a frame: statements, selects and creates. */
  fire: (frame: Frame) => void;
}

export type { CardinalityKind, ChoiceKind, Role };

/** Where the candidates of a selection come from: around the origin by a spatial term, else the whole population. */
export type Generator = 'here' | 'neighbor' | 'sight' | 'within' | 'extents' | 'population';

/** The set a select describes, compiled: where its candidates come from, how they are tested and how many are taken. */
export interface Selection extends FlowSelection {
  readonly select: Node;
  /** Whether a term places the search around the origin, so that the origin is left out. */
  readonly locating: boolean;
  readonly here: boolean;
  /** The agent type chosen from, if the select names one. */
  readonly type: AgentInfo | undefined;
  readonly generator: Generator;
  /** The radius of `within`, or the range of `lineOfSight`, when it does not depend on the candidate. */
  readonly radius: Input | undefined;
  readonly sight: Input | undefined;
  /**
   * The coordinates of `location2D`, when they are plain values that do not
   * depend on the candidate: the cell of a grid there is found directly
   * rather than by testing every cell.
   */
  readonly at: readonly [Input, Input] | undefined;
  /** The distances along X and Y of `withinExtents`, when they do not depend on the candidate. */
  readonly extents: readonly [Input, Input] | undefined;
  /**
   * The terms of the `where`, in order, and for each spatial one whether the
   * generator's search on a grid already ensures it.
   */
  readonly tests: readonly { readonly term: FlowTerm; readonly implied: boolean }[];
  /** The value `minimize` or `maximize` takes the extreme of. */
  readonly score: Value | undefined;
  /** How many agents `draw` or `sample` takes: worked out on the frame of the selection, not of a candidate. */
  readonly count: Value | undefined;
  /**
   * Whether the choice is the nearest of a population: on a grid, the cells
   * are then searched outward from the origin by rank (see {@link nearestCells}).
   */
  readonly ranked: boolean;
  /** The agents the select takes, made from a frame on which its own selection is bound. */
  choose: (frame: Frame) => Agent[];
}

/** A predicate on a candidate of a selection. */
type CandidatePredicate = (candidate: Agent, env: Env) => boolean;

/** A value read on a frame, with its type. */
interface Getter {
  readonly type: ValueType;
  readonly info: InputInfo;
  get(frame: Frame): Argument;
}

/** Spatial terms that constrain where to look: a select's set holds only what meets them. */
const FILTER_TERMS: ReadonlySet<SpatialTerm> = new Set([
  'neighbor',
  'within',
  'withinExtents',
  'lineOfSight',
  'here',
  'available',
  'location2D',
]);
/**
 * Spatial terms that place the search around the origin, so that the origin
 * itself is left out unless `includeSelf`; and so do the takes that rank by it.
 */
const LOCATING_TERMS: ReadonlySet<SpatialTerm> = new Set([
  'neighbor',
  'within',
  'withinExtents',
  'lineOfSight',
  'here',
]);

const num = (value: Argument | undefined): number => {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  throw new TypeError(`Expected a number, found ${JSON.stringify(value)}`);
};

function literalType(value: Datum): ValueType {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'string') return 'symbol';
  return Number.isInteger(value) ? 'integer' : 'real';
}

/**
 * The types of a sink's inputs, a numeric constant (`unit`, `zero`) taking
 * the type of the numbers beside it: real if any is real, else integer if any
 * is an integer.
 */
function withConstants(inputs: readonly Input[], types: readonly ValueType[]): ValueType[] {
  const others = types.filter((_, i) => !('constant' in (inputs[i] ?? {}))).map(elementType);
  const fitted: ValueType = others.includes('real')
    ? 'real'
    : others.includes('integer')
      ? 'integer'
      : 'numeric';
  return types.map((type, i) =>
    'constant' in (inputs[i] ?? {}) && type === 'numeric' ? fitted : type,
  );
}

function describe(agent: Agent): string {
  if (isHolder(agent)) return `${agent.info.label} ${agent.id}`;
  return agent instanceof HostCell ? `the cell at (${agent.x}, ${agent.y})` : `agent ${agent.id}`;
}

/** The holder of an attribute, from an agent bound in a flow: the agent itself, or the scape or space around it. */
export function holderFor(bound: Agent, owner: OwnerInfo, state: RunState): Holder {
  if (owner.kind === 'space') {
    const space = enclosing(bound, owner.context, state)?.spaces.get(owner.id);
    if (space) return space;
  } else if (owner.kind === 'scape') {
    // Every agent of the model is inside the one instance of the root scape.
    if (owner === state.index.root && (bound as Partial<Holder>).info !== undefined) {
      return state.scape;
    }
    const scape = enclosing(bound, owner as ScapeInfo, state);
    if (scape) return scape;
  } else if (isHolder(bound) && bound.info === owner) {
    return bound;
  }
  throw new Error(`${describe(bound)} has no \`${owner.id}\` attributes`);
}

/** The instance of a space around an agent. */
export function spaceAround(
  bound: Agent,
  space: SpaceInfo,
  state: RunState,
): SpaceInstance | undefined {
  return enclosing(bound, space.context, state)?.spaces.get(space.id);
}

/**
 * The agent a selection searches from: the agent it is bound to, or, when it
 * selects agents of a scape type that encloses that agent, the enclosing one,
 * as AMF's generator did (`locationAgent`). An individual of a city searching
 * the regional map for cities searches from its own city.
 */
export function searchOrigin(bound: Agent, type: AgentInfo | undefined, state: RunState): Agent {
  if (type?.kind !== 'scape') return bound;
  return enclosing(bound, type as ScapeInfo, state) ?? bound;
}

/** Where an agent is in a space: its cell in a grid, or itself. */
export function locate(space: SpaceInstance | undefined, agent: Agent): Agent | undefined {
  if (hasSites(space)) return space.location(agent);
  return agent;
}

/** How many nodes the agent's node links to in a network; 0 in any other space. */
export function linksOf(space: SpaceInstance | undefined, agent: Agent): number {
  if (!(space instanceof NetworkInstance)) return 0;
  const at = locate(space, agent) ?? agent;
  return space.graph.degree(at);
}

/** The cells next to a cell of a space of sites: by its neighbourhood on a grid, along its links in a network. */
function cellsNextTo(space: SiteSpace, cell: Cell): readonly Cell[] {
  return space instanceof GridInstance
    ? space.grid.neighbors(cell)
    : (space.graph.neighbors(cell) as readonly Cell[]);
}

/** The candidates of one selection: the frame it is made in, its origin and its space. */
export class Env {
  readonly #frames = new Map<Agent, Frame>();
  readonly originLocation: Agent | undefined;

  constructor(
    readonly frame: Frame,
    readonly select: ActId,
    /** The agent the selection searches from: the one bound by the select's own selection. */
    readonly origin: Agent | undefined,
    readonly space: SpaceInstance | undefined,
    readonly includeSelf: boolean,
  ) {
    this.originLocation = origin && locate(space, origin);
  }

  /** A frame binding the selection to a candidate. */
  frameFor(candidate: Agent): Frame {
    let frame = this.#frames.get(candidate);
    if (!frame) {
      frame = new Frame(this.frame.state, this.frame, this.select, candidate, this.frame.random);
      this.#frames.set(candidate, frame);
    }
    return frame;
  }

  isNeighbor(candidate: Agent): boolean {
    return isNeighbor(this.space, this.origin, this.originLocation, this.includeSelf, candidate);
  }

  isWithin(candidate: Agent, distance: number): boolean {
    return isWithin(this.space, this.origin, candidate, distance);
  }

  isInExtents(candidate: Agent, dx: number, dy: number): boolean {
    return isInExtents(this.space, this.origin, candidate, dx, dy);
  }

  isInLine(candidate: Agent, distance: number): boolean {
    return isInLine(
      this.space,
      this.origin,
      this.originLocation,
      this.includeSelf,
      candidate,
      distance,
    );
  }

  isHere(candidate: Agent): boolean {
    return isHere(this.space, this.origin, this.originLocation, candidate);
  }

  isAvailable(candidate: Agent): boolean {
    return isAvailable(candidate);
  }

  isAt(candidate: Agent, x: number, y: number): boolean {
    return isAt(this.space, candidate, x, y);
  }
}

// The spatial terms as tests of a candidate, from an origin in a space. `from`
// is where the origin is in the space (its cell in a grid).

export function isNeighbor(
  space: SpaceInstance | undefined,
  origin: Agent | undefined,
  from: Agent | undefined,
  includeSelf: boolean,
  candidate: Agent,
): boolean {
  if (!space || !origin) return false;
  if (hasSites(space)) {
    const at = space.location(candidate);
    if (!from || !at) return false;
    if (includeSelf && at === from) return true;
    return cellsNextTo(space, from as Cell).includes(at);
  }
  if (space instanceof NetworkInstance) {
    if (includeSelf && candidate === origin) return true;
    return space.graph.neighbors(origin).includes(candidate);
  }
  return isWithin(space, origin, candidate, 1);
}

export function isWithin(
  space: SpaceInstance | undefined,
  origin: Agent | undefined,
  candidate: Agent,
  distance: number,
): boolean {
  if (!space || !origin) return false;
  const d = space.distance(origin, candidate);
  return d !== undefined && d <= distance;
}

/**
 * Whether a candidate is within the extents of `withinExtents` along each dimension from the
 * origin, in a grid or a continuous space; nowhere else.
 */
export function isInExtents(
  space: SpaceInstance | undefined,
  origin: Agent | undefined,
  candidate: Agent,
  dx: number,
  dy: number,
): boolean {
  if (!origin) return false;
  if (space instanceof GridInstance || space instanceof ContinuousInstance) {
    return space.inExtents(origin, candidate, dx, dy);
  }
  return false;
}

/** Whether a candidate is in sight along a direction of the grid's neighbourhood; elsewhere, within. */
export function isInLine(
  space: SpaceInstance | undefined,
  origin: Agent | undefined,
  from: Agent | undefined,
  includeSelf: boolean,
  candidate: Agent,
  distance: number,
): boolean {
  if (!space || !origin) return false;
  if (!(space instanceof GridInstance)) return isWithin(space, origin, candidate, distance);
  const at = space.location(candidate);
  if (!from || !at) return false;
  return at === from ? includeSelf : space.grid.rays(from as Cell, distance).includes(at);
}

export function isHere(
  space: SpaceInstance | undefined,
  origin: Agent | undefined,
  from: Agent | undefined,
  candidate: Agent,
): boolean {
  if (!space || !origin) return false;
  if (hasSites(space)) {
    const at = space.location(candidate);
    return at !== undefined && at === from;
  }
  if (space instanceof NetworkInstance) return candidate === origin;
  return space.distance(origin, candidate) === 0;
}

export function isAvailable(candidate: Agent): boolean {
  if (!(candidate instanceof HostCell)) return true;
  return candidate.isAvailable || candidate.scape.space.multiOccupancy;
}

export function isAt(
  space: SpaceInstance | undefined,
  candidate: Agent,
  x: number,
  y: number,
): boolean {
  const at = locate(space, candidate);
  return at instanceof LocatedAgent && at.x === x && at.y === y;
}

/** The members of an agent type's populations that an agent can see. */
export function populationOf(type: AgentInfo, near: Agent, state: RunState): readonly Agent[] {
  if (!type.context) return [state.scape];
  const instances = instancesOf(near, type.context, state);
  if (instances.length === 1 && type.fills.length === 0) {
    // One population: its members as they are (the caller only reads them).
    return instances[0]!.populations.get(type.id)?.members ?? [];
  }
  const found: Agent[] = [];
  for (const scape of instances) {
    if (type.fills.length > 0) {
      for (const space of type.fills) {
        const grid = scape.spaces.get(space.id);
        if (hasSites(grid)) found.push(...(grid.scape.members as readonly Agent[]));
      }
    } else {
      found.push(...(scape.populations.get(type.id)?.members ?? []));
    }
  }
  return found;
}

/**
 * Whether a selection's nearest choice searches a grid outward from the
 * origin, rank by rank, rather than testing every cell: when it chooses the
 * nearest of a grid's cells and the origin is on the grid.
 */
export function searchesRanks(
  selection: Selection,
  space: SpaceInstance | undefined,
  from: Agent | undefined,
): space is GridInstance {
  return (
    selection.ranked &&
    from !== undefined &&
    space instanceof GridInstance &&
    (!selection.type || space.info.fill === selection.type) &&
    space.ranks !== undefined
  );
}

/**
 * The cells of the nearest rank around `from` that pass `test`, in the
 * population's order; none if no cell passes. Every cell nearer than these
 * fails the test and every cell farther is not tested, so for tests that
 * draw nothing and change nothing, these are exactly the cells a scan of the
 * whole population would find nearest, in the order it would find them.
 */
export function nearestCells(
  space: GridInstance,
  from: Agent,
  test: (cell: Agent) => boolean,
): Agent[] {
  const ranks = space.ranks!;
  const grid = space.grid;
  const origin = from as Cell;
  const width = grid.width;
  for (let r = 0; r < ranks.ranks.length; r++) {
    const matches = ranks.matchesInRank(grid, origin, test, r);
    if (matches.length === 0) continue;
    if (matches.length > 1) matches.sort((a, b) => a.y * width + a.x - (b.y * width + b.x));
    return matches;
  }
  return [];
}

/** `count` draws from `found` at random, with replacement: an agent drawn twice is there twice. */
export function drawFrom(found: readonly Agent[], count: number, random: Random): Agent[] {
  const drawn: Agent[] = [];
  if (found.length === 0) return drawn;
  for (let i = 0; i < count; i++) drawn.push(random.pick(found));
  return drawn;
}

/**
 * `count` different agents of `found` at random, without replacement, in the order chosen: all
 * of them if there are no more. A partial Fisher-Yates shuffle of a copy.
 */
export function sampleFrom(found: readonly Agent[], count: number, random: Random): Agent[] {
  const pool = [...found];
  const n = Math.max(0, Math.min(count, pool.length));
  for (let i = 0; i < n; i++) {
    const j = random.int(i, pool.length);
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, n);
}

/** Whether a selection's candidates come from a search around the origin on a grid. */
export function searchesGrid(
  selection: Selection,
  space: SpaceInstance | undefined,
  origin: Agent | undefined,
  from: Agent | undefined,
): boolean {
  return (
    selection.generator !== 'population' &&
    origin !== undefined &&
    from !== undefined &&
    hasSites(space)
  );
}

/**
 * The candidates of a selection, before its tests: around the origin by the
 * selection's generator, else the whole population of the agent type. The
 * radius and range are worked out only where the search needs them.
 */
export function candidatesOf(
  selection: Selection,
  space: SpaceInstance | undefined,
  origin: Agent | undefined,
  from: Agent | undefined,
  root: Agent,
  state: RunState,
  radius: (() => number) | undefined,
  sight: (() => number) | undefined,
  at?: () => readonly [number, number],
  extents?: () => readonly [number, number],
): readonly Agent[] {
  const { type, generator, includeSelf } = selection;
  const cellsWanted = hasSites(space) && (!type || space.info.fill === type);
  const ofType = (agents: readonly Agent[]) =>
    type ? agents.filter((agent) => (agent as Partial<Holder>).info === type) : agents;
  /** The occupants of cells, of the type if one is named. */
  const occupants = (cells: readonly Cell[]) => {
    const found: Agent[] = [];
    for (const at of cells) {
      if (!(at instanceof HostCell)) continue;
      for (const occupant of at.occupants) {
        if (!type || (occupant as Partial<Holder>).info === type) found.push(occupant);
      }
    }
    return found;
  };
  if (generator === 'population' || !origin) {
    if (cellsWanted && at && space instanceof GridInstance) {
      // Only the cell at the coordinates can pass `location2D`, which is still tested.
      const [x, y] = at();
      const cell = space.grid.at(x, y);
      return cell ? [cell] : [];
    }
    if (cellsWanted) return (space as SiteSpace).scape.members as readonly Agent[];
    return type ? populationOf(type, origin ?? root, state) : [];
  }
  if (hasSites(space)) {
    if (!from) return [];
    const cell = from as Cell;
    let cells: readonly Cell[];
    if (generator === 'here') cells = [cell];
    else if (generator === 'neighbor') {
      const around = cellsNextTo(space, cell);
      cells = includeSelf ? [...around, cell] : around;
    } else if (generator === 'extents') {
      if (!(space instanceof GridInstance)) return [];
      const [dx, dy] = extents!();
      cells = space.extents(cell, dx, dy);
      if (!includeSelf) cells = cells.filter((at) => at !== cell);
    } else if (generator === 'sight' && space instanceof GridInstance) {
      const seen = space.grid.rays(cell, sight!());
      cells = includeSelf ? [cell, ...seen] : seen;
    } else {
      // A network has no lines of sight: it sees as far as it is within.
      cells = space.within(cell, (generator === 'sight' ? sight : radius)!());
    }
    if (cellsWanted) return cells;
    return occupants(cells);
  }
  if (space instanceof NetworkInstance) {
    let nodes: readonly Agent[];
    if (generator === 'here') nodes = [origin];
    else if (generator === 'neighbor') {
      nodes = includeSelf
        ? [...space.graph.neighbors(origin), origin]
        : space.graph.neighbors(origin);
    } else {
      nodes = space.graph.findWithin(origin, (sight ?? radius)!(), { includeSelf });
    }
    return ofType(nodes);
  }
  return type ? populationOf(type, origin, state) : [];
}

/** The compiled acts of an agent or of one of its styles. */
export class Behaviour {
  /** The rule, schedule and diffuse acts, in the order written. */
  readonly rules: { readonly id: ActId; readonly act: FlowAct }[] = [];
  readonly initializers: { readonly id: ActId; readonly act: FlowAct }[] = [];
  readonly builds: { readonly id: ActId; readonly act: FlowAct }[] = [];
  /** The watch acts of each attribute, by attribute reference. */
  readonly watches = new Map<string, ActId[]>();
  /** The derive act of each derived attribute, by attribute reference. */
  readonly derives = new Map<string, ActId>();
  readonly #nodes = new Map<ActId, Node>();

  constructor(
    readonly index: ModelIndex,
    /** The agent whose acts these are (for a style, the styled agent). */
    readonly owner: AgentInfo,
    group: Record<ActId, Act> | undefined,
    readonly functions: ReadonlyMap<string, FunctionEntry>,
    /** The constants of the function library, by ID. */
    readonly constants: ReadonlyMap<string, Constant> = new Map(),
    /** The implementations of the method acts, by act ID. A method without one does nothing. */
    readonly methods: ReadonlyMap<ActId, MethodFunction> = new Map(),
  ) {
    const termOf = (id: string) => this.#termOfFunction(id);
    const graph = analyseFlows(compileActs(group, termOf).acts, termOf);
    for (const node of graph.nodes.values()) {
      const compiled = Object.assign(node, {
        units: [] as Unit[],
        elseUnits: [] as Unit[],
        fire: () => {},
      });
      this.#nodes.set(node.id, compiled as unknown as Node);
    }
    gather(graph, (node) => this.isAggregate(node as Node));
    const ordered = graph.ordered as readonly Node[];
    this.#compileNodes(ordered);
    this.#wireUnits(ordered);

    for (const node of ordered) {
      const act = node.act;
      switch (act.kind) {
        case 'rule':
        case 'schedule':
        case 'diffuse':
          this.rules.push({ id: node.id, act });
          break;
        case 'initialize':
          this.initializers.push({ id: node.id, act });
          break;
        case 'build':
          this.builds.push({ id: node.id, act });
          break;
        case 'watch':
          this.#listFor(this.watches, act.attribute).push(node.id);
          break;
        case 'derive':
          this.derives.set(act.attribute, node.id);
          break;
        default:
          break;
      }
    }
    // Rules run in the order the acts are written (R14), not the order flows run.
    for (const list of [this.rules, this.initializers, this.builds]) {
      list.sort((a, b) => this.#nodes.get(a.id)!.order - this.#nodes.get(b.id)!.order);
    }
  }

  /**
   * Root acts whose flows run as generated code (docs/codegen.md), by ID;
   * the others are interpreted.
   */
  readonly generated = new Map<ActId, (agent: Agent, state: RunState) => void>();
  /** The derives whose values are worked out by generated code, by ID. */
  readonly generatedDerives = new Map<
    ActId,
    (agent: Agent, state: RunState) => Datum | undefined
  >();
  /** Why root acts that were to be generated are interpreted instead, by ID. */
  readonly interpretedBecause = new Map<ActId, string>();

  /** Every act, by its ID. */
  get nodes(): ReadonlyMap<ActId, Node> {
    return this.#nodes;
  }

  /**
   * The acts a cause's result is among: those of the agent type its selection
   * takes (MetaABM's ACause), which are these when that is the owner's type.
   */
  causeBehaviour(act: CauseAct): Behaviour {
    const from = this.#nodes.get(act.selected)?.act;
    let ref: string | undefined;
    if (from?.kind === 'select') {
      const space = from.space === undefined ? undefined : this.index.owners.get(from.space);
      ref = from.agent ?? (space?.kind === 'space' ? space.fill?.path : undefined);
    } else if (from?.kind === 'create' || from?.kind === 'load') ref = from.agent;
    if (ref === undefined || ref === this.owner.path) return this;
    const owner = this.index.owners.get(ref);
    const behaviour = owner?.kind === 'space' ? undefined : owner?.behaviour;
    if (!behaviour) throw new Error(`Internal error: no acts of \`${ref}\``);
    return behaviour;
  }

  /** Runs the flow of a root act for an agent. */
  run(rootId: ActId, agent: Agent, state: RunState): void {
    const generated = this.generated.get(rootId);
    if (generated) {
      generated(agent, state);
      return;
    }
    const node = this.#nodes.get(rootId);
    if (!node) throw new Error(`Internal error: no act \`${rootId}\``);
    const frame = new Frame(state, undefined, rootId, agent, agent.random);
    runUnits(node.units, frame);
  }

  /** Works out a derive act's value for an agent. */
  derive(rootId: ActId, agent: Agent, state: RunState): Datum | undefined {
    try {
      const generated = this.generatedDerives.get(rootId);
      if (generated) return generated(agent, state);
      const node = this.#nodes.get(rootId);
      if (node?.act.kind !== 'derive') throw new Error(`Internal error: no derive \`${rootId}\``);
      const frame = new Frame(state, undefined, rootId, agent, agent.random);
      const value = node.act.value;
      if (value === undefined) throw new Error(`Internal error: derive \`${rootId}\` not compiled`);
      return this.#input(value, rootId).get(frame) as Datum | undefined;
    } catch (error) {
      if (error instanceof NoAgentTaken) return undefined;
      throw error;
    }
  }

  /** Works out how an agent looks, from this style's rules. */
  style(agent: Agent, state: RunState): StyleAccumulator {
    const outer = state.style;
    const style = new StyleAccumulator();
    state.style = style;
    try {
      for (const rule of this.rules) this.run(rule.id, agent, state);
    } finally {
      state.style = outer;
    }
    return style;
  }

  /** The space a leave act's selection is made in. */
  leaveSpace(node: Node): SpaceInfo | undefined {
    const act = node.act as Extract<FlowAct, { kind: 'leave' }>;
    const selection = this.#nodes.get(act.selected)!.act;
    const spaceId = 'space' in selection ? selection.space : undefined;
    return spaceId ? (this.index.owners.get(spaceId) as SpaceInfo) : undefined;
  }

  readonly #methodRunners = new Map<Node, MethodRunner | undefined>();

  /** What runs a method act; undefined if it has no implementation. */
  methodRunner(node: Node): MethodRunner | undefined {
    if (!this.#methodRunners.has(node)) {
      const implementation = this.methods.get(node.id);
      this.#methodRunners.set(node, implementation && createMethod(implementation, node.id));
    }
    return this.#methodRunners.get(node);
  }

  #listFor(map: Map<string, ActId[]>, key: string): ActId[] {
    let list = map.get(key);
    if (!list) map.set(key, (list = []));
    return list;
  }

  // ─────────────────────────────── Graph ───────────────────────────────

  /** The spatial term a function is, if it is one. */
  termOfFunction(id: string): SpatialTerm | undefined {
    return this.#termOfFunction(id);
  }

  #termOfFunction(id: string): SpatialTerm | undefined {
    const impl = this.functions.get(id)?.impl;
    return impl?.kind === 'spatial' ? impl.term : undefined;
  }

  /** Whether an evaluate's function is an aggregate, for the type of its input. */
  isAggregate(node: Node): boolean {
    return (
      node.act.kind === 'evaluate' &&
      this.entryOf(node.act.function, node.act.inputs ?? [])?.impl.kind === 'aggregate'
    );
  }

  /**
   * The function a call names, for the type of its input: an aggregate given
   * a vector is what its `ofVector` says (`sum` of a vector adds its items).
   */
  entryOf(functionId: string, inputs: readonly Input[]): FunctionEntry | undefined {
    const entry = this.functions.get(functionId);
    const first = inputs[0];
    if (entry === undefined || first === undefined) return entry;
    if (entry.ofVector === undefined && entry.ofVector2D === undefined) return entry;
    if ('multiValue' in first) return entry.ofVector ?? entry;
    const type = this.#valueType(first);
    if (entry.ofVector2D !== undefined && type === 'vector2D') return entry.ofVector2D;
    return entry.ofVector !== undefined && isVectorType(type) ? entry.ofVector : entry;
  }

  /**
   * The select a selection stands for, when it is a select no flow reaches:
   * one worked out where it is named.
   */
  standing(id: ActId): Node | undefined {
    const node = this.#nodes.get(id);
    return node?.selection?.standing ? node : undefined;
  }

  // ─────────────────────────────── Values ───────────────────────────────

  #typeOfEvaluate(node: Node, seen = new Set<Node>()): ValueType {
    const act = node.act;
    if (act.kind !== 'evaluate' || seen.has(node)) return 'generic';
    seen.add(node);
    const entry = this.entryOf(act.function, act.inputs ?? []);
    if (!entry) return 'generic';
    const types = withConstants(
      act.inputs ?? [],
      (act.inputs ?? []).map((input) =>
        'multiValue' in input
          ? combineTypes(input.multiValue.map((ref) => this.index.attribute(ref).type))
          : this.#valueType(input, seen),
      ),
    );
    if (act.function === 'randomState') return types[0] ?? 'generic';
    if (act.function === 'locationX' || act.function === 'locationY') {
      return this.#inContinuousSpace(act.selected) ? 'real' : resultType(entry.fn, types);
    }
    return resultType(entry.fn, types);
  }

  /** Whether the space an act's selection is in is continuous, where a place is a real number and not a cell's column or row. */
  #inContinuousSpace(selected: ActId): boolean {
    const selection = this.#nodes.get(selected)?.act;
    const space = selection && 'space' in selection ? selection.space : undefined;
    const owner = space !== undefined ? this.index.owners.get(space) : undefined;
    return owner?.kind === 'space' && owner.decl.kind === 'continuous';
  }

  #valueType(value: Value, seen = new Set<Node>()): ValueType {
    if ('attribute' in value) return this.index.attribute(value.attribute).type;
    if ('option' in value) return `state:${value.option.slice(0, value.option.lastIndexOf('.'))}`;
    if ('evaluate' in value) return this.#typeOfEvaluate(this.#nodes.get(value.evaluate)!, seen);
    // A numeric constant takes the type of where it is used.
    if ('constant' in value) return this.constants.get(value.constant)?.type ?? 'generic';
    return value.type ?? literalType(value.literal);
  }

  /**
   * The agent a selection is bound to on a path: the agent a frame up the path
   * binds it to, or, for a select that stands on its own, the first agent it
   * takes where it is named.
   */
  agentOf(frame: Frame, select: ActId): Agent {
    const bound = frame.find(select);
    if (bound) return bound.agent;
    const standing = this.standing(select);
    if (standing) {
      const first = this.choiceOf(standing, frame)[0];
      if (first) return first;
      throw new NoAgentTaken(select);
    }
    throw new Error(`Internal error: \`${select}\` is not bound on this path`);
  }

  /**
   * The agents a select that stands on its own takes where it is named:
   * remembered on the path, so that every value named there reads the same.
   */
  choiceOf(standing: Node, frame: Frame): readonly Agent[] {
    const known = frame.recallChoice(standing.id);
    if (known) return known;
    const chosen = standing.selection!.choose(frame);
    frame.rememberChoice(standing.id, chosen);
    return chosen;
  }

  /** Compiles a value read on a frame. `selected` is the act's own selection, for attributes that name none. */
  #value(value: Value, selected: ActId): Getter {
    const type = this.#valueType(value);
    const info = { type };
    if ('attribute' in value) {
      const attribute = this.index.attribute(value.attribute);
      const owner = attribute.owner;
      // From the selection the value names, else the act's own (D7); an
      // attribute of a scape or space from the one around that agent.
      const from = value.selected ?? selected;
      return {
        type,
        info,
        get: (frame) =>
          frame.state.read(holderFor(this.agentOf(frame, from), owner, frame.state), attribute),
      };
    }
    if ('option' in value) {
      const option = value.option.slice(value.option.lastIndexOf('.') + 1);
      return { type, info, get: () => option };
    }
    if ('evaluate' in value) {
      const node = this.#nodes.get(value.evaluate)!;
      return { type, info, get: (frame) => this.#evaluated(node, frame) as Datum };
    }
    if ('constant' in value) {
      const constant = this.constants.get(value.constant);
      if (!constant) throw new Error(`No constant \`${value.constant}\` in the function library`);
      const datum = constant.value;
      return { type, info, get: () => datum };
    }
    const literal = value.literal;
    return { type, info, get: () => literal };
  }

  /**
   * A set's parameter. An attribute of an agent with no selection named is
   * read from the agent the flow runs for, the root act's, if it holds the
   * attribute, as the generators read it (`selfrom(ASet)` is the root's
   * selection): a child created in Demographic Prisoner's Dilemma takes its
   * parent's strategy. Otherwise as any value.
   */
  #setParameter(value: Value, selected: ActId): Getter {
    const getter = this.#value(value, selected);
    if (!('attribute' in value) || value.selected !== undefined) return getter;
    const attribute = this.index.attribute(value.attribute);
    if (attribute.owner.kind !== 'agent') return getter;
    return {
      ...getter,
      get: (frame) => {
        const root = frame.root.agent;
        return isHolder(root) && root.info === attribute.owner
          ? frame.state.read(root, attribute)
          : getter.get(frame);
      },
    };
  }

  #input(input: Input, selected: ActId): Getter {
    if (!('multiValue' in input)) return this.#value(input, selected);
    const attributes = input.multiValue.map((ref) => this.index.attribute(ref));
    const type = combineTypes(attributes.map((attribute) => attribute.type));
    return {
      type,
      info: { type, options: attributes.map((attribute) => attribute.options) },
      get: (frame) => {
        const bound = this.agentOf(frame, selected);
        return attributes.map((attribute) =>
          frame.state.read(holderFor(bound, attribute.owner, frame.state), attribute),
        );
      },
    };
  }

  /** The value of an evaluate on a path: remembered if it has fired, else worked out now. */
  #evaluated(node: Node, frame: Frame): Datum | undefined {
    const key = `e:${node.id}`;
    const known = frame.recall(key);
    if (known) return known.value;
    const value = this.#call(node)(frame);
    frame.remember(key, value);
    return value;
  }

  readonly #calls = new Map<Node, (frame: Frame) => Datum | undefined>();

  /** Compiles a query's or evaluate's function call on a frame. */
  #call(node: Node): (frame: Frame) => Datum | undefined {
    const known = this.#calls.get(node);
    if (known) return known;
    const act = node.act as Extract<FlowAct, { kind: 'query' | 'evaluate' }>;
    const call = this.#callOf(node.id, act.function, act.inputs ?? [], act.selected);
    this.#calls.set(node, call);
    return call;
  }

  /**
   * Compiles a call of a function with inputs, within a selection: a query's or
   * evaluate's, or a term of a select's `where` (`id` names it in errors).
   */
  #callOf(
    id: string,
    functionId: string,
    inputs: readonly Input[],
    selected: ActId,
  ): (frame: Frame) => Datum | undefined {
    const entry = this.entryOf(functionId, inputs);
    if (!entry) throw new Error(`No implementation of function \`${functionId}\``);
    const getters = inputs.map((input) => this.#input(input, selected));
    if (entry.impl.kind === 'spatial') {
      return this.#spatialValue(entry.impl.term, selected, getters);
    }
    if (entry.impl.kind === 'aggregate') {
      return this.#aggregate(entry.impl.reduce, selected, getters);
    }
    if (functionId === 'original') {
      return this.#original(inputs[0], selected, getters[0]);
    }
    if (LAZY_FUNCTIONS.has(functionId) && entry.impl === coreFunctions[functionId]) {
      return lazyCall(functionId, getters);
    }
    const compiled = this.#compiledFor(id, functionId, inputs, selected);
    return (frame) =>
      compiled(
        getters.map((input) => input.get(frame)),
        { random: frame.random, period: frame.state.period, style: frame.state.style },
      );
  }

  /** An aggregate: its inputs worked out on each agent the select takes, there, and reduced. */
  #aggregate(
    reduce: (rows: AggregateRows) => Datum,
    selected: ActId,
    inputs: readonly Getter[],
  ): (frame: Frame) => Datum | undefined {
    const select = this.#nodes.get(selected);
    if (!select?.selection) {
      throw new Error(`An aggregate reduces over a select, and \`${selected}\` is not one`);
    }
    return (frame) => {
      const taken = select.selection!.choose(frame);
      const rows = taken.map((agent) => {
        const member = new Frame(frame.state, frame, select.id, agent, frame.random);
        return inputs.map((input) => input.get(member));
      });
      return reduce(rows);
    };
  }

  readonly #compiled = new Map<string, { info: CallInfo; call: Call }>();

  /** What a value function is told of a query's or evaluate's call. */
  callInfo(node: Node): CallInfo {
    const act = node.act as Extract<FlowAct, { kind: 'query' | 'evaluate' }>;
    return this.#compiledOf(node.id, act.function, act.inputs ?? [], act.selected).info;
  }

  /** The function made for a query's or evaluate's call of a value function. */
  compiledCall(node: Node): Call {
    const act = node.act as Extract<FlowAct, { kind: 'query' | 'evaluate' }>;
    return this.#compiledOf(node.id, act.function, act.inputs ?? [], act.selected).call;
  }

  /** What a value function is told of a term's call, by the select and the term's position. */
  termCallInfo(select: Node, index: number): CallInfo {
    const term = (select.act as CompiledSelect).where![index]!;
    return this.#compiledOf(termKey(select.id, index), term.function, term.inputs ?? [], select.id)
      .info;
  }

  /** The function made for a term's call of a value function. */
  termCall(select: Node, index: number): Call {
    const term = (select.act as CompiledSelect).where![index]!;
    return this.#compiledOf(termKey(select.id, index), term.function, term.inputs ?? [], select.id)
      .call;
  }

  #compiledFor(id: string, functionId: string, inputs: readonly Input[], selected: ActId): Call {
    return this.#compiledOf(id, functionId, inputs, selected).call;
  }

  #compiledOf(
    id: string,
    functionId: string,
    inputs: readonly Input[],
    selected: ActId,
  ): { info: CallInfo; call: Call } {
    let found = this.#compiled.get(id);
    if (!found) {
      const entry = this.entryOf(functionId, inputs);
      if (!entry || entry.impl.kind !== 'value') {
        throw new Error(`Internal error: \`${functionId}\` is not a value function`);
      }
      const getters = inputs.map((input) => this.#input(input, selected));
      const types = withConstants(
        inputs,
        getters.map((input) => input.type),
      );
      const info: CallInfo = {
        inputs: getters.map((input, i) => ({ ...input.info, type: types[i] ?? input.type })),
        optionsOf: (type) => this.index.optionsOf(type),
      };
      found = { info, call: compileCall(entry.fn, entry.impl, info) };
      this.#compiled.set(id, found);
    }
    return found;
  }

  /** `original`: the value an attribute had when its agent started. */
  #original(
    input: Input | undefined,
    selected: ActId,
    getter: Getter | undefined,
  ): (frame: Frame) => Datum | undefined {
    if (!input || !getter) return () => 0;
    if (!('attribute' in input)) return (frame) => getter.get(frame) as Datum;
    const attribute = this.index.attribute(input.attribute);
    const from = input.selected ?? selected;
    return (frame) => {
      const holder = holderFor(this.agentOf(frame, from), attribute.owner, frame.state);
      return holder.originals?.[attribute.index] ?? frame.state.read(holder, attribute);
    };
  }

  /**
   * A spatial function used for its value, outside a select's `where`:
   * `distance`, or a term that tests the agent a selection took.
   */
  #spatialValue(
    term: SpatialTerm,
    selected: ActId,
    inputs: readonly Getter[],
  ): (frame: Frame) => Datum {
    const selection = this.#nodes.get(selected)!;
    const selectAct = selection.act.kind === 'select' ? selection.act : undefined;
    const spaceInfo =
      'space' in selection.act && selection.act.space !== undefined
        ? (this.index.owners.get(selection.act.space) as SpaceInfo)
        : undefined;
    const envOf = (frame: Frame): Env => {
      const bound = this.agentOf(frame, selection.id);
      const origin = selectAct ? this.agentOf(frame, selectAct.selected) : undefined;
      const space = spaceInfo ? spaceAround(origin ?? bound, spaceInfo, frame.state) : undefined;
      return new Env(frame, selection.id, origin, space, false);
    };
    switch (term) {
      case 'distance':
        return (frame) => {
          const env = envOf(frame);
          const bound = this.agentOf(frame, selection.id);
          return env.origin && env.space ? (env.space.distance(env.origin, bound) ?? 0) : 0;
        };
      case 'neighbor':
        return (frame) => envOf(frame).isNeighbor(this.agentOf(frame, selection.id));
      case 'here':
        return (frame) => envOf(frame).isHere(this.agentOf(frame, selection.id));
      case 'available':
        return (frame) => envOf(frame).isAvailable(this.agentOf(frame, selection.id));
      case 'within':
        return (frame) =>
          envOf(frame).isWithin(this.agentOf(frame, selection.id), num(inputs[0]?.get(frame)));
      case 'withinExtents':
        return (frame) =>
          envOf(frame).isInExtents(
            this.agentOf(frame, selection.id),
            num(inputs[0]?.get(frame)),
            num(inputs[1]?.get(frame)),
          );
      case 'lineOfSight':
        return (frame) =>
          envOf(frame).isInLine(this.agentOf(frame, selection.id), num(inputs[0]?.get(frame)));
      case 'links':
        return (frame) => {
          const { space } = envOf(frame);
          return linksOf(space, this.agentOf(frame, selection.id));
        };
      case 'locationX':
      case 'locationY':
        return (frame) => {
          const { space } = envOf(frame);
          const at = locate(space, this.agentOf(frame, selection.id));
          return at instanceof LocatedAgent ? (term === 'locationX' ? at.x : at.y) : 0;
        };
      case 'displacement':
        return (frame) => {
          const env = envOf(frame);
          const bound = this.agentOf(frame, selection.id);
          return env.origin && env.space
            ? displacementOf(env.space, env.origin, bound)
            : Vector2D.ZERO;
        };
      case 'location2D':
        return (frame) =>
          envOf(frame).isAt(
            this.agentOf(frame, selection.id),
            num(inputs[0]?.get(frame)),
            num(inputs[1]?.get(frame)),
          );
    }
  }

  // ───────────────────────────── Selections ─────────────────────────────

  /** What a term of a select's `where` asks of a candidate. */
  #termOnCandidate(select: Node, term: FlowTerm): CandidatePredicate {
    if (term.spatial === undefined) {
      const call = this.#callOf(
        termKey(select.id, term.index),
        term.term.function,
        term.term.inputs ?? [],
        select.id,
      );
      return (candidate, env) => call(env.frameFor(candidate)) === true;
    }
    const inputs = (term.term.inputs ?? []).map((input) => this.#input(input, select.id));
    switch (term.spatial) {
      case 'neighbor':
        return (candidate, env) => env.isNeighbor(candidate);
      case 'within':
        return (candidate, env) =>
          env.isWithin(candidate, num(inputs[0]?.get(env.frameFor(candidate))));
      case 'withinExtents':
        return (candidate, env) => {
          const frame = env.frameFor(candidate);
          return env.isInExtents(candidate, num(inputs[0]?.get(frame)), num(inputs[1]?.get(frame)));
        };
      case 'lineOfSight':
        return (candidate, env) =>
          env.isInLine(candidate, num(inputs[0]?.get(env.frameFor(candidate))));
      case 'here':
        return (candidate, env) => env.isHere(candidate);
      case 'available':
        return (candidate, env) => env.isAvailable(candidate);
      case 'location2D':
        return (candidate, env) => {
          const frame = env.frameFor(candidate);
          return env.isAt(candidate, num(inputs[0]?.get(frame)), num(inputs[1]?.get(frame)));
        };
      default:
        // A spatial function with a value (`distance`) is no condition.
        return () => true;
    }
  }

  /** Compiles the set a select describes: where its candidates come from, its tests and its take. */
  #selection(node: Node): Selection {
    const shape = node.selection!;
    const select = node;
    const selectAct = select.act as CompiledSelect;
    const { spatial, cardinality, by, every, includeSelf } = shape;
    // A choice by rank looks around the agent the select searches from.
    const locating =
      [...spatial.keys()].some((term) => LOCATING_TERMS.has(term)) || by !== undefined;
    const here = spatial.has('here');
    const type =
      selectAct.agent !== undefined
        ? (this.index.owners.get(selectAct.agent) as AgentInfo)
        : undefined;
    const space =
      selectAct.space !== undefined
        ? (this.index.owners.get(selectAct.space) as SpaceInfo)
        : undefined;

    // An attribute read from the candidate: one of the selected type, with the selection's own
    // binding. An attribute of a space or of the root does not depend on the candidate.
    const ofCandidate = (input: Input): boolean =>
      'attribute' in input &&
      (input.selected ?? select.id) === select.id &&
      (type === undefined || this.index.attribute(input.attribute).owner === type);
    // What the search reads before it has a candidate is read on the agent it searches from: an
    // attribute with no selection named, which the candidate's type does not hold, is that agent's
    // (a space's or the root's attributes are found around it).
    const beforeCandidates = (input: Input): Input =>
      'attribute' in input && input.selected === undefined && !ofCandidate(input)
        ? { ...input, selected: selectAct.selected }
        : input;
    // A radius the search can use: one that does not depend on the candidate.
    const fixedInput = (term: SpatialTerm): Input | undefined => {
      const input = spatial.get(term)?.term.inputs?.[0];
      const fixed = input !== undefined && !('multiValue' in input) && !ofCandidate(input);
      return fixed ? beforeCandidates(input) : undefined;
    };
    const radius = fixedInput('within');
    const sight = fixedInput('lineOfSight');
    const atInputs = spatial.get('location2D')?.term.inputs;
    const plain = (input: Input | undefined): input is Input =>
      input !== undefined &&
      !('multiValue' in input) &&
      !('evaluate' in input) &&
      !ofCandidate(input);
    const at =
      atInputs && plain(atInputs[0]) && plain(atInputs[1])
        ? ([beforeCandidates(atInputs[0]), beforeCandidates(atInputs[1])] as const)
        : undefined;
    const extentInputs = spatial.get('withinExtents')?.term.inputs;
    // As a radius: any value that does not depend on the candidate.
    const unchanging = (input: Input | undefined): input is Input =>
      input !== undefined && !('multiValue' in input) && !ofCandidate(input);
    const extents =
      extentInputs && unchanging(extentInputs[0]) && unchanging(extentInputs[1])
        ? ([beforeCandidates(extentInputs[0]), beforeCandidates(extentInputs[1])] as const)
        : undefined;
    const generator: Generator = spatial.has('here')
      ? 'here'
      : spatial.has('neighbor')
        ? 'neighbor'
        : sight
          ? 'sight'
          : radius
            ? 'within'
            : extents
              ? 'extents'
              : 'population';
    // On a grid, the search around the origin finds only cells (or their
    // occupants) that pass the generator's own term, so it need not be tested.
    const generatorTerm: SpatialTerm | undefined =
      generator === 'sight'
        ? 'lineOfSight'
        : generator === 'extents'
          ? 'withinExtents'
          : generator === 'population'
            ? undefined
            : generator;
    const generatorFlowTerm = generatorTerm && spatial.get(generatorTerm);
    const tests = shape.terms
      .filter((term) => term.spatial === undefined || FILTER_TERMS.has(term.spatial))
      .map((term) => ({ term, implied: term === generatorFlowTerm }));
    const score = shape.byValue;
    const count = shape.count && (beforeCandidates(shape.count) as Value);

    const selection: Selection = {
      ...shape,
      select,
      locating,
      here,
      type,
      generator,
      radius,
      sight,
      at,
      extents,
      tests,
      score,
      count,
      ranked: by === 'nearest' && generator === 'population' && at === undefined,
      choose: () => [],
    };

    const termTests = tests.map(({ term, implied }) => ({
      test: this.#termOnCandidate(select, term),
      implied,
    }));
    const radiusGetter = radius && this.#input(radius, select.id);
    const sightGetter = sight && this.#input(sight, select.id);
    const atGetters = at && [this.#input(at[0], select.id), this.#input(at[1], select.id)];
    const countGetter = count && this.#input(count, select.id);
    const extentGetters = extents && [
      this.#input(extents[0], select.id),
      this.#input(extents[1], select.id),
    ];

    let scoreOf: ((candidate: Agent, env: Env) => number) | undefined;
    if (by === 'nearest') {
      scoreOf = (candidate, env) =>
        env.space && env.origin
          ? (env.space.distance(env.origin, candidate) ?? Infinity)
          : Infinity;
    } else if (by === 'minimize' || by === 'maximize') {
      const getter = score ? this.#input(score, select.id) : undefined;
      const sign = by === 'minimize' ? 1 : -1;
      scoreOf = (candidate, env) => sign * num(getter?.get(env.frameFor(candidate)) ?? 0);
    }

    const choose = (env: Env): Agent[] => {
      const onGrid = searchesGrid(selection, env.space, env.origin, env.originLocation);
      const passes = (candidate: Agent): boolean => {
        if (!candidate.alive) return false;
        if (locating && !includeSelf && env.origin !== undefined) {
          if (candidate === env.origin) return false;
          if (!here && candidate === env.originLocation) return false;
        }
        return termTests.every(({ test, implied }) => (implied && onGrid) || test(candidate, env));
      };
      let found: Agent[];
      if (searchesRanks(selection, env.space, env.originLocation)) {
        found = nearestCells(env.space, env.originLocation!, passes);
      } else {
        found = [];
        const candidates = candidatesOf(
          selection,
          env.space,
          env.origin,
          env.originLocation,
          env.frame.root.agent,
          env.frame.state,
          radiusGetter && (() => num(radiusGetter.get(env.frame))),
          sightGetter && (() => num(sightGetter.get(env.frame))),
          atGetters &&
            (() => [num(atGetters[0]!.get(env.frame)), num(atGetters[1]!.get(env.frame))]),
          extentGetters &&
            (() => [num(extentGetters[0]!.get(env.frame)), num(extentGetters[1]!.get(env.frame))]),
        );
        for (const candidate of candidates) if (passes(candidate)) found.push(candidate);
      }
      if (found.length === 0 || every) return found;
      if (scoreOf) {
        let best = Infinity;
        let ties: Agent[] = [];
        for (const candidate of found) {
          const value = scoreOf(candidate, env);
          if (value < best) {
            best = value;
            ties = [candidate];
          } else if (value === best) {
            ties.push(candidate);
          }
        }
        return ties.length === 0 ? ties : [env.frame.random.pick(ties)];
      }
      if (cardinality === 'draw' || cardinality === 'sample') {
        const n = Math.trunc(num(countGetter?.get(env.frame) ?? 1));
        return cardinality === 'draw'
          ? drawFrom(found, n, env.frame.random)
          : sampleFrom(found, n, env.frame.random);
      }
      return [env.frame.random.pick(found)];
    };
    selection.choose = (frame) => {
      frame.state.looked();
      const origin = searchOrigin(this.agentOf(frame, selectAct.selected), type, frame.state);
      const instance = space ? spaceAround(origin, space, frame.state) : undefined;
      return choose(new Env(frame, select.id, origin, instance, includeSelf));
    };
    return selection;
  }

  // ───────────────────────────── Predicates ─────────────────────────────

  readonly #framePredicates = new Map<Node, (frame: Frame) => boolean>();

  /** Whether a frame reaches a query or logic act. */
  #framePredicate(node: Node): (frame: Frame) => boolean {
    const known = this.#framePredicates.get(node);
    if (known) return known;
    const sources = node.sources.map((source) => this.#sourcePredicate(source, node));
    const reached = (frame: Frame) => sources.some((source) => source(frame));
    let predicate: (frame: Frame) => boolean;
    switch (node.act.kind) {
      case 'query': {
        const call = this.#call(node);
        const key = `q:${node.id}`;
        predicate = (frame) => {
          if (!reached(frame)) return false;
          const known = frame.own(key);
          if (known) return known.value === true;
          const value = call(frame);
          frame.remember(key, value);
          return value === true;
        };
        break;
      }
      case 'and':
        predicate = (frame) => sources.every((source) => source(frame));
        break;
      case 'or':
        predicate = reached;
        break;
      default:
        predicate = (frame) => !reached(frame);
    }
    this.#framePredicates.set(node, predicate);
    return predicate;
  }

  /** Whether the flow from a source reaches an act on a frame. */
  #sourcePredicate(source: Node, target: Node): (frame: Frame) => boolean {
    if (source.role === 'select') {
      const selectId = source.id;
      // A select's else is reached when it took nothing, so is bound to nothing.
      if (source.otherwise.includes(target)) {
        return (frame) => frame.find(selectId) === undefined;
      }
      return (frame) => frame.find(selectId) !== undefined;
    }
    if (source.role === 'control') return this.#framePredicate(source);
    return () => true;
  }

  // ───────────────────────────── Statements ─────────────────────────────

  #compileNodes(ordered: readonly Node[]): void {
    for (const node of ordered) {
      if (node.role === 'select') {
        (node as { selection: Selection }).selection = this.#selection(node);
        // A select its aggregates gather: they search it, and the flow goes on from them, here.
        node.fire =
          node.gathers.length > 0 ? (frame) => runUnits(node.units, frame) : this.#select(node);
      } else if (node.role === 'create') {
        node.fire = this.#create(node);
      } else if (node.role === 'statement') {
        node.fire = this.#statement(node);
      }
    }
  }

  #emit(node: Node, frame: Frame): void {
    runUnits(node.units, frame);
  }

  #select(node: Node): (frame: Frame) => void {
    const selection = node.selection!;
    return (frame) => {
      const chosen = selection.choose(frame);
      if (chosen.length === 0) {
        // The select's else: the flow goes on, the select unbound.
        if (node.elseUnits.length > 0) runUnits(node.elseUnits, frame.arrival());
        return;
      }
      for (const agent of chosen) {
        if (!agent.alive) continue;
        runUnits(node.units, new Frame(frame.state, frame, node.id, agent, frame.random));
      }
    };
  }

  #create(node: Node): (frame: Frame) => void {
    const act = node.act as Extract<FlowAct, { kind: 'create' }>;
    const type = this.index.owners.get(act.agent) as AgentInfo;
    const count = act.agentCount ? this.#value(act.agentCount, act.selected) : undefined;
    return (frame) => {
      const state = frame.state;
      const n = count ? Math.trunc(num(count.get(frame))) : 1;
      if (n <= 0 || !type.context) return;
      const scape = instancesOf(this.agentOf(frame, act.selected), type.context, state)[0];
      if (!scape) return;
      for (let i = 0; i < n; i++) {
        const agent = state.create(type, scape);
        if (!agent) break;
        const child = new Frame(state, frame, node.id, agent, frame.random);
        this.#emit(node, child);
        if (isHolder(agent) && state.keepsOriginals) agent.originals = [...agent.values];
      }
    };
  }

  #statement(node: Node): (frame: Frame) => void {
    const act = node.act;
    const index = this.index;
    switch (act.kind) {
      case 'evaluate': {
        const call = this.#call(node);
        const key = `e:${node.id}`;
        return (frame) => {
          frame.remember(key, call(frame));
          this.#emit(node, frame);
        };
      }
      case 'set': {
        const attribute = index.attribute(act.attribute);
        const parameter = this.#setParameter(act.parameter, act.selected);
        return (frame) => {
          const value = parameter.get(frame) as Datum;
          const holder = holderFor(this.agentOf(frame, act.selected), attribute.owner, frame.state);
          frame.state.write(holder, attribute, value);
          this.#emit(node, frame);
        };
      }
      case 'move': {
        const heading = act.heading ? this.#value(act.heading, act.selected) : undefined;
        const distance = act.distance ? this.#value(act.distance, act.selected) : undefined;
        const toward = act.step === 'toward';
        const away = act.step === 'away';
        if (!act.destination && !heading) {
          return (frame) => {
            moveOn(this.agentOf(frame, act.selected), frame.state);
            this.#emit(node, frame);
          };
        }
        return (frame) => {
          const destination = act.destination ? frame.find(act.destination) : undefined;
          if (destination || heading) {
            move(
              this.agentOf(frame, act.selected),
              destination?.agent,
              toward,
              away,
              frame.state,
              heading ? num(heading.get(frame)) : undefined,
              distance ? num(distance.get(frame)) : undefined,
            );
          }
          this.#emit(node, frame);
        };
      }
      case 'leave': {
        const space = this.leaveSpace(node);
        return (frame) => {
          leave(this.agentOf(frame, act.selected), space, frame.state);
          this.#emit(node, frame);
        };
      }
      case 'die':
        return (frame) => {
          die(this.agentOf(frame, act.selected), frame.state);
          this.#emit(node, frame);
        };
      case 'connect':
      case 'replace':
      case 'disconnect': {
        const network = index.owners.get(act.within) as SpaceInfo;
        const directed = act.kind === 'disconnect' ? true : (act.directed ?? true);
        const to = act.destination;
        return (frame) => {
          const agent = this.agentOf(frame, act.selected);
          link(
            act.kind,
            agent,
            network,
            directed,
            frame.state,
            to === undefined ? undefined : () => this.agentOf(frame, to),
          );
          this.#emit(node, frame);
        };
      }
      case 'cause': {
        // The other agent types' acts are compiled after these, so looked up on first run.
        let acts: Behaviour | undefined;
        return (frame) => {
          const agent = this.agentOf(frame, act.selected);
          acts ??= this.causeBehaviour(act);
          frame.state.trigger(`\`${node.id}\``, () => acts!.run(act.result, agent, frame.state));
          this.#emit(node, frame);
        };
      }
      case 'method': {
        const runner = this.methodRunner(node);
        return (frame) => {
          const agent =
            act.selected !== undefined ? this.agentOf(frame, act.selected) : frame.root.agent;
          runner?.(agent, frame.state, frame.random);
          this.#emit(node, frame);
        };
      }
      default:
        // Builders: the spaces are made before the build acts run.
        return (frame) => this.#emit(node, frame);
    }
  }

  // ─────────────────────────────── Units ───────────────────────────────

  /** What the flow goes on to from each act: the acts after it, and the gates it is the last feeder of. */
  #wireUnits(ordered: readonly Node[]): void {
    const isGate = (node: Node) =>
      node.role === 'control' && node.targets.some((target) => target.role !== 'control');
    const statementUnit = (target: Node): Unit => ({ kind: 'fire', topo: target.topo, target });
    /** Where a flow from a source to a target goes on: a select's else, or the source's own units. */
    const unitsInto = (source: Node, target: Node): Unit[] =>
      source.otherwise.includes(target) ? source.elseUnits : source.units;

    // The acts after each act. What a select's aggregates gather is worked out by them, on each
    // agent the select takes; the flow goes on from the aggregates, where it reached the select.
    for (const node of ordered) {
      if (node.role === 'control' || node.gatheredBy) continue;
      if (node.gathers.length > 0) {
        for (const aggregate of node.gathers) node.units.push(statementUnit(aggregate as Node));
        continue;
      }
      for (const target of node.targets)
        if (target.role !== 'control') node.units.push(statementUnit(target));
      for (const target of node.otherwise)
        if (target.role !== 'control') node.elseUnits.push(statementUnit(target));
    }

    // Each gate: a query fires for every arrival, as a plain act does; a logic act, and
    // anything after one, once, at the last act that feeds it, where all it combines is bound.
    for (const gate of ordered) {
      if (!isGate(gate)) continue;
      const feeders = new Map<Node, Node>();
      let logic = LOGIC_KINDS.has(gate.act.kind);
      const visit = (node: Node) => {
        for (const source of node.sources) {
          if (source.role === 'control') {
            if (LOGIC_KINDS.has(source.act.kind)) logic = true;
            visit(source);
          } else feeders.set(source, node);
        }
      };
      visit(gate);
      const last = [...feeders.keys()].reduce((a, b) => (b.topo > a.topo ? b : a));
      const predicate = this.#framePredicate(gate);
      const after = gate.targets
        .filter((target) => target.role !== 'control')
        .sort((a, b) => a.topo - b.topo);
      const unit: Unit = { kind: 'gate', topo: gate.topo, gate, after, predicate };
      for (const feeder of logic ? [last] : feeders.keys()) {
        unitsInto(feeder, feeders.get(feeder)!).push(unit);
      }
    }
    for (const node of ordered) {
      node.units.sort((a, b) => a.topo - b.topo);
      node.elseUnits.sort((a, b) => a.topo - b.topo);
    }
  }
}

/** The key a term of a select's `where` is compiled under: no act's ID has a `#`. */
const termKey = (select: ActId, index: number) => `${select}#${index}`;

/** `and`, `or` and `choose`: their inputs worked out left to right, only as far as needed. */
function lazyCall(functionId: string, inputs: readonly Getter[]): (frame: Frame) => Datum {
  const truth = (value: Argument | undefined): boolean => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    throw new TypeError(`Expected a boolean, found ${JSON.stringify(value)}`);
  };
  switch (functionId) {
    case 'and':
      return (frame) => inputs.every((input) => truth(input.get(frame)));
    case 'or':
      return (frame) => inputs.some((input) => truth(input.get(frame)));
    default:
      return (frame) =>
        (truth(inputs[0]?.get(frame)) ? inputs[1]?.get(frame) : inputs[2]?.get(frame)) as Datum;
  }
}

/** Runs what a flow goes on to from one arrival: gates on a frame of their own, so that each arrival decides afresh. */
function runUnits(units: readonly Unit[], frame: Frame): void {
  let arrival: Frame | undefined;
  for (const unit of units) {
    if (unit.kind === 'fire') unit.target.fire(frame);
    else {
      arrival ??= frame.arrival();
      if (unit.predicate(arrival)) for (const target of unit.after) target.fire(arrival);
    }
  }
}

/** Takes an agent out of the space its selection is made in (a leave act). */
export function leave(agent: Agent, space: SpaceInfo | undefined, state: RunState): void {
  const instance = space ? spaceAround(agent, space, state) : undefined;
  if (instance instanceof NetworkInstance && !instance.sites) {
    instance.scape.remove(agent);
  } else if (agent instanceof CellOccupant && !(instance instanceof ContinuousInstance)) {
    agent.leave();
  }
  state.restructured();
}

/** Ends an agent (a die act). */
export function die(agent: Agent, state: RunState): void {
  if (agent instanceof HostCell && !(agent instanceof CellOccupant)) {
    throw new Error(`${describe(agent)} is a cell of a grid; cells cannot die`);
  }
  if (agent.alive && agent !== state.scape) {
    agent.die();
    state.restructured();
  }
}

/** Connects, replaces the links of, or disconnects an agent in a network. */
export function link(
  kind: 'connect' | 'replace' | 'disconnect',
  agent: Agent,
  network: SpaceInfo,
  directed: boolean,
  state: RunState,
  destination: (() => Agent) | undefined,
): void {
  const instance = spaceAround(agent, network, state);
  if (instance instanceof NetworkInstance && agent.alive) {
    const graph = instance.graph;
    if (kind === 'disconnect' && destination) {
      // Only the link between the two, not the others the agent has.
      const other = destination();
      if (other.alive) graph.disconnect(agent, other);
    } else if (kind === 'disconnect') {
      graph.disconnectAll(agent);
    } else {
      if (kind === 'replace') graph.disconnectAll(agent);
      const other = destination!();
      if (other.alive) {
        instance.enrol(agent);
        instance.enrol(other);
        graph.connect(agent, other);
        if (graph.directed && !directed) graph.connect(other, agent);
      }
    }
    state.restructured();
  }
}

/**
 * Moves an agent in a continuous space along its own heading by its own velocity, its built-in
 * `heading` and `velocity` attributes, as Ascape's `MomentumAgent.movement`.
 */
export function moveOn(mover: Agent, state: RunState): void {
  if (!mover.alive || !(mover instanceof InterpAgent) || !mover.info.continuous) return;
  const heading = mover.info.attribute.get('heading');
  const velocity = mover.info.attribute.get('velocity');
  if (!heading || !velocity) return;
  const along = num(state.read(mover, heading));
  move(mover, undefined, false, false, state, along, num(state.read(mover, velocity)));
}

/**
 * The 2D vector from one agent to another in a space: the shorter way round on a periodic
 * continuous space; the vector of length 0 where the space has no positions.
 */
export function displacementOf(space: SpaceInstance, from: Agent, to: Agent): Vector2D {
  return space instanceof ContinuousInstance
    ? (space.displacement(from, to) ?? Vector2D.ZERO)
    : Vector2D.ZERO;
}

/**
 * Moves an agent to the agent or cell bound by a destination selection,
 * toward or away from it if the exit that chose it says so; or, in a
 * continuous space, `distance` along a `heading` (a step toward or away is
 * `distance` long, one unit if none is given, as a step on a grid is one cell).
 */
export function move(
  mover: Agent,
  target: Agent | undefined,
  toward: boolean,
  away: boolean,
  state: RunState,
  heading?: number,
  distance?: number,
): void {
  if (!mover.alive || !(mover instanceof CellOccupant)) return;
  if (heading !== undefined) {
    if (mover instanceof InterpAgent && mover.info.continuous) {
      const by = distance ?? 1;
      mover.moveTo(mover.x + by * Math.cos(heading), mover.y + by * Math.sin(heading));
      state.restructured();
    }
    return;
  }
  if (!target?.alive) return;
  if (mover instanceof InterpAgent && mover.info.continuous) {
    if (!(target instanceof LocatedAgent)) return;
    const space = mover.scape.space;
    if (toward) space.moveToward(mover, target, distance ?? 1);
    else if (away) space.moveAway(mover, target, distance ?? 1);
    else mover.moveTo(target.x, target.y);
    state.restructured();
    return;
  }
  const cell =
    target instanceof CellOccupant
      ? target.hostCell
      : target instanceof HostCell
        ? target
        : undefined;
  if (!cell) return;
  const multi = cell.scape.space.multiOccupancy;
  if (toward || away) {
    if (mover.hostCell?.scape !== cell.scape) return;
    if (toward) mover.moveToward(cell);
    else mover.moveAway(cell);
    state.restructured();
    return;
  }
  if (cell === mover.hostCell) return;
  if (!cell.isAvailable && !multi) return;
  const grid = state.grids.get(cell.scape as unknown as Scape<Cell>);
  if (mover instanceof InterpAgent && grid && grid.context !== mover.context) {
    // Moving into a grid of another scape: the agent joins that scape (as Ascape's generator did).
    const population = grid.context.populations.get(mover.info.id);
    if (!population) return;
    mover.die();
    mover.context = grid.context;
    population.add(mover);
  }
  mover.hostScape = cell.scape as unknown as Scape<HostCell>;
  mover.moveTo(cell);
  state.restructured();
}

/** Indexes a function library with the implementations of its functions. */
export function indexFunctions(
  library: {
    functions?: Record<string, LibraryFunction> | undefined;
    subs?: Record<string, unknown> | undefined;
  },
  implementations: Readonly<Record<string, FunctionImplementation>>,
): Map<string, FunctionEntry> {
  const found = new Map<string, FunctionEntry>();
  const visit = (lib: typeof library) => {
    for (const [id, fn] of Object.entries(lib.functions ?? {})) {
      const impl = implementations[id];
      if (!impl) continue;
      const vector =
        fn.ofVector !== undefined && impl.kind === 'aggregate' && impl.ofVector !== undefined
          ? { fn: fn.ofVector, impl: impl.ofVector }
          : undefined;
      const vector2D =
        fn.ofVector2D !== undefined &&
        (impl.kind === 'value' || impl.kind === 'aggregate') &&
        impl.ofVector2D !== undefined
          ? { fn: fn.ofVector2D, impl: impl.ofVector2D }
          : undefined;
      found.set(id, { fn, impl, ofVector: vector, ofVector2D: vector2D });
    }
    for (const sub of Object.values(lib.subs ?? {})) visit(sub as typeof library);
  };
  visit(library);
  return found;
}
