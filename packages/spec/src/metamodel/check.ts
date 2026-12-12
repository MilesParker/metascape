// SPDX-License-Identifier: EPL-2.0
//
// The checker for the mscape model, which is derived from the
// MetaABM metamodel (see ./types.ts for its provenance).
import { withBuiltIns } from './built-ins';
import { compileActs, type CompiledActs } from './compile';
import { coreLibrary } from './core-library';
import {
  cardinalityOf,
  choiceOf,
  namesOf,
  termsOf,
  type FlowAct,
  selectValues,
  valuesOf,
  valuesWithPaths,
} from './flow-graph';
import {
  elementType,
  isCondition,
  isLiftable,
  isVectorType,
  resultType as functionResultType,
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
  type Cardinality,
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
  type CompiledSelect,
  type SelectLikeAct,
  type Space,
  type SpaceRef,
  type Value,
  type ValueAttribute,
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
  return new Checker(withBuiltIns(model), indexLibrary(library), methods).run();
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

/** Whether a function is in the library of spatial functions. */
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
  if (types.includes('vector2D'))
    return types.every((t) => t === 'vector2D') ? 'vector2D' : 'generic';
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
    case 'vector2D':
      return 'a 2D vector';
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
  /** As the model has it, in the first checks; compiled (`compileActs`) in the rest. */
  act: FlowAct;
  path: Path;
}

const ROOT_KINDS: ReadonlySet<string> = new Set(ROOT_ACT_KINDS);
const SELECT_KINDS: ReadonlySet<string> = new Set([...ROOT_ACT_KINDS, 'select', 'create', 'load']);
const LOGIC_KINDS: ReadonlySet<string> = new Set(['and', 'or', 'not']);

const isRoot = (act: FlowAct): act is Extract<FlowAct, RootAct | { kind: 'derive' }> =>
  ROOT_KINDS.has(act.kind);
const isSelectLike = (
  act: FlowAct,
): act is Extract<FlowAct, SelectLikeAct | { kind: 'select' | 'derive' }> =>
  SELECT_KINDS.has(act.kind);

