// SPDX-License-Identifier: EPL-2.0
//
// The checker for the mscape model, which is derived from the
// MetaABM metamodel (see ./types.ts for its provenance).
import { coreLibrary } from './core-library';
import {
  declaredResultType,
  elementType,
  isLiftable,
  isVectorType,
  vectorOf,
  type VectorType,
} from './functions';
import { isMethodImplementation, type MethodImplementations } from './method';
import { actsOf } from './model-index';
import { formatPath, ModelFormatError, parseLibrary, parseModel } from './schema';
import { isValueMethod, valueMethodFunction } from './value-method';
import {
  ROOT_ACT_KINDS,
  type Act,
  type ActId,
  type ActRef,
  type AgentRef,
  type Constant,
  type Agent,
  type Attribute,
  type AttributeRef,
  type Diagnostic,
  type Extension,
  type Input,
  type Library,
  type LibraryFunction,
  type Model,
  type PickCount,
  type Prototype,
  type PrototypeType,
  type RootAct,
  type Scape,
  type SelectLikeAct,
  type Space,
  type SpaceRef,
  type Value,
} from './types';

/**
 * Checks the meaning of a model: that every reference resolves, flows are
 * acyclic and start at a root act, sinks fit their functions, and selections
 * are well formed. Input that does not fit the mscape metamodel's structure gets the
 * diagnostics of {@link parseModel} instead.
 *
 * @param library the function library sinks refer to. Default: the core library.
 * @param methods the method implementations of the model's suite, by name. If
 * given, each method act must be implemented by the one of its own name, or
 * hold a body, and not both; if not, method acts are not checked for code.
 * @returns the problems found, each with the path of the offending part; empty
 * if the model is valid and nothing is worth a warning.
 */
export function checkModel(
  model: Model,
  library: Library = coreLibrary,
  methods?: MethodImplementations,
): Diagnostic[] {
  try {
    parseModel(model);
  } catch (error) {
    if (error instanceof ModelFormatError) return [...error.diagnostics];
    throw error;
  }
  return new Checker(model, indexLibrary(library), methods).run();
}

/** Throws a {@link ModelFormatError} listing every error {@link checkModel} finds. */
export function assertValidModel(
  model: Model,
  library: Library = coreLibrary,
  methods?: MethodImplementations,
): void {
  const errors = checkModel(model, library, methods).filter((d) => d.severity === 'error');
  if (errors.length > 0) throw new ModelFormatError(errors);
}

/** The names of a model's method acts, of every agent and style: what the suite's methods implement. */
export function methodNamesOf(model: Model): Set<string> {
  const names = new Set<string>();
  const visit = (agent: Agent | Scape | Model) => {
    const groups = [agent.acts, ...Object.values(agent.styles ?? {}).map((style) => style.acts)];
    for (const [id, act] of groups.flatMap((acts) => actsOf(acts)))
      if (act.kind === 'method') names.add(id.slice(id.lastIndexOf('.') + 1));
    if ('agents' in agent) for (const child of Object.values(agent.agents ?? {})) visit(child);
  };
  visit(model);
  return names;
}

/** The functions a model's evaluates and queries call, of every agent and style. */
export function functionNamesOf(model: Model): Set<string> {
  const names = new Set<string>();
  const visit = (agent: Agent | Scape | Model) => {
    const groups = [agent.acts, ...Object.values(agent.styles ?? {}).map((style) => style.acts)];
    for (const [, act] of groups.flatMap((acts) => actsOf(acts)))
      if (act.kind === 'evaluate' || act.kind === 'query') names.add(act.function);
    if ('agents' in agent) for (const child of Object.values(agent.agents ?? {})) visit(child);
  };
  visit(model);
  return names;
}

/**
 * Checks a suite's methods against its models: a warning for each method
 * implementation whose name is that of no method act of any of the models,
 * and for each value method that none of them calls.
 */
export function checkSuiteMethods(
  models: readonly Model[],
  methods: MethodImplementations,
): Diagnostic[] {
  const acts = new Set(models.flatMap((model) => [...methodNamesOf(model)]));
  const calls = new Set(models.flatMap((model) => [...functionNamesOf(model)]));
  return [...methods]
    .filter(([name, method]) => !(isValueMethod(method) ? calls : acts).has(name))
    .map(([name, method]) => ({
      path: '',
      severity: 'warning' as const,
      message: isValueMethod(method)
        ? `The suite's methods export the value method \`${name}\`, which none of its models calls.`
        : `The suite's methods export \`${name}\`, which is the name of no method act of its models.`,
    }));
}

/**
 * Checks a function library: its structure, that function and constant IDs
 * are unique across the whole library (models refer to them by ID alone), and
 * that optional inputs come last.
 */
export function checkLibrary(library: Library): Diagnostic[] {
  try {
    parseLibrary(library);
  } catch (error) {
    if (error instanceof ModelFormatError) return [...error.diagnostics];
    throw error;
  }
  return indexLibrary(library).diagnostics;
}

// ───────────────────────────── Library ─────────────────────────────

interface FunctionInfo {
  id: string;
  fn: LibraryFunction;
  /** The IDs of the libraries the function is in, outermost first. */
  libraries: string[];
}

interface LibraryIndex {
  functions: Map<string, FunctionInfo>;
  constants: Map<string, Constant>;
  diagnostics: Diagnostic[];
}

function indexLibrary(library: Library): LibraryIndex {
  const functions = new Map<string, FunctionInfo>();
  const constants = new Map<string, Constant>();
  const paths = new Map<string, string>();
  const constantPaths = new Map<string, string>();
  const diagnostics: Diagnostic[] = [];
  const visit = (lib: Library, libraries: string[], path: PropertyKey[]) => {
    for (const [id, constant] of Object.entries(lib.constants ?? {})) {
      const at = formatPath([...path, 'constants', id]);
      const earlier = constantPaths.get(id);
      if (earlier !== undefined) {
        diagnostics.push(
          error(
            at,
            `Constant ID \`${id}\` is already used at ${earlier}. Constant IDs are unique across the library.`,
          ),
        );
        continue;
      }
      constantPaths.set(id, at);
      constants.set(id, constant);
      const found = literalType(constant.value);
      if (!fits(found, constant.type) || (constant.type === 'integer' && found !== 'integer')) {
        diagnostics.push(
          error(
            `${at}.value`,
            `The value must be ${describeType(constant.type)}; found ${JSON.stringify(constant.value)}.`,
          ),
        );
      }
    }
    for (const [id, fn] of Object.entries(lib.functions ?? {})) {
      const at = formatPath([...path, 'functions', id]);
      const earlier = paths.get(id);
      if (earlier !== undefined) {
        diagnostics.push(
          error(
            at,
            `Function ID \`${id}\` is already used at ${earlier}. Function IDs are unique across the library.`,
          ),
        );
        continue;
      }
      paths.set(id, at);
      functions.set(id, { id, fn, libraries });
      let optionalSeen = false;
      for (const [inputId, input] of Object.entries(fn.inputs ?? {})) {
        if (input.optional) optionalSeen = true;
        else if (optionalSeen) {
          diagnostics.push(
            error(
              formatPath([...path, 'functions', id, 'inputs', inputId]),
              'A required input follows an optional one. Optional inputs come last.',
            ),
          );
        }
      }
    }
    for (const [id, sub] of Object.entries(lib.subs ?? {})) {
      visit(sub, [...libraries, id], [...path, 'subs', id]);
    }
  };
  visit(library, [], []);
  return { functions, constants, diagnostics };
}

/** The query functions that set a selection's cardinality. */
const CARDINALITY_FUNCTIONS = new Set(['all', 'nearest', 'minimize', 'maximize', 'draw', 'sample']);
/** Spatial query functions that do not need the selection to name a space. */
const SPACELESS_SPATIAL_FUNCTIONS = new Set(['all', 'minimize', 'maximize', 'draw', 'sample']);

const isLogicalFunction = (fn: LibraryFunction) =>
  fn.kind === 'logicalOperator' || fn.kind === 'genericLogical';

/** Whether a function is in the library of spatial functions, which are query terms. */
const isSpatial = (info: FunctionInfo) => info.libraries.includes('spatial');

// ────────────────────────────── Types ──────────────────────────────

