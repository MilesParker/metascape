// SPDX-License-Identifier: EPL-2.0
//
// The mscape model. It is derived from the MetaABM metamodel, which
// began as "score", a component of Repast Simphony contributed under the
// Eclipse Public License by Argonne National Laboratory; was developed by
// Metascape from 2007 as MetaABM; and was contributed to Eclipse as part of the
// Agent Modeling Platform (AMP) in 2009. The mapping from MetaABM, and every
// departure from it, is described in docs/metamodel-review.md.

/*
 * The TypeScript types in this file are the definition of the mscape metamodel. The Zod
 * schemas in ./schema.ts validate untrusted input against exactly these types
 * (each schema is annotated with its type, so the compiler checks that they
 * agree) and yield a JSON Schema. Whether references resolve, flows are
 * acyclic and sinks fit their functions is checked separately, by
 * `checkModel` in ./check.ts.
 *
 * Shape of the mscape metamodel, which follows MetaABM:
 * - A model is its root scape. A scape holds agents, which may themselves be
 *   scapes, and spaces. Containment is nesting.
 * - Every agent is in a scape. An agent type stands for its own scape, a list
 *   of its agents named by its plural label, unless it is the cells of a space:
 *   a grid is the scape of its cells. An agent may also occupy any number of
 *   spaces, which name the types they hold as their `cells` and `occupants`.
 * - Every element is keyed by its ID in the record that holds it. IDs are
 *   unique among siblings.
 * - Behaviour is a graph of acts. Each act lists the acts its flow goes on to
 *   (`targets`) and names the selection it works within (`selected`). Root acts
 *   (rule, initialize, build and so on) are the sources of every flow.
 * - Cross-references are paths of IDs, following the nesting, so IDs only need
 *   to be unique among siblings. Agents, spaces and attributes are referred to
 *   by their path from the root scape (`bug`, `region.farmer`, `bug.energy`,
 *   `bugCount`); acts by their ID within their agent's or style's acts
 *   (`bugRule`). Functions and constants are referred to by their ID in the
 *   function library.
 * - A select holds the set it describes: its conditions (`where`) and how many
 *   of the set flow on (`take`). Everything after a select comes after the
 *   choice. A select that no flow reaches stands on its own: it is worked out
 *   where it is named, by an aggregate (an evaluate that reduces over its
 *   members) or by a value read from the agent it chooses.
 */

// ─────────────────────────────── IDs ───────────────────────────────

/** An ID: a letter or underscore, then letters, digits and underscores. */
export type Id = string;
/** The ID of an act. */
export type ActId = Id;
/** The ID of an agent or scape. */
export type AgentId = Id;
/** The ID of a space. */
export type SpaceId = Id;
/** The ID of an attribute. */
export type AttributeId = Id;
/** The ID of an option of a state attribute. */
export type OptionId = Id;
/** The ID of a function, unique across the function library. */
export type FunctionId = Id;
/** The ID of a constant, unique across the function library. */
export type ConstantId = Id;

/** An act, by its ID within the acts of its agent (or style): `bugRule`. */
export type ActRef = string;
/** An agent or scape, by its path from the root scape: `bug`, `region.farmer`. */
export type AgentRef = string;
/** A space, by its path from the root scape: `grid2D`, `region.roads`. */
export type SpaceRef = string;
/**
 * An attribute, by the path of its owner (an agent, scape or space) from the
 * root scape, then its ID: `bug.energy`, `grid2D.width`, `region.farmer.wealth`.
 * An attribute of the root scape is its ID alone: `bugCount`.
 */
export type AttributeRef = string;
/** An option of a state attribute: the attribute, then the option's ID: `person.status.infected`. */
export type OptionRef = string;

/** Labels for display. MetaABM's `IID.label` and `SNamed`. */
export interface Named {
  /** Display name. Default: derived from the ID. */
  label?: string | undefined;
  /** Plural display name, such as "Bugs". */
  pluralLabel?: string | undefined;
  description?: string | undefined;
}

// ──────────────────────────── Attributes ────────────────────────────

/**
 * The type of an attribute's value. MetaABM's `SAttributeType`, less the prototype-only types,
 * and with `vector2D`: a two-dimensional vector of reals, such as a velocity, a displacement or a
 * force in a continuous space (docs/boids-redesign.md). Not in MetaABM. A 2D vector is a value,
 * never changed in place; it is not a vector of the list functions, which is an attribute with a
 * `size`.
 */