class Checker {
  private readonly diagnostics: Diagnostic[] = [];
  readonly owners = new Map<string, Owner>();
  /** The attributes a derive works out. */
  readonly derived = new Set<Attribute>();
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
    this.checkDerived();
    return this.diagnostics;
  }

  /** The acts of an agent type (not its styles'), by its path. */
  actsOf(agent: string): Record<ActId, Act> | undefined {
    return this.actables.find((a) => a.agent === agent && !a.style)?.acts;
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

  /** Every derived attribute has a derive that works it out. */
  private checkDerived(): void {
    for (const owner of this.owners.values()) {
      for (const [id, attribute] of Object.entries(owner.attributes)) {
        if (attribute.derived && !this.derived.has(attribute)) {
          this.error(
            [...owner.path, 'attributes', id],
            `\`${id}\` is derived, but no derive works it out.`,
          );
        }
      }
    }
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

  /**
   * While compiled acts are checked: moves a path in a compiled act to the act
   * of the model it was made from (a term of a select's `where` to its query).
   */
  relocate: ((path: Path) => Path) | undefined;

  error(path: Path, message: string): void {
    const at = this.relocate ? this.relocate(path) : path;
    this.diagnostics.push({ path: formatPath(at), severity: 'error', message });
  }

  warn(path: Path, message: string): void {
    const at = this.relocate ? this.relocate(path) : path;
    this.diagnostics.push({ path: formatPath(at), severity: 'warning', message });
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
    for (const [actId, act] of Object.entries(agent.acts ?? {})) kinds.set(actId, act.kind);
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
      if (attribute.type === 'vector2D') {
        this.checkVector2DAttribute(attribute, at);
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

  /** A 2D vector attribute: no size, no bounds, and a default that is a pair of numbers. */
  private checkVector2DAttribute(attribute: ValueAttribute, at: Path): void {
    for (const field of ['size', 'itemLabels', 'min', 'max'] as const) {
      if (attribute[field] !== undefined) {
        this.error(
          [...at, field],
          `A 2D vector has an x and a y, and no \`${field}\`: a \`size\` and item labels are for a vector of the list functions, and bounds for a number.`,
        );
      }
    }
    if (attribute.gatherData) {
      this.error(
        [...at, 'gatherData'],
        'A 2D vector does not gather data: gather data on the numbers worked out from it.',
      );
    }
    const given = attribute.default;
    if (
      given !== undefined &&
      !(Array.isArray(given) && given.length === 2 && given.every((v) => typeof v === 'number'))
    ) {
      this.error(
        [...at, 'default'],
        `The default of a 2D vector is a pair of numbers, its x and y, such as [0, 0]; found ${JSON.stringify(given)}.`,
      );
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
  private readonly sources = new Map<ActRef, ActRef[]>();
  private readonly upstreamCache = new Map<ActRef, ReadonlySet<ActRef>>();
  private readonly resultTypes = new Map<ActRef, ValueType>();
  private readonly computing = new Set<ActRef>();
  /** The acts some root act's flow reaches. */
  private readonly reached = new Set<ActRef>();
  /** The selects that aggregates gather: what lies between, and the aggregates. */
  private readonly gathered = new Map<
    ActId,
    { readonly region: ReadonlySet<ActId>; readonly exits: ReadonlySet<ActId> }
  >();

  constructor(
    private readonly checker: Checker,
    private readonly actable: Actable,
  ) {}

  run(): void {
    const path = this.actable.path;
    // The acts as the model has them: every act in a flow, and no loops.
    this.collect(this.actable.acts, path);
    for (const info of this.acts.values()) this.checkFollowers(info);
    this.checkAcyclic();
    this.checkReachable();
    this.checkNamesAcyclic();
    // The acts compiled, a select's region made its fields: the rest.
    const compiled = compileActs(this.actable.acts, termsOf());
    for (const { act, message } of compiled.problems) this.checker.error([...path, act], message);
    for (const map of [this.acts, this.sources, this.upstreamCache] as Map<unknown, unknown>[]) {
      map.clear();
    }
    this.reached.clear();
    this.collect(compiled.acts, path);
    this.markReached();
    this.checker.relocate = (at) => relocate(at, path, compiled, this.actable.acts);
    try {
      this.compiledChecks();
    } finally {
      this.checker.relocate = undefined;
    }
  }

  private compiledChecks(): void {
    for (const info of this.acts.values()) this.checkReferences(info);
    this.checkGathering();
    for (const info of this.acts.values()) {
      this.checkFlow(info);
      this.checkStandingReads(info);
    }
    for (const info of this.acts.values()) this.checkReads(info);
    for (const info of this.acts.values()) this.checkOccupancy(info);
  }

  private collect(members: Record<ActId, FlowAct>, path: Path): void {
    for (const [id, act] of Object.entries(members)) {
      this.acts.set(id, { id, act, path: [...path, id] });
      this.sources.set(id, this.sources.get(id) ?? []);
      for (const target of followers(act)) {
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

  /** The targets of an act, as the model has it, are acts of the same agent or style. */
  private checkFollowers({ id, act, path }: ActInfo): void {
    const checker = this.checker;
    const checkFollower = (target: ActId, at: Path) => {
      if (this.acts.has(target)) {
        const targetAct = this.acts.get(target)!.act;
        if (isRoot(targetAct)) {
          checker.error(
            at,
            `\`${target}\` is a ${targetAct.kind} act, which starts its own flow; nothing flows into a root act.`,
          );
        }
      } else {
        this.resolveAct(target, at);
      }
      if (target === id) checker.error(at, 'An act cannot target itself. Flows are acyclic.');
    };
    act.targets?.forEach((target, index) => checkFollower(target, [...path, 'targets', index]));
  }

  private checkReferences({ id, act, path }: ActInfo): void {
    const checker = this.checker;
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
        if (act.space !== undefined) checker.resolveSpace(act.space, [...path, 'space']);
        checker.resolveAttribute(act.attribute, [...path, 'attribute']);
        break;
      case 'derive': {
        if (act.space !== undefined) checker.resolveSpace(act.space, [...path, 'space']);
        const resolved = checker.resolveAttribute(act.attribute, [...path, 'attribute']);
        if (resolved) {
          checker.derived.add(resolved.attribute);
          if (!resolved.attribute.derived) {
            checker.error(
              [...path, 'attribute'],
              `\`${act.attribute}\` is not derived, so no derive can work it out. Mark it derived, or set it instead.`,
            );
          }
        }
        const expected = resolved
          ? checker.attributeType(act.attribute, resolved.attribute)
          : 'generic';
        if (act.value !== undefined) {
          this.checkInputValue(act.value, [...path, 'value'], expected, `\`${act.attribute}\``);
        }
        break;
      }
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
        if (act.cardinality !== undefined) this.checkSet(id, act, path);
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
        if (resolved?.attribute.derived) {
          checker.error(
            [...path, 'attribute'],
            `\`${act.attribute}\` is derived: its derive works it out, so it cannot be set.`,
          );
        }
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
        if (act.step !== undefined && act.destination === undefined) {
          checker.error(
            [...path, 'step'],
            'A step toward or away is a step toward or away from a destination; this move has none.',
          );
        }
        if (act.destination !== undefined && act.heading !== undefined) {
          checker.error(
            path,
            'A move has a destination to move to, or a heading to move along, and not both.',
          );
        }
        if (act.destination === undefined && act.heading === undefined) {
          // Along the agent's own heading, by its own velocity: built in for an agent in a continuous space.
          const mover = this.selectionAgent(act.selected);
          if (
            mover !== undefined &&
            (!checker.findAttribute(`${mover}.heading`) ||
              !checker.findAttribute(`${mover}.velocity`))
          ) {
            checker.error(
              path,
              `A move with neither a destination nor a heading moves the agent along its own heading by its own velocity, which an agent in a continuous space has; \`${mover}\` is in none. Give the move a destination or a heading.`,
            );
          }
          if (act.distance !== undefined) {
            checker.error(
              [...path, 'distance'],
              "A move along the agent's own heading goes as far as its velocity: set its velocity rather than giving a distance.",
            );
          }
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
        // A root act of the agent type the cause's selection takes (MetaABM's ACause).
        const agent = this.selectionAgent(act.selected);
        if (agent !== undefined && agent !== this.actable.agent) {
          const acts = checker.actsOf(agent);
          const result = acts?.[act.result];
          if (!result) {
            checker.error(
              [...path, 'result'],
              `\`${act.result}\` is not an act of agent \`${agent}\`, the agent this cause selects${suggestion(act.result, Object.keys(acts ?? {}))}.`,
            );
          } else if (!ROOT_KINDS.has(result.kind)) {
            checker.error(
              [...path, 'result'],
              `\`${act.result}\` is a ${result.kind} act; a cause runs a root act.`,
            );
          }
          break;
        }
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
      case 'and':
      case 'or':
      case 'not':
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
    const info = this.checkCall(act.function, act.inputs ?? [], path, `this ${act.kind}`);
    if (!info) return;
    const { fn } = info;
    if (act.kind === 'query' && !isCondition(fn)) {
      checker.error(
        [...path, 'function'],
        `\`${act.function}\` is not a condition (its value is not a boolean), so it cannot be a query; use an evaluate for its value.`,
      );
    }
    if (act.kind === 'evaluate' && isSpatial(info) && isCondition(fn)) {
      checker.error(
        [...path, 'function'],
        `\`${act.function}\` is a spatial term; use it in a select's \`where\` or in a query, not an evaluate.`,
      );
    }
    if (fn.aggregate) {
      const reduced = this.acts.get(act.selected)?.act;
      if (reduced && reduced.kind !== 'select') {
        checker.error(
          [...path, 'selected'],
          `\`${act.function}\` reduces the agents a select takes, and \`${act.selected}\` is a ${reduced.kind} act.`,
        );
      }
    }
  }

  /**
   * A call of a library function with inputs: a query's or evaluate's, or a
   * term of a select's `where`. `what` names the caller in messages.
   */
  private checkCall(
    functionId: string,
    inputs: readonly Input[],
    path: Path,
    what: string,
  ): FunctionInfo | undefined {
    const checker = this.checker;
    const named = checker.resolveFunction(functionId, [...path, 'function']);
    if (!named) {
      inputs.forEach((input, index) =>
        this.checkInputReferences(input, [...path, 'inputs', index]),
      );
      return undefined;
    }
    const info = this.meaningOf(named, inputs, path);
    const { fn } = info;
    const prototypes = Object.entries(fn.inputs ?? {});
    const required = prototypes.filter(([, p]) => !p.optional).length;
    if (inputs.length < required || inputs.length > prototypes.length) {
      const count =
        required === prototypes.length ? `${required}` : `${required} to ${prototypes.length}`;
      const names =
        prototypes.length > 0 ? ` (${prototypes.map(([inputId]) => inputId).join(', ')})` : '';
      checker.error(
        [...path, 'inputs'],
        `\`${functionId}\` takes ${count} input${prototypes.length === 1 ? '' : 's'}${names}; ${what} has ${inputs.length}.`,
      );
    }
    inputs.forEach((input, index) => {
      const at = [...path, 'inputs', index];
      const entry = prototypes[index];
      if (!entry) {
        this.checkInputReferences(input, at);
        return;
      }
      this.checkInput(input, entry, at, functionId);
    });
    return info;
  }

  /**
   * What a call's function is for the type of its input: an aggregate given a
   * vector is what its `ofVector` says (`sum` of a vector adds its items).
   */
  private meaningOf(info: FunctionInfo, inputs: readonly Input[], path: Path): FunctionInfo {
    const { ofVector: vector, ofVector2D: vector2D } = info.fn;
    const first = inputs[0];
    if ((vector === undefined && vector2D === undefined) || first === undefined) return info;
    if ('multiValue' in first) return vector ? { ...info, fn: vector } : info;
    const type = this.valueType(first, [...path, 'inputs', 0], false);
    if (vector2D !== undefined && type === 'vector2D') return { ...info, fn: vector2D };
    return vector !== undefined && type !== undefined && isVectorType(type)
      ? { ...info, fn: vector }
      : info;
  }

  /** The function an act calls, for the type of its input; see `meaningOf`. */
  private functionOf(act: Extract<Act, { kind: 'query' | 'evaluate' }>, path: Path) {
    const info = this.checker.functions.get(act.function);
    return info && this.meaningOf(info, act.inputs ?? [], path).fn;
  }

  /** A value that may be a multi-value: a derive's. */
  private checkInputValue(input: Input, path: Path, expected: ValueType, subject: string): void {
    if (!('multiValue' in input)) {
      this.checkValue(input, path, expected, subject);
      return;
    }
    input.multiValue.forEach((ref, index) => {
      const at = [...path, 'multiValue', index];
      const resolved = this.checker.resolveAttribute(ref, at);
      if (!resolved) return;
      const type = this.checker.attributeType(ref, resolved.attribute);
      if (!fits(vectorOf(type as PrototypeType), expected)) {
        this.checker.error(
          at,
          `${subject} takes ${describeType(expected)}; a multi-value is a vector of ${describeType(type)}.`,
        );
      }
    });
  }

  /**
   * The set a select describes: the terms of its `where`, each a condition,
   * spatial ones in the space it names; its `cardinality` and `by`; and, for a
   * select no flow reaches, that it leads nowhere, as it is worked out where
   * it is named.
   */
  private checkSet(id: ActId, act: CompiledSelect, path: Path): void {
    const checker = this.checker;
    act.where?.forEach((term, index) => {
      const at = [...path, 'where', index];
      const info = this.checkCall(term.function, term.inputs ?? [], at, 'this term');
      if (!info) return;
      if (!isCondition(info.fn)) {
        checker.error(
          [...at, 'function'],
          `\`${term.function}\` is not a condition (its value is not a boolean), so it cannot be a term of a \`where\`.`,
        );
      } else if (info.fn.aggregate) {
        checker.error(
          [...at, 'function'],
          `\`${term.function}\` is an aggregate, which reduces a select named by an evaluate; a term tests one candidate.`,
        );
      } else if (isSpatial(info) && act.space === undefined) {
        checker.error(
          [...at, 'function'],
          `\`${term.function}\` looks in a space, but this select names none. Give the select a \`space\`.`,
        );
      }
    });
    // A select read without the schema (one being edited) may lack its cardinality.
    const stated = act.cardinality as Cardinality | undefined;
    if (stated === undefined) {
      checker.error(
        path,
        'This select does not say how many agents it takes. Give it a `cardinality`: `one`, `all`, `{ draw }` or `{ sample }`.',
      );
    }
    const { kind, count } = cardinalityOf(stated ?? 'one');
    if (count !== undefined) {
      this.checkValue(
        count,
        [...path, 'cardinality', kind],
        'numeric',
        `How many \`${kind}\` takes`,
      );
    }
    const by = choiceOf(act.by);
    if (by.kind !== undefined && kind !== 'one') {
      checker.error(
        [...path, 'by'],
        `\`by\` says which one agent this select takes, but it takes ${kind === 'all' ? 'all of them' : `a number of them (\`${kind}\`)`}. Give it cardinality \`one\`, or remove \`by\`.`,
      );
    }
    if (by.value !== undefined) {
      this.checkValue(
        by.value,
        [...path, 'by', by.kind!],
        'numeric',
        `The value \`${by.kind!}\` ranks by`,
      );
    }
    if (by.kind === 'nearest' && act.space === undefined) {
      checker.error(
        [...path, 'by'],
        'The nearest is the nearest in a space, but this select names none. Give the select a `space`.',
      );
    }
    if ((this.sources.get(id) ?? []).length === 0) {
      if ((act.targets ?? []).length > 0 || (act.else ?? []).length > 0) {
        checker.error(
          path,
          'No flow reaches this select, so it is worked out where it is named, by an aggregate or a value read from it, and has no flow of its own: it has no targets and no `else`.',
        );
      }
    }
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
   * The type of an evaluate's result, as the interpreter works it out
   * (`resultType` of ./functions.ts): a function's output says it, or its
   * inputs do.
   */
  private resultType(info: ActInfo): ValueType {
    const cached = this.resultTypes.get(info.id);
    if (cached) return cached;
    if (this.computing.has(info.id) || info.act.kind !== 'evaluate') return 'generic';
    this.computing.add(info.id);
    const fn = this.functionOf(info.act, info.path);
    let type: ValueType = 'generic';
    if (fn) {
      const types = (info.act.inputs ?? []).map((input): ValueType => {
        if (!('multiValue' in input)) return this.valueType(input, info.path, false) ?? 'generic';
        return combine(
          input.multiValue.map((ref) => {
            const found = this.checker.findAttribute(ref);
            return found ? this.checker.attributeType(ref, found.attribute) : 'generic';
          }),
        );
      });
      type = functionResultType(fn, types);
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
      followers(info.act).forEach((target, index) => {
        if (!this.acts.has(target) || target === id) return;
        const seen = state.get(target);
        if (seen === 'visiting') {
          const cycle = [...stack.slice(stack.indexOf(target)), target];
          const field = index < (info.act.targets?.length ?? 0) ? 'targets' : 'else';
          const at = field === 'targets' ? index : index - (info.act.targets?.length ?? 0);
          this.checker.error(
            [...info.path, field, at],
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

  /** Marks the acts some root act's flow reaches. */
  private markReached(): void {
    const reached = this.reached;
    const pending = [...this.acts.values()]
      .filter((info) => isRoot(info.act))
      .map((info) => info.id);
    while (pending.length > 0) {
      const id = pending.pop()!;
      if (reached.has(id)) continue;
      reached.add(id);
      for (const target of followers(this.acts.get(id)?.act)) {
        if (this.acts.has(target)) pending.push(target);
      }
    }
  }

  /** Every act of the model is a step in a flow from a root act. */
  private checkReachable(): void {
    this.markReached();
    for (const info of this.acts.values()) {
      if (this.reached.has(info.id)) continue;
      const uses = [...this.acts.values()].filter((other) => namesOf(other.act).includes(info.id));
      this.checker.error(
        info.path,
        uses.length > 0
          ? `No flow reaches this ${info.act.kind}, which ${list(uses.map((u) => u.id))} ${uses.length === 1 ? 'uses' : 'use'}. Every act is a step in a flow: make it a target of an act upstream of what uses it.`
          : 'No root act is upstream of this act, so it never runs. Make it a target of an act in a flow that starts at a rule, initialize or other root act.',
      );
    }
  }

  /**
   * The selects that aggregates gather, each with what lies between: from a
   * select, the evaluates its flow reaches up to the aggregates over it.
   * Reports a select an aggregate gathers that has anything else after it,
   * and an act between that another flow reaches.
   */
  private checkGathering(): void {
    for (const info of this.acts.values()) {
      if (info.act.kind !== 'select' || !this.reached.has(info.id)) continue;
      const region = new Set<ActId>();
      const exits = new Set<ActId>();
      const others: ActId[] = [];
      const pending = [...(info.act.targets ?? [])];
      while (pending.length > 0) {
        const id = pending.pop()!;
        const act = this.acts.get(id)?.act;
        if (!act || region.has(id) || exits.has(id)) continue;
        if (act.kind !== 'evaluate') others.push(id);
        else if (act.selected === info.id && this.reducedBy(act)) exits.add(id);
        else {
          region.add(id);
          pending.push(...(act.targets ?? []));
        }
      }
      if (exits.size === 0) continue;
      const aggregates = list([...exits]);
      if (others.length > 0 || (info.act.else ?? []).length > 0) {
        this.checker.error(
          info.path,
          `${aggregates} after this select ${exits.size === 1 ? 'gathers' : 'gather'} it: what comes between is worked out on each agent it takes, and the flow goes on from the aggregate, once. So only evaluates come between, and the select has no \`else\`; ${list(others) || 'its else'} cannot follow it.`,
        );
        continue;
      }
      for (const id of region) {
        const outside = (this.sources.get(id) ?? []).filter((s) => s !== info.id && !region.has(s));
        if (outside.length > 0) {
          this.checker.error(
            this.acts.get(id)!.path,
            `This evaluate is worked out on each agent \`${info.id}\` takes, for ${aggregates}, which ${exits.size === 1 ? 'gathers' : 'gather'} it; ${list(outside)} cannot flow into it.`,
          );
        }
      }
      this.gathered.set(info.id, { region, exits });
    }
  }

  /**
   * A flow and the values its acts name have no loops: an act's flow does not
   * lead to an act it names, nor to one whose value it needs. A root act's
   * selection is bound everywhere in its flow, so it does not count.
   */
  private checkNamesAcyclic(): void {
    const after = new Map<ActId, ActId[]>();
    const edge = (from: ActId, to: ActId) => {
      if (from === to || !this.acts.has(from) || !this.acts.has(to)) return;
      after.set(from, [...(after.get(from) ?? []), to]);
    };
    for (const info of this.acts.values()) {
      for (const target of followers(info.act)) edge(info.id, target);
      for (const ref of namesOf(info.act)) {
        const named = this.acts.get(ref)?.act;
        if (!named || isRoot(named)) continue;
        edge(ref, info.id);
      }
    }
    const state = new Map<ActId, 'visiting' | 'done'>();
    const stack: ActId[] = [];
    const reported = new Set<ActId>();
    const visit = (id: ActId) => {
      state.set(id, 'visiting');
      stack.push(id);
      for (const next of after.get(id) ?? []) {
        const seen = state.get(next);
        if (seen === 'visiting') {
          const cycle = [...stack.slice(stack.indexOf(next)), next];
          // A loop of flow alone is reported by checkAcyclic.
          const flowOnly = cycle
            .slice(1)
            .every((to, i) => followers(this.acts.get(cycle[i]!)?.act).includes(to));
          if (!flowOnly && !reported.has(next)) {
            reported.add(next);
            this.checker.error(
              this.acts.get(next)!.path,
              `This act's flow and the values named along it loop back: ${cycle.map((c) => `\`${c}\``).join(' → ')}. What an act names is worked out before it: upstream of it in its flow, never after it.`,
            );
          }
        } else if (seen === undefined) visit(next);
      }
      stack.pop();
      state.set(id, 'done');
    };
    for (const id of this.acts.keys()) if (!state.has(id)) visit(id);
  }

  /** Every act upstream of an act: those whose flows reach it. */
  private upstream(id: ActId): ReadonlySet<ActId> {
    const cached = this.upstreamCache.get(id);
    if (cached) return cached;
    const found = new Set<ActId>();
    // Past an aggregate that gathers a select, the flow is where it reached the select: neither
    // the select nor what lies between is upstream.
    const sourcesOf = (of: ActId): ActId[] => {
      for (const [select, { region, exits }] of this.gathered) {
        if (!exits.has(of)) continue;
        return (this.sources.get(of) ?? []).flatMap((source) =>
          source === select || region.has(source) ? (this.sources.get(select) ?? []) : [source],
        );
      }
      return this.sources.get(of) ?? [];
    };
    const pending = [...sourcesOf(id)];
    while (pending.length > 0) {
      const source = pending.pop()!;
      if (found.has(source) || !this.acts.has(source)) continue;
      found.add(source);
      pending.push(...sourcesOf(source));
    }
    this.upstreamCache.set(id, found);
    return found;
  }

  /**
   * Whether a selection is bound at the act `id`: it is the act, or upstream
   * of it, or a select that stands on its own, worked out there from a
   * selection bound there.
   */
  private boundAt(
    id: ActId,
    selection: ActId | undefined,
    seen = new Set<ActId>(),
    also?: ActId,
  ): boolean {
    if (
      selection === undefined ||
      selection === id ||
      selection === also ||
      this.upstream(id).has(selection)
    ) {
      return true;
    }
    if (seen.has(selection)) return false;
    seen.add(selection);
    const act = this.acts.get(selection)?.act;
    if (!act) return true;
    const standing = act.kind === 'select' && (this.sources.get(selection) ?? []).length === 0;
    return standing && this.boundAt(id, act.selected, seen, also);
  }

  /** Reports a selection named at `path` that is not bound at the act `id`. */
  private requireSelection(id: ActId, ref: ActId, path: Path): void {
    if (!this.acts.has(ref) || this.boundAt(id, ref)) return;
    const standing =
      this.acts.get(ref)?.act.kind === 'select' && (this.sources.get(ref) ?? []).length === 0;
    this.checker.error(
      path,
      standing
        ? `\`${ref}\` stands on its own, so it is worked out here, but what it selects from is not bound at this act.`
        : `\`${ref}\` is not upstream of this act. A selection is bound only on the flows that pass through it.`,
    );
  }

  /**
   * Reports an evaluate named at `path` in an input of the act `id` that cannot
   * be worked out there. An evaluate is a reference to a value of a
   * relationship, not a variable: on the act's path it is the value worked out
   * there, and elsewhere it is worked out where it is named, on what its
   * selection is bound to there. So its selection, and those of the evaluates
   * and attributes it reads, must be bound at the act. An aggregate's
   * selection is the select it reduces, worked out where it is named, so what
   * that select selects from must be.
   */
  private requireBound(
    id: ActId,
    ref: ActId,
    path: Path,
    seen = new Set<ActId>(),
    also?: ActId,
  ): void {
    if (seen.has(ref)) return;
    seen.add(ref);
    const info = this.acts.get(ref);
    if (!info || ref === id || this.upstream(id).has(ref)) return;
    if (info.act.kind !== 'evaluate') return;
    const evaluate = info.act;
    const reduced = this.reducedBy(evaluate);
    const selection = reduced ? reduced.selected : evaluate.selected;
    if (!this.boundAt(id, selection, new Set(), also)) {
      this.checker.error(
        path,
        `\`${ref}\` works on \`${selection}\`, which is not bound at this act. An evaluate named in an input is worked out where it is named, on what its selection is bound to there: its selection must be this act's or one upstream of it.`,
      );
      return;
    }
    if (reduced) return;
    for (const value of valuesOf(evaluate)) {
      if ('evaluate' in value) this.requireBound(id, value.evaluate, path, seen, also);
      else if ('attribute' in value && !this.boundAt(id, value.selected, new Set(), also)) {
        this.checker.error(
          path,
          `\`${ref}\` reads \`${value.attribute}\` of \`${value.selected}\`, which is not bound at this act.`,
        );
      }
    }
  }

  /** The select an aggregate reduces, if the evaluate is one. */
  private reducedBy(act: FlowAct): CompiledSelect | undefined {
    if (act.kind !== 'evaluate' || !this.functionOf(act, [])?.aggregate) return undefined;
    const reduced = this.acts.get(act.selected)?.act;
    return reduced?.kind === 'select' && reduced.cardinality !== undefined ? reduced : undefined;
  }

  /** Selections and values must come from upstream: they are bound only on the flows that pass through them. */
  private checkFlow({ id, act, path }: ActInfo): void {
    // An act no flow reaches is already reported, or stands on its own and is worked out where it
    // is named; what is upstream of it says nothing more.
    if (!this.reached.has(id)) return;
    const reduced = this.reducedBy(act);
    if (reduced) this.requireSelection(id, reduced.selected, [...path, 'selected']);
    else if ('selected' in act && act.selected !== undefined) {
      this.requireSelection(id, act.selected, [...path, 'selected']);
    }
    // An aggregate's inputs are worked out on each agent of the select it reduces.
    const also = reduced ? (act as { selected: ActId }).selected : undefined;
    for (const [value, at] of valuesWithPaths(act, path)) {
      if ('evaluate' in value) {
        this.requireBound(id, value.evaluate, [...at, 'evaluate'], new Set(), also);
      }
      if (
        'attribute' in value &&
        value.selected !== undefined &&
        value.selected !== also &&
        value.selected !== ('selected' in act ? act.selected : undefined)
      ) {
        this.requireSelection(id, value.selected, [...at, 'selected']);
      }
    }
    if (
      act.kind === 'move' ||
      act.kind === 'connect' ||
      act.kind === 'replace' ||
      act.kind === 'disconnect'
    ) {
      if (act.destination !== undefined) {
        this.requireUpstream(id, act.destination, [...path, 'destination']);
      }
    }
    if (LOGIC_KINDS.has(act.kind)) {
      (this.sources.get(id) ?? []).forEach((source) => {
        const sourceAct = this.acts.get(source)?.act;
        const combines =
          sourceAct === undefined ||
          sourceAct.kind === 'query' ||
          sourceAct.kind === 'select' ||
          LOGIC_KINDS.has(sourceAct.kind);
        if (!combines) {
          this.checker.error(
            path,
            `\`${source}\` (a ${sourceAct.kind} act) flows into this ${act.kind} act. Logic acts combine queries, other logic acts, and selects (whether they took an agent).`,
          );
        }
      });
      if (act.kind === 'not' && (this.sources.get(id) ?? []).length !== 1) {
        this.checker.error(path, 'A `not` act turns over one query or logic act.');
      }
    }
  }

  /**
   * A select that stands on its own and takes more than one agent is read only
   * by an aggregate. What is worked out on each of its agents (its terms, an
   * aggregate's inputs, an evaluate whose selection it is) reads them one at a
   * time; anything else that reads it has no one agent to read.
   */
  private checkStandingReads({ id, act, path }: ActInfo): void {
    const many = (ref: ActId | undefined): string | undefined => {
      if (ref === undefined || (this.sources.get(ref) ?? []).length > 0) return undefined;
      const select = this.acts.get(ref)?.act;
      if (select?.kind !== 'select') return undefined;
      const cardinality = select.cardinality as Cardinality | undefined;
      if (cardinality === undefined || cardinality === 'one') return undefined;
      return typeof cardinality === 'string' ? cardinality : Object.keys(cardinality)[0];
    };
    const report = (ref: ActId, kind: string, at: Path, what: string) =>
      this.checker.error(
        at,
        `\`${ref}\` takes ${kind === 'all' ? 'all of its set' : `a number of agents (\`${kind}\`)`}, so ${what} has no one agent to read. Reduce it with an aggregate, or give it cardinality \`one\`.`,
      );
    // The select whose agents this act's values are worked out on, one at a time.
    const reduced = this.reducedBy(act);
    const each =
      act.kind === 'select'
        ? id
        : reduced
          ? (act as { selected: ActId }).selected
          : act.kind === 'evaluate'
            ? act.selected
            : undefined;
    if (act.kind !== 'evaluate' && 'selected' in act && act.selected !== undefined) {
      const kind = many(act.selected);
      if (kind) report(act.selected, kind, [...path, 'selected'], `a ${act.kind} from it`);
    }
    for (const [value, at] of valuesWithPaths(act, path)) {
      if ('attribute' in value) {
        const kind = value.selected !== each ? many(value.selected) : undefined;
        if (kind) {
          report(value.selected!, kind, [...at, 'selected'], `\`${value.attribute}\` read from it`);
        }
      } else if ('evaluate' in value) {
        const named = this.acts.get(value.evaluate)?.act;
        if (named?.kind !== 'evaluate' || this.reducedBy(named)) continue;
        const kind = named.selected !== each ? many(named.selected) : undefined;
        if (kind) {
          report(
            named.selected,
            kind,
            [...at, 'evaluate'],
            `\`${value.evaluate}\`, worked out on it,`,
          );
        }
      }
    }
  }

  /** Reports a destination named at `path` that is not upstream of the act `id`: an agent the flow took. */
  private requireUpstream(id: ActId, ref: ActId, path: Path): void {
    if (!this.acts.has(ref) || ref === id || this.upstream(id).has(ref)) return;
    this.checker.error(
      path,
      `\`${ref}\` is not upstream of this act. A selection is bound only on the flows that pass through it.`,
    );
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
  private checkReads({ id, act, path }: ActInfo): void {
    // A select's own terms, and a derive's value, are read from its own selection.
    const own =
      act.kind === 'select' || act.kind === 'derive'
        ? id
        : 'selected' in act
          ? act.selected
          : undefined;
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
    if (act.kind === 'select') {
      act.where?.forEach((term, index) => {
        term.inputs?.forEach((input, i) => {
          if (!('multiValue' in input)) {
            reads.push([input, [...path, 'where', index, 'inputs', i], false]);
          }
        });
      });
      if (act.cardinality !== undefined) {
        for (const [value, at] of selectValues(act, path)) reads.push([value, at, false]);
      }
    }
    if (act.kind === 'derive' && act.value !== undefined && !('multiValue' in act.value)) {
      reads.push([act.value, [...path, 'value'], false]);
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

/** The acts a flow goes on to from an act: its targets, and a select's `else`. */
function followers(act: FlowAct | undefined): ActId[] {
  if (!act) return [];
  const targets = act.targets ?? [];
  return act.kind === 'select' && act.else ? [...targets, ...act.else] : targets;
}

/**
 * A path in a compiled act moved to the act of the model it was made from: a
 * term of a select's `where` to its query, its cardinality and `by` to theirs,
 * an act the compiling made to the derive or select it was made for.
 */
function relocate(
  at: Path,
  owner: Path,
  { origins, madeFor }: CompiledActs,
  acts: Record<ActId, Act>,
): Path {
  if (at.length <= owner.length) return at;
  const id = String(at[owner.length]);
  const rest = at.slice(owner.length + 1);
  const origin = origins.get(id);
  if (origin && rest[0] === 'where' && typeof rest[1] === 'number') {
    const from = origin.where[rest[1]];
    if (from !== undefined) return [...owner, from, ...rest.slice(2)];
  }
  if (origin && (rest[0] === 'by' || rest[0] === 'cardinality')) {
    const from = rest[0] === 'by' ? origin.by : origin.cardinality;
    if (from !== undefined) return [...owner, from, 'inputs', 0, ...rest.slice(2)];
  }
  const base = madeFor.get(id);
  if (base !== undefined) return [...owner, base];
  if (rest[0] === 'value' && acts[id]?.kind === 'derive') return [...owner, id];
  return at;
}