/**
 * The type of a value: an attribute type, `numeric` or `generic` as for
 * prototypes, `state:owner.attribute` for the options of a state attribute, or
 * `none` for a function without a result.
 */
type ValueType = PrototypeType | `state:${string}` | VectorType | 'none';

const isNumericType = (type: ValueType) =>
  type === 'integer' || type === 'real' || type === 'numeric';

/** Whether a value of one type fits where another is expected. */
function fits(value: ValueType, expected: ValueType): boolean {
  if (value === 'none') return false;
  if (value === 'generic' || expected === 'generic') return true;
  if (expected === 'vector') return isVectorType(value);
  // A vector set to a vector attribute needs items that fit; a single value fills it.
  if (isVectorType(expected)) return fits(elementType(value), elementType(expected));
  if (isVectorType(value)) return false;
  switch (expected) {
    case 'numeric':
    case 'real':
      return isNumericType(value);
    case 'integer':
      return value === 'integer' || value === 'numeric';
    default:
      return value === expected;
  }
}

/**
 * The type of a combination of values, as MetaABM's generators work out an
 * operator's result (`types.ext`, `resultType`): symbol if any is a symbol;
 * boolean if all are booleans; real if any is real; integer if all are
 * integers; otherwise numeric. Values of one state keep that state.
 */
function combine(types: readonly ValueType[]): ValueType {
  const first = types[0];
  if (first?.startsWith('state:') && types.every((t) => t === first)) return first;
  if (types.includes('symbol')) return 'symbol';
  if (types.includes('boolean')) return types.every((t) => t === 'boolean') ? 'boolean' : 'generic';
  if (types.includes('real')) return 'real';
  if (types.length > 0 && types.every((t) => t === 'integer')) return 'integer';
  return 'numeric';
}

function describeType(type: ValueType): string {
  if (isVectorType(type))
    return `a vector of ${describeType(elementType(type)).replace(/^an? /, '')}s`;
  if (type === 'vector') return 'a vector';
  if (type === 'element') return 'an item of a vector';
  if (type === 'same') return "a value of the first input's type";
  if (type.startsWith('state:')) return `an option of \`${type.slice('state:'.length)}\``;
  switch (type) {
    case 'none':
      return 'no value';
    case 'generic':
      return 'any value';
    case 'integer':
      return 'an integer';
    case 'numeric':
      return 'a number';
    case 'real':
      return 'a real number';
    default:
      return `a ${type}`;
  }
}

function literalType(literal: boolean | number | string): ValueType {
  if (typeof literal === 'boolean') return 'boolean';
  if (typeof literal === 'string') return 'symbol';
  return Number.isInteger(literal) ? 'integer' : 'real';
}

// ───────────────────────────── Checker ─────────────────────────────

type Path = readonly PropertyKey[];

function error(path: string, message: string): Diagnostic {
  return { path, severity: 'error', message };
}

/** An agent, scape or space: something that owns attributes. */
interface Owner {
  kind: 'agent' | 'scape' | 'space';
  /** Its path from the root scape, as references write it: `region.farmer`; empty for the root. */
  ref: string;
  path: Path;
  attributes: Record<string, Attribute>;
  space?: Space;
}

/** An agent or style, whose acts refer to each other by their paths within it. */
interface Actable {
  /** For messages: "agent `bug`" or "style `bugStyle2D`". */
  name: string;
  /** The agent whose acts these are (for a style, the styled agent), as its path; '' for the root scape. */
  agent: string;
  acts: Record<ActId, Act>;
  path: Path;
  /** Whether these are a style's acts. */
  style?: boolean;
}

interface ActInfo {
  /** The act's path within its agent or style: `bugRule`, `moves.step`. */
  id: ActRef;
  act: Exclude<Act, { kind: 'group' }>;
  path: Path;
}

const ROOT_KINDS: ReadonlySet<string> = new Set(ROOT_ACT_KINDS);
const SELECT_KINDS: ReadonlySet<string> = new Set([...ROOT_ACT_KINDS, 'select', 'create', 'load']);
const LOGIC_KINDS: ReadonlySet<string> = new Set(['all', 'any', 'none']);

const isRoot = (act: Act): act is RootAct => ROOT_KINDS.has(act.kind);
const isSelectLike = (act: Act): act is SelectLikeAct => SELECT_KINDS.has(act.kind);

class Checker {
  private readonly diagnostics: Diagnostic[] = [];
  readonly owners = new Map<string, Owner>();
  private readonly actables: Actable[] = [];
  /** The functions of the library, and the value methods of the suite whose names the library does not have. */
  readonly functions: ReadonlyMap<string, FunctionInfo>;
  readonly constants: ReadonlyMap<string, Constant>;
  /** Names that are both a function of the library and a value method of the suite. */
  private readonly clashes = new Set<string>();
  /** The names of the suite's value methods. */
  private readonly valueMethods = new Set<string>();

  constructor(
    private readonly model: Model,
    library: LibraryIndex,
    /** The methods of the model's suite, by name, if known. */
    readonly methods?: MethodImplementations,
  ) {
    const functions = new Map(library.functions);
    for (const [name, method] of methods ?? []) {
      if (!isValueMethod(method)) continue;
      this.valueMethods.add(name);
      if (functions.has(name)) this.clashes.add(name);
      else functions.set(name, { id: name, fn: valueMethodFunction(method), libraries: ['suite'] });
    }
    this.functions = functions;
    this.constants = library.constants;
  }

  run(): Diagnostic[] {
    this.collectScape(this.model, '', `scape \`${this.model.id}\``, []);
    this.checkSpaceMembers();
    for (const actable of this.actables) new ActChecker(this, actable).run();
    return this.diagnostics;
  }

  /** The agent type of a grid's cells, or of a sized network's nodes, by the space's path. */
  cellAgentOf(space: SpaceRef): string | undefined {
    const found = this.owners.get(space)?.space;
    return found?.kind === 'grid' || found?.kind === 'network' ? found.cells : undefined;
  }

  /**
   * Whether an agent type is in a space: one of its occupants, or its cells.
   * Undefined if that cannot be told: the space is not found, or it is a
   * network that declares neither, which holds whatever its connect acts link.
   */
  holds(space: SpaceRef, agent: AgentRef): boolean | undefined {
    const found = this.owners.get(space)?.space;
    if (!found || found.kind === 'geography') return undefined;
    const cells = found.kind === 'continuous' ? undefined : found.cells;
    if (found.kind === 'network' && cells === undefined && !found.occupants?.length) {
      return undefined;
    }
    return cells === agent || (found.occupants ?? []).includes(agent);
  }

  /** The cells and occupants of every space name agents of the model. */
  private checkSpaceMembers(): void {
    for (const owner of this.owners.values()) {
      const space = owner.space;
      if (!space || space.kind === 'geography') continue;
      if (space.kind !== 'continuous' && space.cells !== undefined) {
        this.resolveAgent(space.cells, [...owner.path, 'cells']);
      }
      space.occupants?.forEach((ref, index) =>
        this.resolveAgent(ref, [...owner.path, 'occupants', index]),
      );
    }
  }

  error(path: Path, message: string): void {
    this.diagnostics.push({ path: formatPath(path), severity: 'error', message });
  }

  warn(path: Path, message: string): void {
    this.diagnostics.push({ path: formatPath(path), severity: 'warning', message });
  }

  // ─────────────────────────── Structure ───────────────────────────

  /** Adds an owner. Siblings with the same ID are reported by {@link uniqueAmongSiblings}; the first is kept. */
  private addOwner(owner: Owner): void {
    if (!this.owners.has(owner.ref)) this.owners.set(owner.ref, owner);
  }