export type AttributeType = ScalarType | 'vector2D';

/** The types of a single value that a literal can be written as. */
export type ScalarType = 'boolean' | 'integer' | 'real' | 'symbol';

/** A literal value: a boolean, a number (integer or real) or a symbol. */
export type LiteralValue = boolean | number | string;

/**
 * An extension of an element, such as the system dynamics extension. MetaABM's
 * `IModelExtension`, `IAgentChild` and `IAttributeChild`. Not supported yet: the
 * extensions themselves are ported later.
 */
export interface Extension {
  /** What kind of extension this is. */
  kind: string;
  [property: string]: unknown;
}

/** What every attribute has. MetaABM's `SAttribute`. */
interface AttributeBase extends Named {
  /** Whether values of this attribute are recorded as the model runs. */
  gatherData?: boolean | undefined;
  /** Units of measure, for display. */
  units?: string | undefined;
  /** Whether the value is computed by a derive act rather than stored. */
  derived?: boolean | undefined;
  extensions?: Extension[] | undefined;
}

/** An attribute holding a boolean, number or symbol. */
export interface ValueAttribute extends AttributeBase {
  type: AttributeType;
  /**
   * The value an agent starts with. Default: false, 0 or the empty symbol.
   * MetaABM stores this as a string; the mscape metamodel stores a literal of the
   * attribute's type. For a vector (`size`), one literal fills it, or a list
   * gives each item, as many as the size. For a 2D vector, a pair: `[x, y]`.
   */
  default?: LiteralValue | LiteralValue[] | undefined;
  /**
   * Makes the attribute a vector: this many items, each of `type`. MetaABM's
   * `SAttributeArray` `size`. A vector is a value: setting it replaces all of it.
   * The size is a number, or the reference of an integer attribute of the
   * model (a parameter, or one derived from them) that holds it, read as the
   * run is built: a chromosome whose length depends on a parameter. A vector
   * sized by an attribute is not itself a parameter.
   */
  size?: number | AttributeRef | undefined;
  /** Names of the items of a vector, in order, for display (such as the actions A to F). One for each item. */
  itemLabels?: string[] | undefined;
  /** Smallest sensible value, for numeric attributes or the items of a vector (used by editors). Not in MetaABM. */
  min?: number | undefined;
  /** Largest sensible value, for numeric attributes or the items of a vector (used by editors). Not in MetaABM. */
  max?: number | undefined;
}

/** One of the values a state attribute can take. MetaABM's `SStateValue`. */
export type StateOption = Named;

/** An attribute whose value is one of a fixed set of options. MetaABM's `SState`. */
export interface StateAttribute extends AttributeBase {
  type: 'state';
  /** The options, in order. At least one. */
  options: Record<OptionId, StateOption>;
  /** The option an agent starts with. Default: the first. */
  defaultOption?: OptionId | undefined;
}

export type Attribute = ValueAttribute | StateAttribute;

// ───────────────────────────── Spaces ─────────────────────────────

/**
 * Whether a space is periodic (its edges are connected, so positions and
 * neighbourhoods are taken modulo its size) or aperiodic (it has an edge, where
 * positions stop), as Ascape's `periodic` flag has it. MetaABM's `PERIODIC` and
 * `STICKY`, which AMF's editor labels APERIODIC; its strict and bouncy rules are
 * Repast's, marked obsolete in AMF, and dropped.
 */
export type BorderRule = 'periodic' | 'aperiodic';

/**
 * A space's border rule: fixed, as MetaABM has it, or `periodic` while one of
 * the space's own boolean attributes is true and `aperiodic` while it is false,
 * as Ascape's `periodic` flag is set from a model's parameter (Life's Periodic).
 * An extension of MetaABM, read when the space is built, as its sizes are.
 */
export type BorderRuleSetting = BorderRule | { periodic: AttributeId };

/** Which cells of a grid are neighbours. */
export type Neighborhood = 'euclidean' | 'moore' | 'vonNeumann';

/** What every space has. MetaABM's `SProjection`. */
interface SpaceBase extends Named {
  /** The space's own attributes, which include its sizes. */
  attributes?: Record<AttributeId, Attribute> | undefined;
}

/** A space with a number of dimensions. MetaABM's `SNDimensional`. */
interface DimensionalSpace extends SpaceBase {
  /**
   * The space's size attributes, in order, such as `['width', 'height']`.
   * Each is an attribute of this space. The number of dimensions is the length
   * of this list. A square space may name one attribute twice (a single `size`).
   */
  dimensions: AttributeId[];
  /** Default `aperiodic`. */
  borderRule?: BorderRuleSetting | undefined;
}

/** A continuous space. MetaABM's `SContinuousSpace`. */
export interface ContinuousSpace extends DimensionalSpace {
  kind: 'continuous';
  /** The agent and scape types that move in this space. */
  occupants?: AgentRef[] | undefined;
}

/**
 * A grid of cells. MetaABM's `SGrid`. The grid is the scape of its cells: their
 * agent type has no list of its own. MetaABM names the cells and occupants in
 * the act that builds the grid (`ABuildGrid`'s `fillAgent` and `agents`).
 */
export interface GridSpace extends DimensionalSpace {
  kind: 'grid';
  neighborhood: Neighborhood;
  /** Whether a cell may hold more than one occupant. Default false. */
  multiOccupant?: boolean | undefined;
  /** The agent type of the cells, which can hold occupants. Without one, the cells are plain. */
  cells?: AgentRef | undefined;
  /** The agent and scape types that stand on the cells. */
  occupants?: AgentRef[] | undefined;
}

/**
 * A network of links. MetaABM's `SNetwork`. Its nodes are its occupants, or,
 * if it has a `size`, nodes of its own (its `cells`) that its occupants stand
 * on, as they stand on the cells of a grid: a small-world lattice is both, a
 * space of sites that other agents occupy whose neighbours are given by links.
 * A network that declares neither is made by its connect acts.
 */
export interface NetworkSpace extends SpaceBase {
  kind: 'network';
  /** Whether links have a direction. Default false. */
  directed?: boolean | undefined;
  /**
   * The number of nodes the network makes of its own, as a grid makes its cells:
   * an integer attribute of this space. Without it, the network's occupants are
   * its nodes.
   */
  size?: AttributeId | undefined;
  /** The agent type of the nodes the network makes of its own; only with a `size`. */
  cells?: AgentRef | undefined;
  /** The agent and scape types that are its nodes, or with a `size` stand on them. */
  occupants?: AgentRef[] | undefined;
  /** Whether a node may hold more than one occupant; only with a `size`. Default false. */
  multiOccupant?: boolean | undefined;
  /**
   * Whether an agent may be linked to another more than once. Each link then counts on its
   * own: a connect adds another, a disconnect with a destination removes one, and a selection
   * of the linked agents finds an agent once for each link, as an Ascape network list holds a
   * member once for each time it was added. Default false: connecting again changes nothing.
   */
  multipleLinks?: boolean | undefined;
}

/** A geographic space. MetaABM's `SGeography`. Not supported yet. */
export interface GeographySpace extends SpaceBase {
  kind: 'geography';
}

export type Space = ContinuousSpace | GridSpace | NetworkSpace | GeographySpace;

/** A value layer. MetaABM's `SValueLayer`, which is only a name. Not supported yet. */
export type ValueLayer = Named;

// ───────────────────────────── Styles ─────────────────────────────

/** What every style has: acts that declare how the agent looks. MetaABM's `SStyle`. */
interface StyleBase extends Named {
  /** The style's acts, by ID. MetaABM's root group of the style. */
  acts?: Record<ActId, Act> | undefined;
}

/** A two-dimensional style. MetaABM's `SStyle2D`. */
export interface Style2D extends StyleBase {
  kind: '2d';
}

/** A three-dimensional style. MetaABM's `SStyle3D`. */
export interface Style3D extends StyleBase {
  kind: '3d';
}

/** The kind of shape a shaped agent has. MetaABM's `SShapeType`. */
export type ShapeType = 'point' | 'line' | 'polygon';

/** A style for agents drawn as geographic shapes. MetaABM's `SStyleShape`. Not supported yet. */
export interface ShapeStyle extends StyleBase {
  kind: 'shape';
  shape: ShapeType;
}

export type Style = Style2D | Style3D | ShapeStyle;

// ────────────────────────── Agents and scapes ──────────────────────────

/**
 * How the rules of an agent's population run each period, as Ascape's scape
 * settings. Not in MetaABM, whose generators gave every population the
 * defaults below (R14). They can be changed while a model runs.
 */