  private collectScape(scape: Model | Scape, ref: string, name: string, path: Path): void {
    this.collectAgent(scape, 'scape', ref, name, path);
    this.uniqueAmongSiblings(path, {
      attributes: scape.attributes,
      agents: scape.agents,
      spaces: scape.spaces,
      valueLayers: scape.valueLayers,
      styles: scape.styles,
    });
    for (const [spaceId, space] of Object.entries(scape.spaces ?? {})) {
      const spacePath = [...path, 'spaces', spaceId];
      this.addOwner({
        kind: 'space',
        ref: childRef(ref, spaceId),
        path: spacePath,
        attributes: space.attributes ?? {},
        space,
      });
      this.checkAttributes(space.attributes, spacePath);
      this.checkSpace(space, spacePath);
    }
    for (const layerId of Object.keys(scape.valueLayers ?? {})) {
      this.warn([...path, 'valueLayers', layerId], 'Value layers are not supported yet.');
    }
    for (const [agentId, agent] of Object.entries(scape.agents ?? {})) {
      const agentPath = [...path, 'agents', agentId];
      const agentRef = childRef(ref, agentId);
      const agentName = `${agent.kind} \`${agentRef}\``;
      if (agent.kind === 'scape') this.collectScape(agent, agentRef, agentName, agentPath);
      else this.collectAgent(agent, 'agent', agentRef, agentName, agentPath);
    }
  }

  private collectAgent(
    agent: Model | Scape | Agent,
    kind: 'agent' | 'scape',
    ref: string,
    name: string,
    path: Path,
  ): void {
    this.addOwner({ kind, ref, path, attributes: agent.attributes ?? {} });
    if (kind === 'agent') {
      this.uniqueAmongSiblings(path, { attributes: agent.attributes, styles: agent.styles });
    }
    this.checkAttributes(agent.attributes, path);
    this.checkExtensions(agent.extensions, path);
    this.checkExecution(agent, path);
    if (agent.acts) {
      this.actables.push({ name, agent: ref, acts: agent.acts, path: [...path, 'acts'] });
    }
    for (const [styleId, style] of Object.entries(agent.styles ?? {})) {
      const stylePath = [...path, 'styles', styleId];
      if (style.kind === 'shape') this.warn(stylePath, 'Shape styles are not supported yet.');
      if (style.acts) {
        this.actables.push({
          name: `style \`${styleId}\` of ${name}`,
          agent: ref,
          acts: style.acts,
          path: [...stylePath, 'acts'],
          style: true,
        });
      }
    }
  }

  /** R14: the rules named by an agent's execution settings are its own rule, schedule or diffuse acts, each once. */
  private checkExecution(agent: Model | Scape | Agent, path: Path): void {
    const rules = agent.execution?.rules;
    if (!rules) return;
    const kinds = new Map<string, string>();
    const visit = (members: Record<ActId, Act>, prefix: string) => {
      for (const [actId, act] of Object.entries(members)) {
        if (act.kind === 'group') visit(act.members, `${prefix}${actId}.`);
        else kinds.set(`${prefix}${actId}`, act.kind);
      }
    };
    if (agent.acts) visit(agent.acts, '');
    const seen = new Set<string>();
    rules.forEach((actId, index) => {
      const at = [...path, 'execution', 'rules', index];
      const kind = kinds.get(actId);
      if (kind === undefined) {
        const owner = 'kind' in agent && agent.kind === 'agent' ? 'agent' : 'scape';
        this.error(at, `\`${actId}\` is not an act of this ${owner}.`);
      } else if (kind !== 'rule' && kind !== 'schedule' && kind !== 'diffuse') {
        this.error(
          at,
          `\`${actId}\` is not a rule, schedule or diffuse act, which are what run each period.`,
        );
      } else if (seen.has(actId)) {
        this.error(at, `\`${actId}\` is listed twice.`);
      }
      seen.add(actId);
    });
  }

  /** R1: the IDs of an element's children are unique, across all the records that hold them. */
  private uniqueAmongSiblings(path: Path, records: Record<string, object | undefined>): void {
    const seen = new Map<string, string>();
    for (const [field, record] of Object.entries(records)) {
      for (const childId of Object.keys(record ?? {})) {
        const earlier = seen.get(childId);
        if (earlier !== undefined) {
          this.error(
            [...path, field, childId],
            `\`${childId}\` is already the ID of one of this element's ${earlier}. IDs are unique among siblings.`,
          );
        } else {
          seen.set(childId, field);
        }
      }
    }
  }

  private checkExtensions(extensions: readonly Extension[] | undefined, path: Path): void {
    extensions?.forEach((extension, index) =>
      this.warn(
        [...path, 'extensions', index],
        `Extensions (here \`${extension.kind}\`) are not supported yet.`,
      ),
    );
  }

  private checkAttributes(attributes: Record<string, Attribute> | undefined, path: Path): void {
    for (const [attributeId, attribute] of Object.entries(attributes ?? {})) {
      const at = [...path, 'attributes', attributeId];
      this.checkExtensions(attribute.extensions, at);
      if (attribute.type === 'state') {
        if (
          attribute.defaultOption !== undefined &&
          !Object.hasOwn(attribute.options, attribute.defaultOption)
        ) {
          this.error(
            [...at, 'defaultOption'],
            `\`${attribute.defaultOption}\` is not an option of this attribute. Its options are ${list(Object.keys(attribute.options))}.`,
          );
        }
        continue;
      }
      const numeric = attribute.type === 'integer' || attribute.type === 'real';
      if (typeof attribute.size === 'string') {
        const found = this.resolveAttribute(attribute.size, [...at, 'size']);
        if (found) {
          const sizing = found.attribute;
          if (
            sizing.type !== 'integer' ||
            sizing.size !== undefined ||
            attribute.size.includes('.')
          ) {
            this.error(
              [...at, 'size'],
              `The size of a vector is a number or an integer attribute of the model; \`${attribute.size}\` is ${attribute.size.includes('.') ? 'not of the model' : describeAttributeType(sizing)}.`,
            );
          }
        }
        if (attribute.itemLabels !== undefined || Array.isArray(attribute.default)) {
          this.error(
            [...at, attribute.itemLabels !== undefined ? 'itemLabels' : 'default'],
            'A vector sized by an attribute has one default for every item, and no item labels, since its size is not known until the run is built.',
          );
        }
      } else if (
        attribute.itemLabels !== undefined &&
        attribute.itemLabels.length !== (attribute.size ?? 0)
      ) {
        this.error(
          [...at, 'itemLabels'],
          attribute.size === undefined
            ? 'Item labels are for a vector: give the attribute a `size`.'
            : `The vector has ${attribute.size} items, and ${attribute.itemLabels.length} labels are given.`,
        );
      }
      if (attribute.size !== undefined && attribute.gatherData) {
        this.error(
          [...at, 'gatherData'],
          'A vector does not gather data: gather data on the single values worked out from it.',
        );
      }
      const defaults = Array.isArray(attribute.default)
        ? attribute.default
        : attribute.default === undefined
          ? []
          : [attribute.default];
      if (Array.isArray(attribute.default)) {
        if (attribute.size === undefined) {
          this.error(
            [...at, 'default'],
            'A list of defaults is for a vector: give the attribute a `size`.',
          );
        } else if (
          typeof attribute.size === 'number' &&
          attribute.default.length !== attribute.size
        ) {
          this.error(
            [...at, 'default'],
            `The vector has ${attribute.size} items, and ${attribute.default.length} defaults are given.`,
          );
        }
      }
      defaults.forEach((value, item) => {
        const found = literalType(value);
        if (!fits(found, attribute.type) || (attribute.type === 'integer' && found !== 'integer')) {
          this.error(
            Array.isArray(attribute.default) ? [...at, 'default', item] : [...at, 'default'],
            `The default must be ${describeType(attribute.type)}; found ${JSON.stringify(value)}.`,
          );
        }
      });
      for (const bound of ['min', 'max'] as const) {
        const limit = attribute[bound];
        if (limit === undefined) continue;
        if (!numeric) {
          this.error([...at, bound], `Only integer and real attributes have a \`${bound}\`.`);
        } else if (attribute.type === 'integer' && !Number.isInteger(limit)) {
          this.error(
            [...at, bound],
            `The \`${bound}\` of an integer attribute must be an integer.`,
          );
        }
      }
      if (!numeric) continue;
      const { min, max } = attribute;
      if (min !== undefined && max !== undefined && min > max) {
        this.error([...at, 'max'], `\`max\` (${max}) is less than \`min\` (${min}).`);
      }
      for (const value of defaults) {
        if (typeof value !== 'number') continue;
        if (min !== undefined && value < min) {
          this.error([...at, 'default'], `The default (${value}) is less than \`min\` (${min}).`);
        }
        if (max !== undefined && value > max) {
          this.error([...at, 'default'], `The default (${value}) is more than \`max\` (${max}).`);
        }
      }
    }
  }