export interface ExecutionSettings {
  /**
   * `rule` (Ascape's rule order): each rule runs across every agent before the
   * next rule starts. `agent`: each agent runs every rule before the next agent
   * starts. Default `rule`.
   */
  order?: 'rule' | 'agent' | undefined;
  /** Whether agents are visited in a fresh random order each period. Default true. */
  randomOrder?: boolean | undefined;
  /**
   * The rule acts (and schedule and diffuse acts), by their paths within the
   * agent's acts, in the order they run. Those not listed run after the listed ones, in the order of the acts.
   * Default: the order of the acts.
   */
  rules?: ActRef[] | undefined;
}

/** What every agent has. MetaABM's `SAgent`. */
interface AgentBase extends Named {
  attributes?: Record<AttributeId, Attribute> | undefined;
  /**
   * The agent's acts, by ID: the members of MetaABM's root group (`rootActivity`),
   * whose own ID and label nothing refers to.
   */
  acts?: Record<ActId, Act> | undefined;
  styles?: Record<Id, Style> | undefined;
  extensions?: Extension[] | undefined;
  /** How the agent's rules run. Default: as MetaABM's generators ran them (R14). */
  execution?: ExecutionSettings | undefined;
}

/** An agent type. MetaABM's `SAgent`. */
export interface Agent extends AgentBase {
  kind: 'agent';
  /**
   * A type only there to be inherited from. Only in a model resolved for
   * editing (`resolveModelWithOrigins` with `keepAbstract`); the checker and
   * the runtime never see an abstract type.
   */
  abstract?: true | undefined;
}

/**
 * What every scape has: an agent that also holds agents and spaces. MetaABM's
 * `SContext`. A scape's own attributes are the model's parameters.
 */
interface ScapeBase extends AgentBase {
  /** The agents in this scape. Each may itself be a scape. */
  agents?: Record<AgentId, Agent | Scape> | undefined;
  spaces?: Record<SpaceId, Space> | undefined;
  valueLayers?: Record<Id, ValueLayer> | undefined;
}

/** A scape within another scape. */
export interface Scape extends ScapeBase {
  kind: 'scape';
}

/** The languages a model's methods can be written in. */
export type ImplementationLanguage = 'typescript';

/** The version of the mscape metamodel described here. */
export const MODEL_SCHEMA_VERSION = 4;

/** A model: its root scape. */
export interface Model extends ScapeBase {
  schemaVersion: typeof MODEL_SCHEMA_VERSION;
  /** The ID of the root scape. References start below it, so they do not include it. */
  id: AgentId;
  /** The language method bodies are written in. */
  language: ImplementationLanguage;
}

// ──────────────────────────── Functions ────────────────────────────

/**
 * The type of a function's input or output. Besides the attribute types,
 * `numeric` is an integer or a real, and `generic` is any value (MetaABM's
 * `NUMERIC` and `UNDEFINED`). `vector` is a vector of any type (MetaABM's
 * `FArgumentArrayPrototype`): as an output, one of the type of the first
 * vector input, or of the values listed if it has none. `element` is an
 * output only: an item of the first vector input, and `same` the type of
 * the first input.
 */
export type PrototypeType = AttributeType | 'numeric' | 'generic' | 'vector' | 'element' | 'same';

/** An input or output of a function. MetaABM's `FArgumentPrototype`. */
export interface Prototype extends Named {
  type: PrototypeType;
  /** Whether an input may be left out. Optional inputs come last. */
  optional?: boolean | undefined;
  /**
   * Whether the input takes a multi-value: a list of attributes rather than a
   * single value. MetaABM's `FMultiArgumentPrototype`.
   */
  multiple?: boolean | undefined;
}

/**
 * A function of the library. MetaABM's `FFunction`, whose four kinds (operator,
 * logical operator, generic function and generic logical) are one here: what
 * set them apart is the type of the output and whether there is a symbol.
 */
export interface LibraryFunction extends Named {
  /** The inputs, in order. */
  inputs?: Record<Id, Prototype> | undefined;
  /**
   * The output. Its type `numeric` or `generic` follows the inputs (`+` of two
   * integers is an integer). A function with no output (such as `colorRed`)
   * contributes to a flow but has no value. A function whose output is a
   * boolean is a condition: a query, or a term of a select's `where`, may use it.
   */
  output?: Prototype | undefined;
  /** The symbol an operator is written with, such as `+` or `<`. */
  symbol?: string | undefined;
  /**
   * Whether the function is an aggregate: it reduces over the agents an
   * evaluate's `selected` takes, working its inputs out on each of them, and
   * gives one value (`count`, `sum`, `mean`).
   */
  aggregate?: boolean | undefined;
  /**
   * What an aggregate is when its input is a vector rather than a number worked
   * out on each agent: `sum` of a vector adds the vector's items. The type of
   * the input decides which it is, and no input fits both.
   */
  ofVector?: LibraryFunction | undefined;
  /**
   * What the function is when its first input is a 2D vector rather than a number: `add` of two
   * 2D vectors adds them, `mean` of a 2D vector over the agents a selection takes is their mean.
   */
  ofVector2D?: LibraryFunction | undefined;
}

/**
 * A named value of the library, such as `true` or `unit`. MetaABM's core
 * library holds these as attributes of its context.
 */
export interface Constant extends Named {
  /** `numeric` for a number that takes the type of where it is used. */
  type: PrototypeType;
  value: LiteralValue;
}

/** A library of functions, which may hold further libraries. MetaABM's `FLibrary`. */
export interface Library extends Named {
  constants?: Record<ConstantId, Constant> | undefined;
  functions?: Record<FunctionId, LibraryFunction> | undefined;
  subs?: Record<Id, Library> | undefined;
}

// ───────────────────────────── Values ─────────────────────────────

/**
 * A value an act reads. MetaABM's `IValue` (and, for inputs, `AInput`):
 * - `{ attribute }`: an attribute of the agent bound by `selected` (default: the
 *   act's own selection). Choosing `selected` is how selections are woven
 *   through a flow.
 * - `{ option }`: an option of a state attribute.
 * - `{ evaluate }`: the value of an evaluate act: remembered if the flow has
 *   reached it, otherwise worked out where it is named.
 * - `{ constant }`: a constant of the function library, such as `unit`. A
 *   numeric constant takes the type of where it is used: `unit` is 1 in a grid
 *   and 1.0 in a continuous space.
 * - `{ literal }`: a literal. Its type is `type` if given; otherwise boolean,
 *   symbol (for a string), integer (for a whole number) or real.
 */
export type Value =
  | { attribute: AttributeRef; selected?: ActRef | undefined }
  | { option: OptionRef }
  | { evaluate: ActRef }
  | { constant: ConstantId }
  | { literal: LiteralValue; type?: ScalarType | undefined };

/**
 * An input of a sink: a value, or a multi-value. A multi-value lists the
 * attributes a distribution varies by (MetaABM's `AMultiValue`), and fits only
 * an input prototype marked `multiple`.
 */
export type Input = Value | { multiValue: AttributeRef[] };

// ────────────────────────────── Acts ──────────────────────────────

/** What every act in a flow has. MetaABM's `AAct`. */
interface FlowAct extends Named {
  /** The acts this act's flow goes on to, in order. */
  targets?: ActRef[] | undefined;
}

/** An act that works within a selection made upstream. */
interface SelectedAct extends FlowAct {
  /**
   * The select (or create, or root act) whose selection this act works within:
   * one upstream, or a select that stands on its own.
   */
  selected: ActRef;
}

/**
 * What every root act has. A root act is the source of a flow and is its own
 * selection: it selects the agent that owns it (for a style, the styled agent).
 * MetaABM's `ARoot`.
 */
interface RootActBase extends FlowAct {
  /** The space the root's selection is in. */
  space?: SpaceRef | undefined;
}

/**
 * How many of an agent type's agents a rule or schedule runs for in a period:
 * a number, or an integer attribute of the model or of a scape that holds the
 * agents (a parameter, or one derived from others, such as one twentieth of a
 * population), read each period. MetaABM's `ASchedule.pick`.
 */
export type PickCount = number | { attribute: AttributeRef };

/** Runs once per agent per period. MetaABM's `ARule`. */
export interface RuleAct extends RootActBase {
  kind: 'rule';
  /**
   * Runs for only this many of the agents in a period, chosen at random without
   * replacement, in the order the agents' rules run (all of them if there are no
   * more). Default: every agent. MetaABM has it for schedules only (`pick`).
   */
  pick?: PickCount | undefined;
}