  private checkSpace(space: Space, path: Path): void {
    if (space.kind === 'geography') {
      this.warn(path, 'Geography spaces are not supported yet.');
      return;
    }
    if (space.kind === 'network') {
      const own = space.attributes ?? {};
      if (space.size !== undefined) {
        const attribute = own[space.size];
        if (!attribute) {
          this.error(
            [...path, 'size'],
            `\`${space.size}\` is not an attribute of this space. A size names one of the space's own attributes${suggestion(space.size, Object.keys(own))}.`,
          );
        } else if (attribute.type !== 'integer' || attribute.size !== undefined) {
          this.error(
            [...path, 'size'],
            `The size \`${space.size}\` must be an integer; it is ${describeAttributeType(attribute)}.`,
          );
        }
      } else {
        if (space.multiOccupant !== undefined) {
          this.error(
            [...path, 'multiOccupant'],
            'Only a network with a size has nodes of its own for agents to stand on.',
          );
        }
        if (space.cells !== undefined) {
          this.error(
            [...path, 'cells'],
            'Only a network with a size has nodes of its own to fill; without one its nodes are its occupants.',
          );
        }
      }
      return;
    }
    const attributes = space.attributes ?? {};
    space.dimensions.forEach((dimension, index) => {
      const at = [...path, 'dimensions', index];
      const attribute = attributes[dimension];
      if (!attribute) {
        this.error(
          at,
          `\`${dimension}\` is not an attribute of this space. A dimension names one of the space's own attributes${suggestion(dimension, Object.keys(attributes))}.`,
        );
      } else if (
        (attribute.type !== 'state' && attribute.size !== undefined) ||
        (space.kind === 'grid'
          ? attribute.type !== 'integer'
          : !isNumericType(attribute.type as ValueType))
      ) {
        this.error(
          at,
          `The size \`${dimension}\` must be ${space.kind === 'grid' ? 'an integer' : 'an integer or a real'}; it is ${describeAttributeType(attribute)}.`,
        );
      }
    });
    const rule = space.borderRule;
    if (rule !== undefined && typeof rule !== 'string') {
      const at = [...path, 'borderRule', 'periodic'];
      const attribute = attributes[rule.periodic];
      if (!attribute) {
        this.error(
          at,
          `\`${rule.periodic}\` is not an attribute of this space. A border rule names one of the space's own attributes${suggestion(rule.periodic, Object.keys(attributes))}.`,
        );
      } else if (attribute.type !== 'boolean') {
        this.error(
          at,
          `The border rule's \`${rule.periodic}\` must be a boolean: the space is periodic while it is true and aperiodic while it is false. It is ${describeAttributeType(attribute)}.`,
        );
      }
    }
  }

  // ─────────────────────────── Resolution ───────────────────────────

  /** The attribute a reference names, without reporting anything. */
  findAttribute(ref: AttributeRef): { owner: Owner; attribute: Attribute } | undefined {
    const [ownerRef, attributeId] = splitLast(ref);
    const owner = this.owners.get(ownerRef);
    const attribute = owner?.attributes[attributeId];
    return owner && attribute ? { owner, attribute } : undefined;
  }

  /** Resolves an attribute reference, reporting at `path` if it does not resolve. */
  resolveAttribute(
    ref: AttributeRef,
    path: Path,
  ): { owner: Owner; attribute: Attribute } | undefined {
    const [ownerRef, attributeId] = splitLast(ref);
    const owner = this.owners.get(ownerRef);
    if (!owner) {
      this.error(
        path,
        `\`${ownerRef}\` is not an agent, scape or space of this model${suggestion(ownerRef, this.ownerRefs())}. An attribute is written as the path of its owner from the root scape, then its ID.`,
      );
      return undefined;
    }
    const attribute = owner.attributes[attributeId];
    if (!attribute) {
      this.error(
        path,
        `${capitalize(describeOwner(owner))} has no attribute \`${attributeId}\`${suggestion(attributeId, Object.keys(owner.attributes))}.`,
      );
      return undefined;
    }
    return { owner, attribute };
  }

  /** Resolves the path of an agent or scape. */
  resolveAgent(ref: AgentRef, path: Path): Owner | undefined {
    const owner = ref === '' ? undefined : this.owners.get(ref);
    if (owner && owner.kind !== 'space') return owner;
    this.error(
      path,
      owner
        ? `\`${ref}\` is a space; an agent or scape is expected here.`
        : `\`${ref}\` is not an agent or scape of this model${suggestion(ref, this.ownerRefs('agent', 'scape'))}. Agents are written as their path from the root scape.`,
    );
    return undefined;
  }

  /** Resolves the path of a space, of one of the given kinds if any are given. */
  resolveSpace(ref: SpaceRef, path: Path, ...kinds: Space['kind'][]): Space | undefined {
    const owner = this.owners.get(ref);
    if (!owner?.space) {
      this.error(
        path,
        owner && ref !== ''
          ? `\`${ref}\` is ${owner.kind === 'agent' ? 'an agent' : 'a scape'}; a space is expected here.`
          : `\`${ref}\` is not a space of this model${suggestion(ref, this.ownerRefs('space'))}. Spaces are written as their path from the root scape.`,
      );
      return undefined;
    }
    if (kinds.length > 0 && !kinds.includes(owner.space.kind)) {
      this.error(
        path,
        `\`${ref}\` is a ${owner.space.kind} space; ${kinds.map((k) => `a ${k} space`).join(' or ')} is expected here.`,
      );
      return undefined;
    }
    return owner.space;
  }

  private ownerRefs(...kinds: Owner['kind'][]): string[] {
    return [...this.owners.values()]
      .filter((o) => o.ref !== '' && (kinds.length === 0 || kinds.includes(o.kind)))
      .map((o) => o.ref);
  }

  resolveFunction(id: string, path: Path): FunctionInfo | undefined {
    if (this.clashes.has(id)) {
      this.error(
        path,
        `\`${id}\` is both a function of the library and a value method of the suite's methods; the value method needs another name.`,
      );
      return undefined;
    }
    const info = this.functions.get(id);
    if (!info) {
      const where = this.methods ? 'the library or a value method of the suite' : 'the library';
      this.error(
        path,
        `\`${id}\` is not a function of ${where}${suggestion(id, [...this.functions.keys()])}.`,
      );
    }
    return info;
  }

  resolveConstant(id: string, path: Path): Constant | undefined {
    const constant = this.constants.get(id);
    if (!constant) {
      this.error(
        path,
        `\`${id}\` is not a constant of the library${suggestion(id, [...this.constants.keys()])}.`,
      );
    }
    return constant;
  }

  /** The type of an attribute's values. */
  attributeType(ref: AttributeRef, attribute: Attribute): ValueType {
    if (attribute.type === 'state') return `state:${ref}`;
    return attribute.size !== undefined ? vectorOf(attribute.type) : attribute.type;
  }
}

/** Checks the acts of one agent or style. */
class ActChecker {
  /** The acts, by their paths within the agent or style. */
  private readonly acts = new Map<ActRef, ActInfo>();
  private readonly groups = new Set<ActRef>();
  private readonly sources = new Map<ActRef, ActRef[]>();
  private readonly upstreamCache = new Map<ActRef, ReadonlySet<ActRef>>();
  private readonly resultTypes = new Map<ActRef, ValueType>();
  private readonly computing = new Set<ActRef>();
  /** The acts some root act's flow reaches. */
  private readonly reached = new Set<ActRef>();
  /**
   * The evaluates named in the inputs of acts that run, whether or not a flow
   * reaches them: each is worked out where it is named (AMF's generator wrote
   * an evaluate's expression into the act that named it, unless the evaluate
   * was on the act's path).
   */
  private readonly named = new Set<ActRef>();

  constructor(
    private readonly checker: Checker,
    private readonly actable: Actable,
  ) {}

  run(): void {
    this.collect(this.actable.acts, '', this.actable.path);
    for (const info of this.acts.values()) this.checkReferences(info);
    this.checkAcyclic();
    this.checkReachable();
    for (const info of this.acts.values()) this.checkFlow(info);
    for (const info of this.acts.values()) this.checkReads(info);
    for (const info of this.acts.values()) this.checkOccupancy(info);
    this.checkSelections();
  }