/** Runs on a schedule. MetaABM's `ASchedule`. */
export interface ScheduleAct extends RootActBase {
  kind: 'schedule';
  start?: number | undefined;
  interval?: number | undefined;
  priority?: number | undefined;
  /** As a rule's `pick`: how many of the agents it runs for when it runs. */
  pick?: PickCount | undefined;
}

/** Runs once per scape, before any initialize. MetaABM's `ABuild`. */
export interface BuildAct extends RootActBase {
  kind: 'build';
}

/** Runs once per agent present at the start. MetaABM's `AInitialize`. */
export interface InitializeAct extends RootActBase {
  kind: 'initialize';
}

/** Runs whenever an attribute is set. MetaABM's `AWatch`. */
export interface WatchAct extends RootActBase {
  kind: 'watch';
  attribute: AttributeRef;
}

/**
 * Computes a derived attribute. MetaABM's `ADerive`: its acts are its flow, and
 * its value is the last evaluate the flow reaches (an evaluate with no targets),
 * as AMF's generator returns it. Where gates make the flow end on more than one
 * evaluate, the value is the one the flow reaches. The flow is worked out where
 * the attribute is read.
 */
export interface DeriveAct extends RootActBase {
  kind: 'derive';
  attribute: AttributeRef;
  /** Not in a model: a derive's value is the last evaluate of its flow (see `CompiledDerive`). */
  value?: undefined;
}

/**
 * A derive as the interpreter and generated code run it, made from a model's
 * derive by `compileActs`: its value is named, and the acts of its flow are
 * worked out where it names them.
 */
export interface CompiledDerive extends Omit<RootActBase, 'targets'> {
  kind: 'derive';
  attribute: AttributeRef;
  /** The derived attribute's value, worked out on the agent it belongs to. */
  value: Input;
  targets?: undefined;
}

/**
 * Diffuses an attribute across the cells of a grid, with the grid's
 * neighbourhood. MetaABM's `ADiffuse`.
 */
export interface DiffuseAct extends RootActBase {
  kind: 'diffuse';
  diffused: AttributeRef;
  diffusionRate?: AttributeRef | undefined;
  evaporationRate?: AttributeRef | undefined;
}

/** Runs only when a cause names it. MetaABM's `APerform`. */
export interface PerformAct extends RootActBase {
  kind: 'perform';
}

export type RootAct =
  RuleAct | ScheduleAct | BuildAct | InitializeAct | WatchAct | DeriveAct | DiffuseAct | PerformAct;

/**
 * A condition of a compiled select's set (see `CompiledSelect`): a spatial term (`neighbor`, `within`, `here`,
 * `available`, `lineOfSight`, `withinExtents`, `location2D`), which also says
 * where to look, or a function whose output is a boolean. Its inputs are
 * worked out on each candidate: an attribute with no `selected` is the
 * candidate's. Made from a query act in a select's region.
 */
export interface Term {
  function: FunctionId;
  inputs?: Input[] | undefined;
}

/**
 * How many agents of a compiled select's set flow on: `one`, `all` of them, or a
 * number drawn at random with (`draw`) or without (`sample`) replacement,
 * worked out once for the selection. Made from the queries `all`, `draw` and
 * `sample` in a select's region.
 */
export type Cardinality = 'one' | 'all' | { draw: Value } | { sample: Value };

/**
 * Which agent a compiled select of cardinality one takes: the `nearest` to the
 * agent the select searches from, or the one that minimizes or maximizes a value
 * worked out on each. Made from the queries `nearest`, `minimize` and `maximize`.
 */
export type Choice = 'nearest' | { minimize: Value } | { maximize: Value };

/**
 * Selects agents of a type, from the agent bound by `selected`. MetaABM's
 * `ASelect`. The queries after it on the same selection, and the logic acts
 * joining them, are its region: they say which agents are in its set (`neighbor`,
 * `within`, `available`, conditions on each candidate, and the evaluates worked out
 * on each candidate before a query reads them) and which are taken (`all`,
 * `nearest`, `minimize`, `maximize`, `draw`, `sample`; one at random when none
 * says), and `includeSelf` lets the agent searched from be in the set. Where the
 * flow leaves the region, it goes on once for each agent taken; a `not` after the
 * region is where it goes when nothing is found. `compileActs` makes the region
 * into the fields of a `CompiledSelect`.
 */