  private collect(members: Record<ActId, Act>, prefix: string, path: Path): void {
    for (const [key, act] of Object.entries(members)) {
      const at = [...path, key];
      const id = childRef(prefix, key);
      if (act.kind === 'group') {
        this.groups.add(id);
        this.collect(act.members, id, [...at, 'members']);
        continue;
      }
      this.acts.set(id, { id, act, path: at });
      this.sources.set(id, this.sources.get(id) ?? []);
      for (const target of act.targets ?? []) {
        this.sources.set(target, [...(this.sources.get(target) ?? []), id]);
      }
    }
  }

  // ─────────────────────────── References ───────────────────────────

  /** Resolves an act ID within this agent or style, reporting at `path` if it does not resolve. */
  private resolveAct(id: ActId, path: Path): ActInfo | undefined {
    const info = this.acts.get(id);
    if (!info) {
      this.checker.error(
        path,
        `\`${id}\` is not an act of ${this.actable.name}${suggestion(id, [...this.acts.keys()])}. Acts refer to acts of the same agent or style, by their path within it.`,
      );
    }
    return info;
  }

  /** Resolves an act ID that must name a select, create or root act. */
  private resolveSelection(id: ActId, path: Path): ActInfo | undefined {
    const info = this.resolveAct(id, path);
    if (info && !isSelectLike(info.act)) {
      this.checker.error(
        path,
        `\`${id}\` is a ${info.act.kind} act; a select, create or root act is expected here.`,
      );
      return undefined;
    }
    return info;
  }

  private checkReferences({ id, act, path }: ActInfo): void {
    const checker = this.checker;
    act.targets?.forEach((target, index) => {
      const at = [...path, 'targets', index];
      if (this.acts.has(target)) {
        const targetAct = this.acts.get(target)!.act;
        if (isRoot(targetAct)) {
          checker.error(
            at,
            `\`${target}\` is a ${targetAct.kind} act, which starts its own flow; nothing flows into a root act.`,
          );
        }
      } else if (this.groups.has(target)) {
        checker.error(at, `\`${target}\` is a group; a flow goes to acts, not groups.`);
      } else {
        this.resolveAct(target, at);
      }
      if (target === id) checker.error(at, 'An act cannot target itself. Flows are acyclic.');
    });
    if ('selected' in act && act.selected !== undefined) {
      this.resolveSelection(act.selected, [...path, 'selected']);
    }
    switch (act.kind) {
      case 'rule':
      case 'schedule':
        if (act.space !== undefined) checker.resolveSpace(act.space, [...path, 'space']);
        if (act.pick !== undefined) this.checkPick(act.pick, [...path, 'pick']);
        break;
      case 'build':
      case 'initialize':
      case 'perform':
        if (act.space !== undefined) checker.resolveSpace(act.space, [...path, 'space']);
        break;
      case 'watch':
      case 'derive':
        if (act.space !== undefined) checker.resolveSpace(act.space, [...path, 'space']);
        checker.resolveAttribute(act.attribute, [...path, 'attribute']);
        break;
      case 'diffuse':
        if (act.space !== undefined) checker.resolveSpace(act.space, [...path, 'space']);
        for (const field of ['diffused', 'diffusionRate', 'evaporationRate'] as const) {
          const ref = act[field];
          if (ref === undefined) continue;
          const resolved = checker.resolveAttribute(ref, [...path, field]);
          if (resolved && !isNumericType(checker.attributeType(ref, resolved.attribute))) {
            checker.error(
              [...path, field],
              `\`${ref}\` must be an integer or real attribute; it is ${describeAttributeType(resolved.attribute)}.`,
            );
          }
        }
        break;
      case 'select':
        if (act.agent !== undefined) checker.resolveAgent(act.agent, [...path, 'agent']);
        if (act.space !== undefined) checker.resolveSpace(act.space, [...path, 'space']);
        break;
      case 'create':
      case 'load':
        checker.resolveAgent(act.agent, [...path, 'agent']);
        if (act.space !== undefined) checker.resolveSpace(act.space, [...path, 'space']);
        if (act.agentCount !== undefined) {
          this.checkValue(act.agentCount, [...path, 'agentCount'], 'numeric', 'The count');
        }
        if (act.kind === 'load') checker.warn(path, 'Loading agents is not supported yet.');
        else if (act.shape !== undefined)
          checker.warn([...path, 'shape'], 'Shaped agents are not supported yet.');
        break;
      case 'query':
      case 'evaluate':
        this.checkSink(act, path);
        break;
      case 'set': {
        const resolved = checker.resolveAttribute(act.attribute, [...path, 'attribute']);
        const expected = resolved
          ? checker.attributeType(act.attribute, resolved.attribute)
          : 'generic';
        this.checkValue(act.parameter, [...path, 'parameter'], expected, `\`${act.attribute}\``);
        break;
      }
      case 'move':
        if (act.destination !== undefined) {
          this.resolveSelection(act.destination, [...path, 'destination']);
        }
        if ((act.destination === undefined) === (act.heading === undefined)) {
          checker.error(
            path,
            'A move has a destination to move to, or a heading to move along, and not both.',
          );
        }
        if (act.heading !== undefined) {
          this.checkValue(act.heading, [...path, 'heading'], 'numeric', 'The heading');
        }
        if (act.distance !== undefined) {
          this.checkValue(act.distance, [...path, 'distance'], 'numeric', 'The distance');
        }
        break;
      case 'connect':
      case 'replace':
        this.resolveSelection(act.destination, [...path, 'destination']);
        checker.resolveSpace(act.within, [...path, 'within'], 'network');
        break;
      case 'disconnect':
        checker.resolveSpace(act.within, [...path, 'within'], 'network');
        if (act.destination !== undefined) {
          this.resolveSelection(act.destination, [...path, 'destination']);
        }
        break;
      case 'cause': {
        const result = this.resolveAct(act.result, [...path, 'result']);
        if (result && !isRoot(result.act)) {
          checker.error(
            [...path, 'result'],
            `\`${act.result}\` is a ${result.act.kind} act; a cause runs a root act.`,
          );
        }
        break;
      }
      case 'method': {
        // Implemented by the suite's method of the act's own name (R21), if the
        // suite's methods are known.
        const methods = checker.methods;
        if (!methods) break;
        const name = id.slice(id.lastIndexOf('.') + 1);
        const hasBody = act.body !== undefined && act.body.trim() !== '';
        const implementation = methods.get(name);
        if (isValueMethod(implementation)) {
          checker.error(
            path,
            `\`${name}\` of the suite's methods is a value method, which an evaluate calls; a method act needs a method implementation (defineMethod).`,
          );
        } else if (implementation !== undefined && !isMethodImplementation(implementation)) {
          checker.error(path, `\`${name}\` of the suite's methods is not a method implementation.`);
        } else if (implementation !== undefined && hasBody) {
          checker.error(
            [...path, 'body'],
            `The suite's methods implement \`${name}\`, so the method holds no body.`,
          );
        } else if (implementation === undefined && !hasBody) {
          checker.error(
            path,
            `The method \`${name}\` has no implementation: the suite's methods export no \`${name}\`, and the act holds no body.`,
          );
        }
        break;
      }
      case 'leave':
      case 'die':
      case 'all':
      case 'any':
      case 'none':
        break;
    }
  }