export interface SelectAct extends SelectedAct {
  kind: 'select';
  /** The agent type to select. Without one, a select in a grid selects cells or locations. */
  agent?: AgentRef | undefined;
  space?: SpaceRef | undefined;
  /** Not in a model: the region's queries say these (see `CompiledSelect`). */
  where?: undefined;
  cardinality?: undefined;
  by?: undefined;
  includeSelf?: undefined;
  else?: undefined;
}

/**
 * A select as the interpreter and generated code run it, made from a select and
 * its region by `compileActs`: the conditions every agent of the set meets,
 * tested in order; how many flow on and which one; and where the flow goes when
 * the set is empty. A select that no flow reaches (worked out on each candidate
 * of another select, or in a derive) is worked out where it is named.
 */
export interface CompiledSelect extends SelectedAct {
  kind: 'select';
  agent?: AgentRef | undefined;
  space?: SpaceRef | undefined;
  /** The conditions every agent of the set meets, tested in order. Default: none. */
  where?: Term[] | undefined;
  /** How many of the set flow on. */
  cardinality: Cardinality;
  /**
   * With cardinality `one`, which agent of the set is taken. Without it, or
   * when several agents tie, one of them is taken at random.
   */
  by?: Choice | undefined;
  /**
   * Whether the agent the select searches from may be in its set. Default
   * false: a select that looks around an agent (by a spatial term or by
   * nearness) leaves that agent and its own place out.
   */
  includeSelf?: boolean | undefined;
  /** The acts the flow goes on to when the set is empty, the select bound to nothing. */
  else?: ActRef[] | undefined;
}

/**
 * Creates agents, which then flow on as a selection. MetaABM's
 * `ACreateAgents`, and with `shape` its `ACreateShapedAgents` (not supported yet).
 */
export interface CreateAct extends SelectedAct {
  kind: 'create';
  agent: AgentRef;
  space?: SpaceRef | undefined;
  /** How many agents to create. */
  agentCount?: Value | undefined;
  shape?: ShapeType | undefined;
}

/**
 * Creates agents from a file. MetaABM's `ALoadAgents` and `ALoadShapedAgents`.
 * Not supported yet.
 */
export interface LoadAct extends SelectedAct {
  kind: 'load';
  agent: AgentRef;
  space?: SpaceRef | undefined;
  agentCount?: Value | undefined;
  sourceURL: string;
  shape?: ShapeType | undefined;
}

export type SelectLikeAct = RootAct | SelectAct | CreateAct | LoadAct;

/**
 * A test of the agents bound on the path: the flow goes on past it when the
 * function, a condition, holds. MetaABM's `AQuery`.
 */
export interface QueryAct extends SelectedAct {
  kind: 'query';
  /** A function whose output is a boolean. */
  function: FunctionId;
  inputs?: Input[] | undefined;
}

/**
 * Computes a value, which acts name by its ID. Evaluates are pure, but for
 * style functions. Its inputs are worked out left to right. An evaluate whose
 * function is an aggregate reduces over the agents its `selected`, a select,
 * takes, and gives one value. MetaABM's `AEvaluate`.
 */
export interface EvaluateAct extends SelectedAct {
  kind: 'evaluate';
  function: FunctionId;
  inputs?: Input[] | undefined;
}

/**
 * Combines the conditions of the flows that reach it: `and` goes on when the
 * flow reaches it along every incoming path, `or` along at least one, and
 * `not`, which has one, when it does not reach it along that one. MetaABM's
 * `AAll`, `AAny` and `ANone`.
 */
export interface LogicAct extends SelectedAct {
  kind: 'and' | 'or' | 'not';
}

/** Sets an attribute of the agent bound by `selected`. MetaABM's `ASet`. */
export interface SetAct extends SelectedAct {
  kind: 'set';
  attribute: AttributeRef;
  parameter: Value;
}

/**
 * Moves the agent bound by `selected` to the agent or location bound by
 * `destination`, or a step toward or away from it, or by a heading. MetaABM's
 * `AMove`, with `heading` and `distance` added for a continuous space, where
 * agents move by a velocity, and the `toward` and `away` query terms as `step`.
 */