  /**
   * A rule's or schedule's `pick`: a whole number, or an integer attribute of
   * the model or of a scape that holds the agent, which is the same for all of
   * its agents. Not for a style, whose rules say how every agent looks.
   */
  private checkPick(pick: PickCount, path: Path): void {
    const checker = this.checker;
    if (this.actable.style) {
      checker.error(
        path,
        'A style draws every agent, so its rules run for all of them: a style rule has no `pick`.',
      );
      return;
    }
    if (typeof pick === 'number') {
      if (!Number.isInteger(pick) || pick < 0) {
        checker.error(
          path,
          `\`pick\` is how many agents the rule runs for: a whole number, not ${pick}.`,
        );
      }
      return;
    }
    const resolved = checker.resolveAttribute(pick.attribute, [...path, 'attribute']);
    if (!resolved) return;
    const { owner, attribute } = resolved;
    const agent = this.actable.agent;
    const encloses =
      owner.kind === 'scape' &&
      (owner.ref === '' || agent === owner.ref || agent.startsWith(`${owner.ref}.`));
    if (!encloses) {
      checker.error(
        [...path, 'attribute'],
        `\`${pick.attribute}\` is not an attribute of the model or of a scape that holds ${agent === '' ? 'the root scape' : `\`${agent}\``}, so it is not the same for all the agents the rule picks from.`,
      );
    } else if (checker.attributeType(pick.attribute, attribute) !== 'integer') {
      checker.error(
        [...path, 'attribute'],
        `\`${pick.attribute}\` must be an integer attribute, a count of agents; it is ${describeAttributeType(attribute)}.`,
      );
    }
  }

  // ───────────────────────────── Sinks ─────────────────────────────

  private checkSink(act: Extract<Act, { kind: 'query' | 'evaluate' }>, path: Path): void {
    const checker = this.checker;
    const info = checker.resolveFunction(act.function, [...path, 'function']);
    if (!info) return;
    const { fn } = info;
    if (act.kind === 'query' && !isLogicalFunction(fn)) {
      checker.error(
        [...path, 'function'],
        `\`${act.function}\` is not a logical function, so it cannot be a query; use an evaluate for its value.`,
      );
    }
    if (act.kind === 'evaluate' && isSpatial(info) && isLogicalFunction(fn)) {
      checker.error(
        [...path, 'function'],
        `\`${act.function}\` is a spatial query term; use it in a query, not an evaluate.`,
      );
    }
    const prototypes = Object.entries(fn.inputs ?? {});
    const inputs = act.inputs ?? [];
    const required = prototypes.filter(([, p]) => !p.optional).length;
    if (inputs.length < required || inputs.length > prototypes.length) {
      const count =
        required === prototypes.length ? `${required}` : `${required} to ${prototypes.length}`;
      const names =
        prototypes.length > 0 ? ` (${prototypes.map(([inputId]) => inputId).join(', ')})` : '';
      checker.error(
        [...path, 'inputs'],
        `\`${act.function}\` takes ${count} input${prototypes.length === 1 ? '' : 's'}${names}; this ${act.kind} has ${inputs.length}.`,
      );
    }
    inputs.forEach((input, index) => {
      const at = [...path, 'inputs', index];
      const entry = prototypes[index];
      if (!entry) {
        this.checkInputReferences(input, at);
        return;
      }
      this.checkInput(input, entry, at, act.function);
    });
  }

  private checkInputReferences(input: Input, path: Path): void {
    if ('multiValue' in input) {
      input.multiValue.forEach((ref, index) =>
        this.checker.resolveAttribute(ref, [...path, 'multiValue', index]),
      );
    } else {
      this.checkValue(input, path, 'generic', '');
    }
  }

  private checkInput(
    input: Input,
    [prototypeId, prototype]: [string, Prototype],
    path: Path,
    functionId: string,
  ): void {
    const name = `Input \`${prototypeId}\` of \`${functionId}\``;
    if ('multiValue' in input) {
      if (!prototype.multiple) {
        this.checker.error(path, `${name} takes a single value, not a multi-value.`);
      }
      input.multiValue.forEach((ref, index) => {
        const at = [...path, 'multiValue', index];
        const resolved = this.checker.resolveAttribute(ref, at);
        if (!resolved || !prototype.multiple) return;
        const type = this.checker.attributeType(ref, resolved.attribute);
        if (!fits(type, prototype.type)) {
          this.checker.error(
            at,
            `${name} lists attributes holding ${describeType(prototype.type)}; \`${ref}\` holds ${describeType(type)}.`,
          );
        }
      });
      return;
    }
    if (prototype.multiple) {
      this.checker.error(path, `${name} takes a multi-value: a list of attributes.`);
      this.checkValue(input, path, 'generic', name);
      return;
    }
    const fn = this.checker.functions.get(functionId)?.fn;
    this.checkValue(input, path, prototype.type, name, fn !== undefined && isLiftable(fn));
  }

  // ───────────────────────────── Values ─────────────────────────────

  /**
   * Resolves the references of a value and checks that its type fits
   * `expected`. `subject` names the place the value goes, for messages.
   */
  private checkValue(
    value: Value,
    path: Path,
    expected: ValueType,
    subject: string,
    lifted = false,
  ): void {
    const found = this.valueType(value, path, true);
    if ('attribute' in value && value.selected !== undefined) {
      this.resolveSelection(value.selected, [...path, 'selected']);
    }
    // Where a function applies to each item of a vector, a vector fits for its items.
    const type = lifted && found !== undefined ? elementType(found) : found;
    if (type === undefined || fits(type, expected)) return;
    this.checker.error(
      path,
      `${subject} takes ${describeType(expected)}; ${describeValue(value)} is ${describeType(type)}.`,
    );
  }

  /** The type of a value, or undefined if it does not resolve (reported if `report`). */
  private valueType(value: Value, path: Path, report: boolean): ValueType | undefined {
    const checker = this.checker;
    if ('literal' in value) {
      const found = literalType(value.literal);
      if (value.type === undefined) return found;
      const fitsDeclared = value.type === 'integer' ? found === 'integer' : fits(found, value.type);
      if (!fitsDeclared && report) {
        checker.error(
          [...path, 'literal'],
          `${JSON.stringify(value.literal)} is not ${describeType(value.type)}.`,
        );
      }
      return value.type;
    }
    if ('attribute' in value) {
      if (!report) {
        const found = checker.findAttribute(value.attribute);
        return found ? checker.attributeType(value.attribute, found.attribute) : undefined;
      }
      const resolved = checker.resolveAttribute(value.attribute, [...path, 'attribute']);
      return resolved ? checker.attributeType(value.attribute, resolved.attribute) : undefined;
    }
    if ('option' in value) {
      const [ref, optionId] = splitLast(value.option);
      if (!report) {
        return checker.findAttribute(ref)?.attribute.type === 'state' ? `state:${ref}` : undefined;
      }
      const resolved = checker.resolveAttribute(ref, [...path, 'option']);
      if (!resolved) return undefined;
      if (resolved.attribute.type !== 'state') {
        checker.error(
          [...path, 'option'],
          `\`${ref}\` is not a state attribute, so it has no options.`,
        );
        return undefined;
      }
      if (!Object.hasOwn(resolved.attribute.options, optionId)) {
        checker.error(
          [...path, 'option'],
          `\`${ref}\` has no option \`${optionId}\`${suggestion(optionId, Object.keys(resolved.attribute.options))}.`,
        );
        return undefined;
      }
      return `state:${ref}`;
    }
    if ('constant' in value) {
      const constant = report
        ? checker.resolveConstant(value.constant, [...path, 'constant'])
        : checker.constants.get(value.constant);
      return constant?.type;
    }
    const info = report
      ? this.resolveAct(value.evaluate, [...path, 'evaluate'])
      : this.acts.get(value.evaluate);
    if (!info) return undefined;
    if (info.act.kind !== 'evaluate') {
      if (report) {
        checker.error(
          [...path, 'evaluate'],
          `\`${value.evaluate}\` is a ${info.act.kind} act; only an evaluate has a value.`,
        );
      }
      return undefined;
    }
    return this.resultType(info);
  }

  /**
   * The type of an evaluate's result, as MetaABM's generators work it out: a
   * logical function gives a boolean; a function with a concrete output type
   * gives that; otherwise the inputs decide.
   */
  private resultType(info: ActInfo): ValueType {
    const cached = this.resultTypes.get(info.id);
    if (cached) return cached;
    if (this.computing.has(info.id) || info.act.kind !== 'evaluate') return 'generic';
    this.computing.add(info.id);
    const fn = this.checker.functions.get(info.act.function)?.fn;
    let type: ValueType;
    const declared = fn && declaredResultType(fn);
    if (!fn) {
      type = 'generic';
    } else if (declared) {
      type = declared;
    } else {
      const types = (info.act.inputs ?? []).map((input): ValueType => {
        if (!('multiValue' in input)) return this.valueType(input, info.path, false) ?? 'generic';
        return combine(
          input.multiValue.map((ref) => {
            const found = this.checker.findAttribute(ref);
            return found ? this.checker.attributeType(ref, found.attribute) : 'generic';
          }),
        );
      });
      const first = types.find(isVectorType);
      const output = fn.kind === 'genericFunction' ? fn.output : undefined;
      if (output?.type === 'vector') {
        type = first ?? vectorOf(combine(types));
      } else if (output?.type === 'element') {
        type = first ? elementType(first) : 'generic';
      } else if (output?.type === 'same') {
        type = types[0] ?? 'generic';
      } else {
        let single: ValueType;
        if (isLogicalFunction(fn)) single = 'boolean';
        else if (fn.kind === 'genericFunction' && !output) single = 'none';
        else if (output && output.type !== 'numeric' && output.type !== 'generic') {
          single = output.type;
        } else {
          single = combine(types.map(elementType));
        }
        type = first && single !== 'none' && isLiftable(fn) ? vectorOf(single) : single;
      }
    }
    this.computing.delete(info.id);
    this.resultTypes.set(info.id, type);
    return type;
  }

  // ────────────────────────────── Flow ──────────────────────────────

  private checkAcyclic(): void {
    const state = new Map<ActId, 'visiting' | 'done'>();
    const stack: ActId[] = [];
    const visit = (id: ActId) => {
      state.set(id, 'visiting');
      stack.push(id);
      const info = this.acts.get(id)!;
      info.act.targets?.forEach((target, index) => {
        if (!this.acts.has(target) || target === id) return;
        const seen = state.get(target);
        if (seen === 'visiting') {
          const cycle = [...stack.slice(stack.indexOf(target)), target];
          this.checker.error(
            [...info.path, 'targets', index],
            `This flow loops back: ${cycle.map((c) => `\`${c}\``).join(' → ')}. Flows are acyclic; repetition comes from rules, selections of all agents, and cause.`,
          );
        } else if (seen === undefined) {
          visit(target);
        }
      });
      stack.pop();
      state.set(id, 'done');
    };
    for (const id of this.acts.keys()) if (!state.has(id)) visit(id);
  }

  private checkReachable(): void {
    const reached = this.reached;
    const pending = [...this.acts.values()]
      .filter((info) => isRoot(info.act))
      .map((info) => info.id);
    while (pending.length > 0) {
      const id = pending.pop()!;
      if (reached.has(id)) continue;
      reached.add(id);
      for (const target of this.acts.get(id)?.act.targets ?? []) {
        if (this.acts.has(target)) pending.push(target);
      }
    }
    const naming = [...reached];
    while (naming.length > 0) {
      const act = this.acts.get(naming.pop()!)?.act;
      for (const value of act ? valuesOf(act) : []) {
        if (!('evaluate' in value) || this.named.has(value.evaluate)) continue;
        if (this.acts.get(value.evaluate)?.act.kind !== 'evaluate') continue;
        this.named.add(value.evaluate);
        naming.push(value.evaluate);
      }
    }
    for (const info of this.acts.values()) {
      if (reached.has(info.id) || this.named.has(info.id)) continue;
      this.checker.error(
        info.path,
        'No root act is upstream of this act, so it never runs. Make it a target of an act in a flow that starts at a rule, initialize or other root act, or name it in an input of one that does.',
      );
    }
  }

  /** Every act upstream of an act: those whose flows reach it. */
  private upstream(id: ActId): ReadonlySet<ActId> {
    const cached = this.upstreamCache.get(id);
    if (cached) return cached;
    const found = new Set<ActId>();
    const pending = [...(this.sources.get(id) ?? [])];
    while (pending.length > 0) {
      const source = pending.pop()!;
      if (found.has(source) || !this.acts.has(source)) continue;
      found.add(source);
      pending.push(...(this.sources.get(source) ?? []));
    }
    this.upstreamCache.set(id, found);
    return found;
  }

  /** Reports a selection or evaluate named at `path` that is not upstream of the act `id`. */
  private requireUpstream(id: ActId, ref: ActId, path: Path, what: string): void {
    if (!this.acts.has(ref) || ref === id || this.upstream(id).has(ref)) return;
    this.checker.error(path, `\`${ref}\` is not upstream of this act. ${what}`);
  }

  /**
   * Reports an evaluate named at `path` in an input of the act `id` that cannot
   * be worked out there. An evaluate is a reference to a value of a
   * relationship, not a variable: on the act's path it is the value worked out
   * there, and elsewhere it is worked out where it is named, on what its
   * selection is bound to there. So its selection, and those of the evaluates
   * and attributes it reads, must be the act's own or upstream of it.
   */
  private requireBound(id: ActId, ref: ActId, path: Path, seen = new Set<ActId>()): void {
    if (seen.has(ref)) return;
    seen.add(ref);
    const info = this.acts.get(ref);
    if (!info || ref === id || this.upstream(id).has(ref)) return;
    if (info.act.kind !== 'evaluate') return;
    const bound = (selection: ActId | undefined) =>
      selection === undefined || selection === id || this.upstream(id).has(selection);
    const evaluate = info.act;
    if (!bound(evaluate.selected)) {
      this.checker.error(
        path,
        `\`${ref}\` works on \`${evaluate.selected}\`, which is not bound at this act. An evaluate named in an input is worked out where it is named, on what its selection is bound to there: its selection must be this act's or one upstream of it.`,
      );
      return;
    }
    for (const value of valuesOf(evaluate)) {
      if ('evaluate' in value) this.requireBound(id, value.evaluate, path, seen);
      else if ('attribute' in value && !bound(value.selected)) {
        this.checker.error(
          path,
          `\`${ref}\` reads \`${value.attribute}\` of \`${value.selected}\`, which is not bound at this act.`,
        );
      }
    }
  }

  /** Selections and values must come from upstream: they are bound only on the flows that pass through them. */
  private checkFlow({ id, act, path }: ActInfo): void {
    // An act no flow reaches is already reported; what is upstream of it says nothing more.
    if (!this.reached.has(id)) return;
    const SELECTION = 'A selection is bound only on the flows that pass through it.';
    if ('selected' in act && act.selected !== undefined) {
      this.requireUpstream(id, act.selected, [...path, 'selected'], SELECTION);
    }
    for (const [value, at] of valuesWithPaths(act, path)) {
      if ('evaluate' in value) this.requireBound(id, value.evaluate, [...at, 'evaluate']);
      if (
        'attribute' in value &&
        value.selected !== undefined &&
        value.selected !== ('selected' in act ? act.selected : undefined)
      ) {
        this.requireUpstream(id, value.selected, [...at, 'selected'], SELECTION);
      }
    }
    if (
      act.kind === 'move' ||
      act.kind === 'connect' ||
      act.kind === 'replace' ||
      act.kind === 'disconnect'
    ) {
      if (act.destination !== undefined) {
        this.requireUpstream(id, act.destination, [...path, 'destination'], SELECTION);
      }
    }
    if (LOGIC_KINDS.has(act.kind)) {
      (this.sources.get(id) ?? []).forEach((source) => {
        const sourceAct = this.acts.get(source)?.act;
        if (sourceAct && sourceAct.kind !== 'query' && !LOGIC_KINDS.has(sourceAct.kind)) {
          this.checker.error(
            path,
            `\`${source}\` (a ${sourceAct.kind} act) flows into this ${act.kind} act. Logic acts combine queries and other logic acts.`,
          );
        }
      });
    }
  }

  /**
   * An agent type is selected, placed or moved only in a space it is in: one
   * that names it among its occupants or as its cells.
   */
  private checkOccupancy({ act, path }: ActInfo): void {
    const outside = (space: SpaceRef, agent: AgentRef) =>
      this.checker.holds(space, agent) === false;
    const message = (space: SpaceRef, agent: AgentRef) =>
      `\`${agent}\` is not in \`${space}\`: the space names it neither among its occupants nor as its cells.`;
    if (act.kind === 'select' && act.agent !== undefined && act.space !== undefined) {
      if (outside(act.space, act.agent)) {
        this.checker.error([...path, 'agent'], message(act.space, act.agent));
      }
    } else if ((act.kind === 'create' || act.kind === 'load') && act.space !== undefined) {
      if (outside(act.space, act.agent)) {
        this.checker.error([...path, 'space'], message(act.space, act.agent));
      }
    } else if (act.kind === 'move' && act.destination !== undefined) {
      const destination = this.acts.get(act.destination)?.act;
      const moved = this.selectionAgent(act.selected);
      if (destination?.kind === 'select' && destination.space !== undefined && moved) {
        if (outside(destination.space, moved)) {
          this.checker.error([...path, 'destination'], message(destination.space, moved));
        }
      }
    }
  }

  // ──────────────────────────── Reads ────────────────────────────

  /**
   * The agent type a selection holds, as its path: a root act's is the agent
   * whose acts these are; a select's is its agent, or the cells of its grid;
   * a create's is the agent it creates. Undefined where it cannot be told.
   */
  selectionAgent(id: ActId): string | undefined {
    const act = this.acts.get(id)?.act;
    if (!act) return undefined;
    if (isRoot(act)) return this.actable.agent;
    if (act.kind === 'select') {
      if (act.agent !== undefined) return act.agent;
      return act.space !== undefined ? this.checker.cellAgentOf(act.space) : undefined;
    }
    if (act.kind === 'create' || act.kind === 'load') return act.agent;
    return undefined;
  }

  /**
   * An attribute of an agent is read from a selection whose agent has it: the
   * selection the value names, else the act's own (D7). A set's parameter
   * that names none is read from the root act's selection if its agent has
   * the attribute, as the generators read it, else from the act's own.
   * Attributes of scapes and spaces are read from the one around the agent.
   */
  private checkReads({ act, path }: ActInfo): void {
    const own = 'selected' in act ? act.selected : undefined;
    const reads: [Value, Path, boolean][] = [];
    if (act.kind === 'set') reads.push([act.parameter, [...path, 'parameter'], true]);
    if ((act.kind === 'create' || act.kind === 'load') && act.agentCount)
      reads.push([act.agentCount, [...path, 'agentCount'], false]);
    if (act.kind === 'move') {
      if (act.heading) reads.push([act.heading, [...path, 'heading'], false]);
      if (act.distance) reads.push([act.distance, [...path, 'distance'], false]);
    }
    if (act.kind === 'query' || act.kind === 'evaluate') {
      act.inputs?.forEach((input, index) => {
        if (!('multiValue' in input)) reads.push([input, [...path, 'inputs', index], false]);
      });
    }
    for (const [value, at, isParameter] of reads) {
      if (!('attribute' in value)) continue;
      const found = this.checker.findAttribute(value.attribute);
      if (!found || found.owner.kind !== 'agent') continue;
      const from = value.selected ?? own;
      if (from === undefined) continue;
      if (value.selected === undefined && isParameter && found.owner.ref === this.actable.agent)
        continue;
      const agent = this.selectionAgent(from);
      if (agent === undefined || agent === found.owner.ref) continue;
      this.checker.error(
        value.selected === undefined ? [...at, 'attribute'] : [...at, 'selected'],
        `\`${value.attribute}\` is read from \`${from}\`, a selection of ${agent === '' ? 'the root scape' : `\`${agent}\``}, which has no such attribute. Name the selection of a \`${found.owner.ref}\` to read it from.`,
      );
    }
  }

  // ─────────────────────────── Selections ───────────────────────────

  private checkSelections(): void {
    const queriesBySelection = new Map<ActId, ActInfo[]>();
    for (const info of this.acts.values()) {
      if (info.act.kind !== 'query') continue;
      const list = queriesBySelection.get(info.act.selected) ?? [];
      list.push(info);
      queriesBySelection.set(info.act.selected, list);
    }
    for (const [selectionId, queries] of queriesBySelection) {
      const selection = this.acts.get(selectionId);
      if (!selection || !isSelectLike(selection.act)) continue;
      const cardinality = queries.filter(
        (q) => q.act.kind === 'query' && CARDINALITY_FUNCTIONS.has(q.act.function),
      );
      const ordering = cardinality.filter(
        (q) => q.act.kind === 'query' && q.act.function !== 'all',
      );
      if (ordering.length > 1) {
        const [, second] = ordering;
        this.checker.error(
          second!.path,
          `Selection \`${selectionId}\` already has the cardinality term ${list(ordering.slice(0, 1).map((q) => (q.act as { function: string }).function))}; a selection picks by at most one of nearest, minimize, maximize, draw and sample.`,
        );
      }
      const counted = ordering.find(
        (q) => q.act.kind === 'query' && (q.act.function === 'draw' || q.act.function === 'sample'),
      );
      const every = cardinality.find((q) => q.act.kind === 'query' && q.act.function === 'all');
      if (counted && every) {
        this.checker.error(
          every.path,
          `Selection \`${selectionId}\` chooses a number of agents by \`${(counted.act as { function: string }).function}\`, so it cannot also choose all of them.`,
        );
      }
      const space = 'space' in selection.act ? selection.act.space : undefined;
      for (const query of queries) {
        if (query.act.kind !== 'query') continue;
        const info = this.checker.functions.get(query.act.function);
        if (
          info &&
          isSpatial(info) &&
          isLogicalFunction(info.fn) &&
          !SPACELESS_SPATIAL_FUNCTIONS.has(query.act.function) &&
          space === undefined
        ) {
          this.checker.error(
            [...query.path, 'function'],
            `\`${query.act.function}\` looks in a space, but selection \`${selectionId}\` names none. Give the selection a \`space\`.`,
          );
        }
      }
      // R18: after a logic act, a query filters the agent a select has already chosen. Only a
      // select chooses: a query of a root act's or a create's selection after a logic act (the
      // acting agent asked again after its mates were chosen, say) is a gate on the flow.
      const picksOne = !cardinality.some((q) => q.act.kind === 'query' && q.act.function === 'all');
      if (!picksOne || selection.act.kind !== 'select') continue;
      for (const query of queries) {
        const logic = (this.sources.get(query.id) ?? []).find((source) => {
          const sourceAct = this.acts.get(source)?.act;
          return sourceAct !== undefined && LOGIC_KINDS.has(sourceAct.kind);
        });
        if (logic === undefined) continue;
        this.checker.warn(
          query.path,
          `This query follows the logic act \`${logic}\`, so it filters the one agent selection \`${selectionId}\` has already chosen, rather than narrowing what it chooses from. If it should narrow the choice, make it a source of \`${logic}\` instead.`,
        );
      }
    }
  }
}

// ──────────────────────────── Messages ────────────────────────────

function describeValue(value: Value): string {
  if ('attribute' in value) return `\`${value.attribute}\``;
  if ('option' in value) return `\`${value.option}\``;
  if ('constant' in value) return `\`${value.constant}\``;
  if ('evaluate' in value) return `evaluate \`${value.evaluate}\``;
  return JSON.stringify(value.literal);
}

function describeAttributeType(attribute: Attribute): string {
  if (attribute.type === 'state') return 'a state';
  return attribute.size !== undefined
    ? describeType(vectorOf(attribute.type))
    : describeType(attribute.type);
}

/** The path of a child: `region.farmer` from `region` and `farmer`. */
function childRef(parent: string, id: string): string {
  return parent === '' ? id : `${parent}.${id}`;
}

/** Splits a path into all but its last ID, and its last ID: `region.farmer.wealth` → `region.farmer`, `wealth`. */
function splitLast(ref: string): [string, string] {
  const dot = ref.lastIndexOf('.');
  return dot < 0 ? ['', ref] : [ref.slice(0, dot), ref.slice(dot + 1)];
}

function describeOwner(owner: Owner): string {
  return owner.ref === '' ? 'the root scape' : `${owner.kind} \`${owner.ref}\``;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function list(items: readonly string[]): string {
  return items.map((item) => `\`${item}\``).join(', ');
}

/** ", did you mean `x`?" for the candidate closest to `name`, if one is close. */
function suggestion(name: string, candidates: readonly string[]): string {
  let best: string | undefined;
  let bestDistance = Math.max(2, Math.floor(name.length / 3)) + 1;
  for (const candidate of candidates) {
    const d = editDistance(name.toLowerCase(), candidate.toLowerCase());
    if (d < bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best === undefined ? '' : ` (did you mean \`${best}\`?)`;
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length]!;
}

/** The values an act reads, with their paths: a set's parameter, a count, the inputs of a query or evaluate. */
function valuesWithPaths(act: Act, path: Path): [Value, Path][] {
  const values: [Value, Path][] = [];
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

function valuesOf(act: Act): Value[] {
  return valuesWithPaths(act, []).map(([value]) => value);
}