export interface MoveAct extends SelectedAct {
  kind: 'move';
  /** A select upstream: where to move, or toward or away from. One of this and `heading`. */
  destination?: ActRef | undefined;
  /**
   * A step `toward` or `away` from the destination rather than onto it: one
   * cell on a grid, `distance` in a continuous space. Default: onto it.
   */
  step?: 'toward' | 'away' | undefined;
  /**
   * The direction to move in, in radians, as `atan2(dy, dx)` gives it: 0 is
   * along the first axis. In a continuous space; the agent keeps to the space
   * (it comes round again at the edge of a periodic one). One of this and `destination`.
   */
  heading?: Value | undefined;
  /**
   * How far to move, in a continuous space: along `heading`, or toward or away
   * from the destination (toward never goes past it). Default 1.
   */
  distance?: Value | undefined;
}

/** Removes the agent bound by `selected` from its space. MetaABM's `ALeave`. */
export interface LeaveAct extends SelectedAct {
  kind: 'leave';
}

/** Removes the agent bound by `selected` from the model. MetaABM's `ADie`. */
export interface DieAct extends SelectedAct {
  kind: 'die';
}

/** Links the agent bound by `selected` to the one bound by `destination`. MetaABM's `AConnect`. */
export interface ConnectAct extends SelectedAct {
  kind: 'connect';
  destination: ActRef;
  /** A network space. */
  within: SpaceRef;
  /** Default true. */
  directed?: boolean | undefined;
}

/**
 * Removes every link of the agent bound by `selected`, or with a `destination`
 * only the link from it to that agent. MetaABM's `ADisconnect`, which has no
 * destination.
 */
export interface DisconnectAct extends SelectedAct {
  kind: 'disconnect';
  within: SpaceRef;
  destination?: ActRef | undefined;
}

/**
 * Removes every link of the agent bound by `selected`, then links it to the
 * one bound by `destination`. MetaABM's `AReplace`.
 */
export interface ReplaceAct extends SelectedAct {
  kind: 'replace';
  destination: ActRef;
  within: SpaceRef;
  /** Default true. */
  directed?: boolean | undefined;
}

/** Runs a root act on the current selection. MetaABM's `ACause`. */
export interface CauseAct extends SelectedAct {
  kind: 'cause';
  /**
   * A root act of the agent type the cause's selection takes: of the same agent
   * or style when that is the cause's own type, else of the other agent type.
   */
  result: ActRef;
}

/**
 * Runs code. MetaABM's `AMethod`. The code is the method implementation of the
 * act's own name (its ID) in the methods folder of the model's suite, bundled
 * with Metascape; or a body held here, in the model's language, which is run
 * only if `compileModel` is told to allow it (R21, docs/methods.md).
 */
export interface MethodAct extends FlowAct {
  kind: 'method';
  selected?: ActRef | undefined;
  /** Code held in the model. Never run unless allowed. Not with an implementation of the act's name. */
  body?: string | undefined;
}

export type Act =
  | RootAct
  | SelectAct
  | CreateAct
  | LoadAct
  | QueryAct
  | EvaluateAct
  | LogicAct
  | SetAct
  | MoveAct
  | LeaveAct
  | DieAct
  | ConnectAct
  | DisconnectAct
  | ReplaceAct
  | CauseAct
  | MethodAct;

export type ActKind = Act['kind'];

/**
 * An act as the interpreter, generated code and checker work with it, made by
 * `compileActs`: a select with its region compiled into its fields, a derive
 * with its value named. The query and logic acts of a region are gone into the
 * select; the other acts are as written.
 */
export type CompiledAct = Exclude<Act, SelectAct | DeriveAct> | CompiledSelect | CompiledDerive;

/** The kinds of root act. */
export const ROOT_ACT_KINDS = [
  'rule',
  'schedule',
  'build',
  'initialize',
  'watch',
  'derive',
  'diffuse',
  'perform',
] as const satisfies readonly RootAct['kind'][];

// ─────────────────────────── Diagnostics ───────────────────────────

/** A problem found in a model, with the path of the offending part. */
export interface Diagnostic {
  /**
   * The model file the problem is in, by its model ID, when it is not the model
   * checked: a problem in an overlay is reported against the overlay.
   */
  file?: string | undefined;
  /** For example `agents.bug.acts.nearbySpace.targets[0]`. */
  path: string;
  /**
   * `error`: the model is wrong. `warning`: the model is valid but probably not
   * what was meant, or uses something not supported yet.
   */
  severity: 'error' | 'warning';
  message: string;
}
