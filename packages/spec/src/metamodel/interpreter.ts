// SPDX-License-Identifier: EPL-2.0
//
// The interpreter for the mscape model (derived from the MetaABM
// metamodel; see ./types.ts). A checked model compiles once into closures
// over the engine and becomes an ordinary engine model, which runs in Studio,
// in a Runner and in experiments like any other.
import {
  Array2DMoore,
  Array2DVonNeumann,
  barsView,
  histogramView,
  colors,
  Continuous2D,
  continuousView,
  Graph,
  gridView,
  HostCell,
  ListSpace,
  networkView,
  Scape,
  stat,
  timeSeriesView,
  type Agent,
  type AgentShape,
  type Cell,
  type Color,
  type Exploration as EngineExploration,
  type LegendEntry as EngineLegendEntry,
  type Model as EngineModel,
  type Parameter,
  type ParameterSchema,
  type RootScape,
  type Rule,
  type Space,
  type ViewSpec,
} from '@metascape/engine';
import { checkMView } from '../mview/check';
import {
  callFormulaFunction,
  formulaMean,
  type FormulaAgents,
  type FormulaValue,
} from '../mview/formula';
import {
  formulaMeasurements,
  isFormulaSeries,
  type ChartView,
  type Formula,
  type HistogramView,
  type MView,
  type OccupantMark,
  type OccupantShift,
  type SpaceView,
  type View,
} from '../mview/types';
import { autoCharts } from '../mview/auto-charts';
import { assertNoErrors, checkRunSpec } from '../runspec/check';
import {
  agentAt,
  measuredAttributes,
  measurementLabel,
  measureValue,
  seriesOf,
} from '../runspec/measure';
import {
  constraintsOf,
  lookupIn,
  resolveRunSpec,
  runSetups,
  runsOf,
  stopConditions,
  type RunSpecLookup,
} from '../runspec/runs';
import type { Measurement, RunSpec } from '../runspec/types';
import { assertValidModel } from './check';
import { UnsafeNameError } from './codegen/emit';
import { withBuiltIns } from './built-ins';
import { generateBehaviour } from './codegen/generate';
import { coreLibrary } from './core-library';
import { Behaviour, holderFor, indexFunctions, type FunctionEntry } from './flows';
import {
  coreFunctions,
  Vector2D,
  type Datum,
  type FunctionImplementation,
  type Mark,
} from './functions';
import {
  actsOf,
  indexModel,
  MethodCodeError,
  UnsupportedModelError,
  type AgentInfo,
  type AttributeInfo,
  type ModelIndex,
  type ScapeInfo,
  type SpaceInfo,
} from './model-index';
import {
  compileMethodBody,
  isMethodImplementation,
  prepareViews,
  type MethodFunction,
  type MethodImplementations,
} from './method';
import { iterationParameters } from './phases';
import { styleKey, type KeyedAgent } from './style-key';
import { valueColors } from './style-colors';
import { isValueMethod, valueMethodFunction, valueMethodImplementation } from './value-method';
import {
  ContinuousInstance,
  enclosing,
  GridInstance,
  hasSites,
  InterpAgent,
  InterpCell,
  InterpScape,
  isHolder,
  NetworkInstance,
  RunState,
  type Behaviours,
  type Holder,
  type SpaceInstance,
} from './runtime';
import type {
  Act,
  ActId,
  AttributeRef,
  BorderRuleSetting,
  Constant,
  Library,
  Model,
  PickCount,
} from './types';

export interface CompileOptions {
  /** The function library sinks refer to. Default: the core library. */
  readonly library?: Library;
  /** Implementations of the library's functions, by ID, in addition to (or in place of) the core ones. */
  readonly functions?: Readonly<Record<string, FunctionImplementation>>;
  /**
   * How the model is presented: its views, the measures worth recording,
   * its periods, things to try, inspector field names, live parameters and
   * summary (docs/suites-and-mviews.md). It is checked against the model.
   * Its measures and the series of its charts are recorded whether or not the
   * model gathers them.
   */
  readonly mview?: MView;
  /**
   * The model's run specs (R24), offered as its runs (`runs` of the engine
   * model), one per run of each. What they stop on is recorded.
   */
  readonly runSpecs?: readonly RunSpec[];
  /**
   * The run spec the model runs by when no other is chosen (R24): its values
   * become the parameters' defaults, and its stop period and stop conditions
   * the model's. It must describe one run, not a sweep.
   */
  readonly runSpec?: RunSpec;
  /** Finds run specs the given ones incorporate. Default: among `runSpecs` and `runSpec`. */
  readonly runSpecLookup?: RunSpecLookup;
  /**
   * The method implementations of the model's suite, by name (R21; the
   * catalogue gathers them from the suite's methods folder with
   * `collectMethods`). Each method act is implemented by the one of its own
   * name, or holds a body; one with neither is an error of the checker.
   */
  readonly methods?: MethodImplementations;
  /**
   * Evaluates method bodies held as text in the model. Off by default: a body
   * is code from the model file, which could do anything the page can, so a
   * model with a body (and no implementation given for it) does not compile
   * unless this is set. Set it only for models from a source you trust.
   */
  readonly allowMethodBodies?: boolean;
  /**
   * How the model's acts run: `generated` as JavaScript made from the acts
   * when the model is compiled (the default, docs/codegen.md), or
   * `interpreted` by the interpreter's closures. Both give the same run for a seed;
   * a root act that cannot be generated yet is interpreted, as is every act
   * if the page does not allow code to be made.
   */
  readonly execution?: 'interpreted' | 'generated';
}

/** What generated execution made of a compiled model. */
export interface GenerationReport {
  /** The source generated for each agent type and style, by the file it is named as. */
  readonly sources: ReadonlyMap<string, string>;
  /** The root acts left to the interpreter, with the reason. */
  readonly interpreted: readonly {
    readonly agent: string;
    readonly act: string;
    readonly reason: string;
  }[];
}

const reports = new WeakMap<EngineModel, GenerationReport>();

/** What generated execution made of a model; undefined if it was compiled to be interpreted. */
export function generationReport(model: EngineModel): GenerationReport | undefined {
  return reports.get(model);
}

/** Default colours of agents without a style, by agent type. */
const PALETTE: readonly Color[] = [
  colors.blue,
  colors.red,
  colors.green,
  colors.orange,
  colors.purple,
  colors.teal,
  colors.pink,
  colors.brown,
  colors.yellow,
];

const num = (value: Datum): number =>
  typeof value === 'number' ? value : typeof value === 'boolean' ? (value ? 1 : 0) : Number(value);

/**
 * Compiles a model into an ordinary engine model. Checks it first, and throws
 * an {@link UnsupportedModelError} for what the interpreter does not run yet.
 *
 * Mapping: the root scape's attributes, and the attributes of its spaces
 * (written `space.attribute`), become the model's parameters. The root
 * scape's own rules run on a scape of their own with the root scape as its one
 * member, first among the root's scapes. Each grid is a scape of cells; each
 * network a scape whose members are the agents it links; each other agent type
 * a scape of its own (with a continuous space if its agents are in one), in
 * the order declared. A nested scape is a member of its type's scape and holds
 * its own spaces and populations. Rules, initialize acts and diffuse acts
 * become the rules and initial rules of those scapes, so that their order and
 * execution can be changed while the model runs (R14).
 */
export function compileModel(given: Model, options: CompileOptions = {}): EngineModel {
  const model = withBuiltIns(given);
  const library = options.library ?? coreLibrary;
  assertValidModel(model, library, options.methods ?? new Map());
  const { mview, runSpec } = options;
  const specs = options.runSpecs ?? [];
  const all = runSpec ? [...specs, runSpec] : specs;
  const lookup = options.runSpecLookup ?? lookupIn(all);
  if (mview) assertNoErrors(checkMView(mview, model));
  // The mview's own views, then the model's default charts, unless it leaves them out.
  const views: [string, View][] = [
    ...Object.entries(mview?.views ?? {}),
    ...(mview?.includeAutoChart === false ? [] : Object.entries(autoCharts(model))),
  ];
  const chartEntries = views.filter(
    (entry): entry is [string, ChartView] => entry[1].kind === 'chart',
  );
  const chartViews = chartEntries.map(([, view]) => view);
  const chartIds = chartEntries.map(([id]) => id);
  const histograms = views.filter(
    (entry): entry is [string, HistogramView] => entry[1].kind === 'histogram',
  );
  for (const spec of all) assertNoErrors(checkRunSpec(spec, model, lookup));
  const own = runSpec && runsOf(runSpec, lookup);
  if (runSpec && own?.length !== 1) {
    throw new Error(`The run spec ${runSpec.id} describes ${own?.length} runs, not one`);
  }
  const run = own?.[0];
  const measured = [
    ...(mview?.measures ?? []),
    ...chartViews.flatMap((chart) =>
      chart.series.flatMap((s) => (isFormulaSeries(s) ? formulaMeasurements(s.formula) : [s])),
    ),
    ...constraintsOf(specs.flatMap((spec) => resolveRunSpec(spec, lookup).stopWhen)),
    ...constraintsOf(run?.stopWhen ?? []),
    // `.` is the root scape, whose series are named by the model's ID
  ].map((m) => (m.agent === '.' ? { ...m, agent: model.id } : m));
  const recorded = measuredAttributes(measured);
  /** What the model's statistics are asked to collect besides the attributes' own. */
  const collecting: Collecting = {
    ginis: new Set(
      measured.filter((m) => m.measure === 'gini').map((m) => `${m.agent}.${m.attribute}`),
    ),
    spreads: new Set(
      measured
        .filter((m) => m.measure === 'variance' || m.measure === 'deviation')
        .map((m) => `${m.agent}.${m.attribute}`),
    ),
    histograms: histograms.map(([id, view]) => ({ id: histogramId(id), view })),
    formulas: chartViews.flatMap((chart, c) =>
      chart.series.flatMap((s, i) =>
        isFormulaSeries(s) ? [{ id: formulaId(chartIds[c]!, i), formula: s.formula }] : [],
      ),
    ),
    subsets: [
      ...new Map(
        measured.flatMap((m) =>
          m.where && m.attribute !== undefined
            ? [
                [
                  `${m.agent}.${m.attribute}@${m.where.attribute}${m.where.not ? '!=' : '='}${String(m.where.value)}`,
                  { agent: m.agent, attribute: m.attribute, where: m.where },
                ] as const,
              ]
            : [],
        ),
      ).values(),
    ],
  };
  const charts = views.flatMap(([id, view]) =>
    view.kind === 'chart'
      ? [chartSpec(model, view, id)]
      : view.kind === 'histogram'
        ? [histogramSpec(id, view)]
        : [],
  );
  const runs = runSetups(model, specs, lookup);
  const { compiled, report } = compileChecked(
    recorded.length > 0 ? gathering(model, recorded) : model,
    options,
    collecting,
  );
  const result: EngineModel = {
    ...compiled,
    ...(run && {
      parameters: Object.fromEntries(
        Object.entries(compiled.parameters).map(([name, parameter]) => [
          name,
          name in run.parameters ? { ...parameter, default: run.parameters[name] } : parameter,
        ]),
      ) as ParameterSchema,
      ...(run.stopPeriod !== undefined && { stopPeriod: run.stopPeriod }),
      ...(run.stopWhen.length > 0 && { stopWhen: stopConditions(model, run.stopWhen) }),
    }),
    ...(runs.length > 0 && { runs }),
    ...(charts.length > 0 && {
      views: () => charts,
    }),
    ...(mview && presentation(model, mview, compiled.parameters)),
  };
  if (report) reports.set(result, report);
  return result;
}

/** The engine view of a chart. */
function chartSpec(model: Model, chart: ChartView, viewId: string): ViewSpec {
  const ids = chart.series.map((m, i) => {
    if (isFormulaSeries(m)) return formulaId(viewId, i);
    return seriesOf(model, m)?.id ?? '';
  });
  const labels = Object.fromEntries(
    chart.series.map((m, i) => [
      ids[i]!,
      isFormulaSeries(m) ? m.label : (m.label ?? measurementLabel(model, m)),
    ]),
  );
  const colored = chart.series.flatMap((m, i) => {
    if (m.color !== undefined) return [[ids[i]!, colorOf(m.color)] as const];
    const state = isFormulaSeries(m) ? undefined : valueColorOf(model, m);
    return state === undefined ? [] : [[ids[i]!, state] as const];
  });
  const common = {
    title: chart.title,
    series: ids,
    labels,
    ...(colored.length > 0 && { colors: Object.fromEntries(colored) }),
    ...(chart.role !== undefined && { role: chart.role }),
  };
  if (chart.type === 'bars') return barsView(common);
  return timeSeriesView({
    ...common,
    ...(chart.yMin !== undefined && { yMin: chart.yMin }),
    ...(chart.yMax !== undefined && { yMax: chart.yMax }),
    ...(chart.yLabel !== undefined && { yLabel: chart.yLabel }),
  });
}

/** What the statistics of a run are asked to collect besides the gathered attributes. */
interface Collecting {
  /** Attributes whose Gini coefficient is recorded, as `agent.attribute`. */
  readonly ginis: ReadonlySet<string>;
  /** Attributes whose variance or standard deviation is recorded too, as `agent.attribute`. */
  readonly spreads: ReadonlySet<string>;
  /** The formula series of the mview's charts, each recorded under its own name. */
  readonly formulas: readonly { readonly id: string; readonly formula: Formula }[];
  /** The histograms of the mview, each with the name of the distribution it shows. */
  readonly histograms: readonly { readonly id: string; readonly view: HistogramView }[];
  /** Statistics of an attribute over only the agents with a value of another: `Average(Wealth | Strategy=Cooperate)`. */
  readonly subsets: readonly {
    readonly agent: string;
    readonly attribute: string;
    readonly where: {
      readonly attribute: string;
      readonly value: string | boolean;
      readonly not?: boolean | undefined;
    };
  }[];
}

/** The name of the series a formula of a chart is recorded as. */
const formulaId = (viewId: string, index: number) => `formula.${viewId}.${index}`;

/**
 * The value of a formula in a run, as of the latest period: a number, or a 2D vector for a part
 * of one; 0 where a measurement is not collected or a ratio's divisor is 0.
 */
function formulaValue(root: RootScape, agents: FormulaAgents, formula: Formula): FormulaValue {
  const number = (part: Formula) => Number(formulaValue(root, agents, part));
  if ('measure' in formula) return measureValue(root, agents.model, formula) ?? 0;
  if ('ratio' in formula) {
    const [top, bottom] = formula.ratio.map(number) as [number, number];
    return bottom === 0 ? 0 : top / bottom;
  }
  if ('product' in formula) {
    const [a, b] = formula.product.map(number) as [number, number];
    return a * b;
  }
  if ('sum' in formula) {
    const [a, b] = formula.sum.map(number) as [number, number];
    return a + b;
  }
  if ('root' in formula) return Math.sqrt(Math.max(0, number(formula.root)));
  if ('literal' in formula) return formula.literal;
  if ('mean' in formula) return formulaMean(formula, agents);
  if ('function' in formula) {
    return callFormulaFunction(
      formula.function,
      formula.inputs.map((input) => formulaValue(root, agents, input)),
    );
  }
  return number(formula.scale) * formula.by;
}

/** The agents of the root scape of a run, for the means of formulas. */
function formulaAgents(model: Model, top: InterpScape, state: RunState): FormulaAgents {
  return {
    model,
    of: (agent) => top.populations.get(agent)?.members ?? [],
    read: (agent, id) => {
      if (!(agent instanceof InterpAgent)) return undefined;
      const attribute = agent.info.attribute.get(id);
      return attribute && state.read(agent, attribute);
    },
  };
}

/** The name of the distribution a histogram view shows. */
const histogramId = (viewId: string) => `histogram.${viewId}`;

/** The engine view of a histogram. */
function histogramSpec(viewId: string, histogram: HistogramView): ViewSpec {
  return histogramView({
    title: histogram.title,
    distribution: histogramId(viewId),
    ...(histogram.color !== undefined && { color: colorOf(histogram.color) }),
    ...(histogram.role !== undefined && { role: histogram.role }),
  });
}

/** A colour written `#rrggbb`. */
const colorOf = (text: string): Color => Number.parseInt(text.slice(1), 16);

/**
 * The colour of a series that counts a value of a state or boolean attribute,
 * as the agent's style draws that value; undefined if the style does not
 * colour it in a way that can be read from its flow.
 */
function valueColorOf(model: Model, m: Measurement): Color | undefined {
  if (m.measure !== 'count' || m.attribute === undefined) return undefined;
  const agent = agentAt(model, m.agent);
  const ref = m.agent === '.' || m.agent === model.id ? m.attribute : `${m.agent}.${m.attribute}`;
  // A count of a boolean with no qualifier counts true.
  const boolean = agent?.attributes?.[m.attribute]?.type === 'boolean';
  const value = m.qualifier ?? (boolean ? true : undefined);
  return agent && value !== undefined ? valueColors(agent, ref)?.get(value) : undefined;
}

/**
 * What an mview gives an engine model besides its charts: its summary, its
 * periods, things to try and inspector field names; and which parameters are
 * live, read as the model iterates.
 */
function presentation(
  model: Model,
  mview: MView,
  parameters: ParameterSchema,
): Partial<EngineModel> {
  const index = indexModel(model);
  const explorations = Object.values(mview.explorations ?? {}).map(
    (exploration): EngineExploration => ({
      title: exploration.title,
      ...(exploration.description !== undefined && { description: exploration.description }),
      ...(exploration.parameters && { parameters: exploration.parameters }),
      ...(exploration.rules && {
        rules: exploration.rules.map((change) => {
          const agent =
            change.agent === model.id ? index.root : (index.owners.get(change.agent) as AgentInfo);
          const name = (actId: string) => {
            const act = actsOf(agent.decl.acts).find(([found]) => found === actId)?.[1];
            return act?.label ?? actId;
          };
          return {
            scape: scapeNameOf(model, agent),
            ...(change.enable && { enable: change.enable.map(name) }),
            ...(change.disable && { disable: change.disable.map(name) }),
          };
        }),
      }),
    }),
  );
  const fields: Record<string, string | null> = {};
  for (const named of Object.values(mview.fields ?? {})) Object.assign(fields, named);
  // A parameter applies at once where the model reads it as it iterates.
  const live = iterationParameters(model);
  const period = mview.period;
  const start = period?.start;
  return {
    ...(mview.summary !== undefined && { summary: mview.summary }),
    ...(period && {
      period: {
        name: period.name,
        ...(period.plural !== undefined && { plural: period.plural }),
        ...(typeof start === 'number' && { start }),
        ...(typeof start === 'object' && {
          startOf: (values: Record<string, unknown>) => num(values[start.parameter] as Datum),
        }),
      },
    }),
    ...(mview.periodsPerSecond !== undefined && { iterationsPerSecond: mview.periodsPerSecond }),
    ...(explorations.length > 0 && { explorations }),
    ...(Object.keys(fields).length > 0 && { fields }),
    ...(live.size > 0 && {
      parameters: Object.fromEntries(
        Object.entries(parameters).map(([key, parameter]) => [
          key,
          live.has(key) ? { ...parameter, live: true } : parameter,
        ]),
      ) as ParameterSchema,
    }),
  };
}

/**
 * The name of the scape whose rules are an agent type's: the model's own
 * scape for the root, a grid's scape for its cells, else the type's
 * population. Agent types of nested scapes are not supported yet.
 */
function scapeNameOf(model: Model, agent: AgentInfo): string {
  if (agent.path === '') return model.id;
  if (agent.path.includes('.')) {
    throw new UnsupportedModelError([`a thing to try that changes the rules of \`${agent.path}\``]);
  }
  const grid = agent.fills[0];
  return grid ? grid.label : (agent.decl.pluralLabel ?? agent.label);
}

/** A copy of a model that gathers data on the given attributes too. */
function gathering(model: Model, refs: readonly AttributeRef[]): Model {
  const copy = JSON.parse(JSON.stringify(model)) as Model;
  for (const ref of refs) {
    const dot = ref.lastIndexOf('.');
    const attribute = agentAt(copy, ref.slice(0, dot))?.attributes?.[ref.slice(dot + 1)];
    if (attribute) attribute.gatherData = true;
  }
  return copy;
}

function compileChecked(
  model: Model,
  options: CompileOptions,
  collecting: Collecting,
): { compiled: EngineModel; report: GenerationReport | undefined } {
  const library = options.library ?? coreLibrary;
  const index = indexModel(model);
  const functions = indexFunctions(library, { ...coreFunctions, ...options.functions });
  // The suite's value methods, called as library functions are (R21). A name the
  // library has too is an error of the checker, so it is not reached here.
  for (const [name, method] of options.methods ?? []) {
    if (isValueMethod(method) && !functions.has(name)) {
      functions.set(name, {
        fn: valueMethodFunction(method),
        impl: valueMethodImplementation(name, method),
      });
    }
  }
  compileBehaviours(
    index,
    functions,
    indexConstants(library),
    methodsOf(index, options.methods ?? new Map(), options.allowMethodBodies ?? false),
  );
  const report = (options.execution ?? 'generated') === 'generated' ? generate(index) : undefined;
  const keepsOriginals = actsUse(index, 'original');
  const spaceViews = Object.values(options.mview?.views ?? {}).filter(
    (view): view is SpaceView => view.kind === 'space',
  );
  const parameters = engineParameters(index);
  const compiled: EngineModel = {
    name: model.label ?? model.id,
    ...(model.description !== undefined ? { description: model.description } : {}),
    parameters,
    build: (root) =>
      new World(index, root as RootScape, keepsOriginals, spaceViews, collecting).build(),
  };
  return { compiled, report };
}

/** Generates the acts of every agent type and style (docs/codegen.md). */
function generate(index: ModelIndex): GenerationReport {
  const sources = new Map<string, string>();
  const interpreted: { agent: string; act: string; reason: string }[] = [];
  for (const agent of index.agents) {
    const path = agent.path === '' ? [] : agent.path.split('.');
    const behaviours: [Behaviour, string[]][] = [];
    if (agent.behaviour) behaviours.push([agent.behaviour, [index.model.id, ...path]]);
    agent.styles.forEach((style, i) =>
      behaviours.push([style, [index.model.id, ...path, `style${i + 1}`]]),
    );
    for (const [behaviour, file] of behaviours) {
      let source: string | undefined;
      try {
        source = generateBehaviour(behaviour, file);
      } catch (error) {
        if (!(error instanceof UnsafeNameError)) throw error;
        for (const node of behaviour.nodes.values()) {
          if (node.role === 'root') behaviour.interpretedBecause.set(node.id, error.message);
        }
      }
      if (source !== undefined) sources.set(file.join('/'), source);
      for (const [act, reason] of behaviour.interpretedBecause) {
        interpreted.push({ agent: agent.path, act, reason });
      }
    }
  }
  return { sources, interpreted };
}

/** The constants of a library and its sub-libraries, by ID. */
function indexConstants(library: Library): Map<string, Constant> {
  const found = new Map<string, Constant>();
  const visit = (lib: Library) => {
    for (const [id, constant] of Object.entries(lib.constants ?? {})) found.set(id, constant);
    for (const sub of Object.values(lib.subs ?? {})) visit(sub);
  };
  visit(library);
  return found;
}

/**
 * What each method act of each agent and style runs (R21): the suite's
 * implementation of the act's own name (which the checker has made sure of),
 * else its body if bodies are allowed. Throws a {@link MethodCodeError} naming
 * every method with a body that may not run.
 */
function methodsOf(
  index: ModelIndex,
  given: MethodImplementations,
  allowBodies: boolean,
): Map<Record<ActId, Act> | undefined, Map<string, MethodFunction>> {
  const found = new Map<Record<ActId, Act> | undefined, Map<string, MethodFunction>>();
  const bodies: string[] = [];
  const name = (agent: AgentInfo, act: string) => (agent.path ? `${agent.path}: ${act}` : act);
  for (const agent of index.agents) {
    const styles = Object.values(agent.decl.styles ?? {}).map((style) => style.acts);
    for (const acts of [agent.decl.acts, ...styles]) {
      const own = new Map<string, MethodFunction>();
      for (const [actId, act] of actsOf(acts)) {
        if (act.kind !== 'method') continue;
        const implementation = given.get(actId.slice(actId.lastIndexOf('.') + 1));
        if (isMethodImplementation(implementation)) own.set(actId, implementation.run);
        else if (act.body !== undefined && act.body.trim() !== '') {
          if (allowBodies) own.set(actId, compileMethodBody(act.body, actId));
          else bodies.push(name(agent, actId));
        }
      }
      if (acts) found.set(acts, own);
    }
  }
  if (bodies.length > 0) throw new MethodCodeError(bodies);
  // The accessors a method reads and sets attributes through, made once for each agent type.
  if ([...found.values()].some((own) => own.size > 0)) prepareViews(index);
  return found;
}

function compileBehaviours(
  index: ModelIndex,
  functions: ReadonlyMap<string, FunctionEntry>,
  constants: ReadonlyMap<string, Constant>,
  methods: ReadonlyMap<Record<ActId, Act> | undefined, ReadonlyMap<string, MethodFunction>>,
): void {
  const unsupported: string[] = [];
  for (const agent of index.agents) {
    agent.behaviour = new Behaviour(
      index,
      agent,
      agent.decl.acts,
      functions,
      constants,
      methods.get(agent.decl.acts),
    );
    for (const style of Object.values(agent.decl.styles ?? {})) {
      agent.styles.push(
        new Behaviour(index, agent, style.acts, functions, constants, methods.get(style.acts)),
      );
    }
    for (const ref of agent.behaviour.watches.keys()) {
      const attribute = index.attribute(ref);
      if (attribute.owner === agent) attribute.watched = true;
    }
    for (const [actId, act] of actsOf(agent.decl.acts)) {
      if (
        (act.kind === 'watch' || act.kind === 'derive') &&
        index.attribute(act.attribute).owner !== agent
      ) {
        unsupported.push(
          `${act.kind} \`${actId}\` of \`${agent.id}\` on another agent's attribute`,
        );
      }
      if (act.kind === 'diffuse' && agent.fills.length === 0) {
        unsupported.push(
          `diffuse \`${actId}\` of \`${agent.id}\`, which is not the cells of a grid`,
        );
      }
    }
  }
  if (unsupported.length > 0) throw new UnsupportedModelError(unsupported);
}

function actsUse(index: ModelIndex, functionId: string): boolean {
  return index.agents.some((agent) =>
    [agent.decl.acts, ...Object.values(agent.decl.styles ?? {}).map((style) => style.acts)].some(
      (group) =>
        actsOf(group).some(
          ([, act]) =>
            (act.kind === 'query' || act.kind === 'evaluate') && act.function === functionId,
        ),
    ),
  );
}

/** The model's parameters: the root scape's attributes and those of its spaces. */
/** The value of a parameter as its attribute holds it: a 2D vector is set as a pair, its x and y. */
function parameterDatum(attribute: AttributeInfo, value: unknown): Datum {
  if (attribute.decl.type === 'vector2D' && Array.isArray(value)) {
    return new Vector2D(Number(value[0] ?? 0), Number(value[1] ?? 0));
  }
  return value as Datum;
}

function engineParameters(index: ModelIndex): ParameterSchema {
  const result: Record<string, Parameter> = {};
  const add = (key: string, attribute: AttributeInfo, label: string, group?: string) => {
    const decl = attribute.decl;
    if (decl.derived) return;
    const extra = {
      label,
      ...(decl.description !== undefined ? { description: decl.description } : {}),
      ...(decl.units !== undefined ? { unit: decl.units } : {}),
      ...(group !== undefined ? { group } : {}),
    };
    if (decl.type === 'state') {
      result[key] = {
        type: 'choice',
        options: attribute.options ?? [],
        default: String(attribute.initial),
        ...extra,
      };
      return;
    }
    if (attribute.size !== undefined && (decl.type === 'integer' || decl.type === 'real')) {
      result[key] = {
        type: 'vector',
        items: decl.type === 'integer' ? 'int' : 'real',
        size: attribute.size,
        default: attribute.initial as readonly number[],
        ...(decl.min !== undefined ? { min: decl.min } : {}),
        ...(decl.max !== undefined ? { max: decl.max } : {}),
        ...(decl.itemLabels !== undefined ? { labels: decl.itemLabels } : {}),
        ...extra,
      };
      return;
    }
    switch (decl.type) {
      case 'integer':
      case 'real':
        result[key] = {
          type: decl.type === 'integer' ? 'int' : 'real',
          default: num(attribute.initial),
          ...(decl.min !== undefined ? { min: decl.min } : {}),
          ...(decl.max !== undefined ? { max: decl.max } : {}),
          ...extra,
        };
        break;
      case 'boolean':
        result[key] = { type: 'boolean', default: attribute.initial === true, ...extra };
        break;
      case 'symbol':
        result[key] = { type: 'text', default: String(attribute.initial), ...extra };
        break;
      case 'vector2D': {
        // A 2D vector is set as a pair of reals, its x and y.
        const initial = attribute.initial as Vector2D;
        result[key] = {
          type: 'vector',
          items: 'real',
          size: 2,
          default: [initial.x, initial.y],
          labels: ['x', 'y'],
          ...extra,
        };
        break;
      }
    }
  };

  for (const attribute of index.root.attributes) {
    add(attribute.id, attribute, attribute.decl.label ?? attribute.id);
  }
  for (const space of index.root.spaces) {
    for (const attribute of space.attributes) {
      add(
        attribute.ref,
        attribute,
        `${space.label} ${attribute.decl.label ?? attribute.id}`,
        space.label,
      );
    }
  }
  return result;
}

/** The Gini coefficient of non-negative values: 0 when all are equal, near 1 when one has everything. */
export function gini(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  let total = 0;
  let weighted = 0;
  sorted.forEach((x, i) => {
    total += x;
    weighted += (i + 1) * x;
  });
  return n === 0 || total === 0 ? 0 : (2 * weighted) / (n * total) - (n + 1) / n;
}

/** The colour and shape an agent is drawn with, from its first style; undefined if it has none. */
export function styleOf(agent: Agent): readonly Mark[] | undefined {
  if (!isHolder(agent) || agent.info.kind === 'space') return undefined;
  const style = agent.info.styles[0];
  const state = agent instanceof InterpScape ? agent.state : agent.context?.state;
  if (!style || !state) return undefined;
  return style.style(agent, state).marks;
}

/** One run of a compiled model: what `build` makes on a root scape. */
class World {
  readonly state: RunState;
  readonly #watchers = new Map<AttributeInfo, ((holder: Holder) => void)[]>();
  readonly #marks = new WeakMap<Agent, Map<number, { version: number; mark: Mark | undefined }>>();
  #diffusions = 0;

  constructor(
    readonly index: ModelIndex,
    readonly root: RootScape,
    keepsOriginals: boolean,
    /** How the mview changes the default views of spaces. */
    readonly spaceViews: readonly SpaceView[] = [],
    readonly collecting: Collecting = {
      ginis: new Set(),
      spreads: new Set(),
      histograms: [],
      formulas: [],
      subsets: [],
    },
  ) {
    const behaviours: Behaviours = {
      watchers: (info, attribute) => {
        let list = this.#watchers.get(attribute);
        if (!list) {
          const behaviour = info.behaviour;
          const ids = attribute.owner === info ? (behaviour?.watches.get(attribute.ref) ?? []) : [];
          list = ids.map(
            (id) => (holder: Holder) => behaviour!.run(id, holder as unknown as Agent, this.state),
          );
          this.#watchers.set(attribute, list);
        }
        return list;
      },
      derive: (info, attribute) => {
        const behaviour = info.behaviour;
        const id = attribute.owner === info ? behaviour?.derives.get(attribute.ref) : undefined;
        if (!behaviour || id === undefined) return undefined;
        return (holder) => behaviour.derive(id, holder as unknown as Agent, this.state);
      },
    };
    this.state = new RunState(root, index, behaviours);
    this.state.keepsOriginals = keepsOriginals;
    this.state.create = (type, scape) => this.#create(type, scape);
  }

  build(): void {
    const { index, root, state } = this;
    const model = index.model;
    const top = new InterpScape(index.root, undefined, state, state.uniqueName(model.id), true);
    index.root.attributes.forEach((attribute) => {
      if (!attribute.decl.derived)
        top.values[attribute.index] = parameterDatum(attribute, root.parameters[attribute.id]);
    });
    state.scape = top;
    // A parameter set while the model runs reaches the model's attributes, so that it can be live.
    root.addParameterListener((name, value) => {
      const attribute = index.root.attributes.find((a) => a.id === name && !a.decl.derived);
      if (!attribute) return;
      top.values[attribute.index] = parameterDatum(attribute, value);
      state.version++;
    });
    root.add(top);
    this.#addRules(top, index.root);
    this.#instantiate(top, root);
    this.#runBuilds(top);
    this.#record(top);
    const agents = formulaAgents(index.model, top, state);
    for (const { id, formula } of this.collecting.formulas) {
      root.addStatCollector(stat.value(id, () => Number(formulaValue(root, agents, formula))));
    }
    if (state.keepsOriginals) {
      root.addScapeListener({ scapeInitialized: () => this.#keepOriginals(top) });
    }
    state.building = false;
  }

  /** Makes a scape instance's spaces and populations and adds them to `container`. */
  #instantiate(scape: InterpScape, container: Scape<Agent>): void {
    const { state } = this;
    for (const space of scape.info.spaces) {
      const values = space.attributes.map((attribute) => {
        if (scape !== state.scape) return attribute.initial;
        const value = this.root.parameters[attribute.ref];
        return value === undefined ? attribute.initial : parameterDatum(attribute, value);
      });
      const decl = space.decl;
      const name = this.#name(scape, space.label);
      if (decl.kind === 'grid') {
        const [width = 1, height = 1] = decl.dimensions.map((d) =>
          num(values[space.attribute.get(d)!.index]!),
        );
        const fill = space.fill;
        const options = { multiOccupancy: decl.multiOccupant ?? false };
        const cells = new Scape<Cell>({
          name,
          space:
            decl.neighborhood === 'vonNeumann'
              ? new Array2DVonNeumann<Cell>(options)
              : new Array2DMoore<Cell>(options),
          extent: [width, height],
          periodic: isPeriodic(decl.borderRule, space, values),
          ...(fill ? { prototypeAgent: () => new InterpCell(fill, scape) } : {}),
          executionOrder: fill?.execution.order === 'agent' ? 'byAgent' : 'byRule',
          initialRulesAtStartOnly: true,
        });
        const instance = new GridInstance(space, scape, values, cells);
        state.grids.set(cells, instance);
        scape.spaces.set(space.id, instance);
        if (fill) this.#addRules(cells as unknown as Scape<Agent>, fill);
        container.add(cells);
        cells.populate();
      } else if (decl.kind === 'network' && decl.size !== undefined) {
        // A network with nodes of its own, which the agents it holds stand on as they do on a grid's cells.
        const fill = space.fill;
        const nodes = new Scape<Cell>({
          name,
          space: new Graph<Cell>({
            directed: decl.directed ?? false,
            multiOccupancy: decl.multiOccupant ?? false,
            multipleLinks: decl.multipleLinks ?? false,
          }),
          size: num(values[space.attribute.get(decl.size)!.index]!),
          prototypeAgent: () => (fill ? new InterpCell(fill, scape) : new HostCell()),
          executionOrder: fill?.execution.order === 'agent' ? 'byAgent' : 'byRule',
          initialRulesAtStartOnly: true,
        });
        const instance = new NetworkInstance(
          space,
          scape,
          values,
          nodes as unknown as Scape<Agent>,
        );
        state.grids.set(nodes, instance);
        scape.spaces.set(space.id, instance);
        if (fill) this.#addRules(nodes as unknown as Scape<Agent>, fill);
        container.add(nodes);
        nodes.populate();
      } else if (decl.kind === 'network') {
        const links = new Scape<Agent>({
          name,
          space: new Graph<Agent>({
            directed: decl.directed ?? false,
            multipleLinks: decl.multipleLinks ?? false,
          }),
          randomStream: 'parent',
        });
        scape.spaces.set(space.id, new NetworkInstance(space, scape, values, links));
        container.add(links);
      } else if (decl.kind === 'continuous') {
        const [width = 1, height = 1] = decl.dimensions.map((d) =>
          num(values[space.attribute.get(d)!.index]!),
        );
        scape.spaces.set(
          space.id,
          new ContinuousInstance(
            space,
            scape,
            values,
            width,
            height,
            isPeriodic(decl.borderRule, space, values),
          ),
        );
      }
    }
    for (const agent of scape.info.agents) {
      if (agent.fills.length > 0) continue;
      const continuous = agent.continuous ? this.#spaceIn(scape, agent.continuous) : undefined;
      const area = continuous instanceof ContinuousInstance ? continuous : undefined;
      const population = new Scape<Agent>({
        name: this.#name(scape, agent.decl.pluralLabel ?? agent.label),
        space: area
          ? (new Continuous2D<InterpAgent>() as unknown as Space<Agent>)
          : new ListSpace<Agent>(),
        ...(area ? { extent: [area.width, area.height] as const, periodic: area.periodic } : {}),
        executionOrder: agent.execution.order === 'agent' ? 'byAgent' : 'byRule',
        initialRulesAtStartOnly: true,
      });
      scape.populations.set(agent.id, population);
      area?.scapes.push(population);
      this.#addRules(population, agent);
      container.add(population);
    }
    if (state.building) this.#views(scape);
  }

  #name(scape: InterpScape, label: string): string {
    return this.state.uniqueName(scape === this.state.scape ? label : `${scape.name} ${label}`);
  }

  /** The instance of a space around a scape instance. */
  #spaceIn(scape: InterpScape, space: SpaceInfo): SpaceInstance | undefined {
    return enclosing(scape, space.context, this.state)?.spaces.get(space.id);
  }

  #runBuilds(scape: InterpScape): void {
    const behaviour = scape.info.behaviour;
    for (const build of behaviour?.builds ?? []) behaviour!.run(build.id, scape, this.state);
  }

  /** Creates an agent of a type in a scape instance. Cells of a grid are made by the grid, not created. */
  #create(type: AgentInfo, scape: InterpScape): Agent | undefined {
    const { state } = this;
    if (type.fills.length > 0) return undefined;
    const population = scape.populations.get(type.id);
    if (!population) return undefined;
    let agent: InterpAgent | InterpScape;
    if (type.kind === 'scape') {
      const nested = new InterpScape(
        type as ScapeInfo,
        scape,
        state,
        this.#name(scape, type.label),
        false,
      );
      population.add(nested);
      this.#instantiate(nested, nested);
      agent = nested;
    } else {
      agent = new InterpAgent(type, scape);
      population.add(agent);
    }
    if (type.host) {
      const host = this.#spaceIn(scape, type.host);
      if (hasSites(host)) agent.hostScape = host.scape as never;
    }
    for (const network of type.networks) {
      const instance = this.#spaceIn(scape, network);
      if (instance instanceof NetworkInstance) instance.enrol(agent);
    }
    state.restructured();
    if (agent instanceof InterpScape) this.#runBuilds(agent);
    return agent;
  }

  /** Adds an agent type's rules, schedules, diffusions and initialize acts to a scape. */
  #addRules(scape: Scape<Agent>, agent: AgentInfo): void {
    const behaviour = agent.behaviour;
    if (!behaviour) return;
    const { state } = this;
    const listed = agent.execution.rules ?? [];
    const rank = (id: string) => {
      const at = listed.indexOf(id);
      return at < 0 ? listed.length : at;
    };
    const rules = [...behaviour.rules].sort((a, b) => rank(a.id) - rank(b.id));
    const randomExecution = agent.execution.randomOrder ?? true;
    for (const { id, act } of rules) {
      const name = act.label ?? id;
      const description = act.description !== undefined ? { description: act.description } : {};
      if (act.kind === 'diffuse') {
        scape.addRule(this.#diffusion(act, name));
      } else if (act.kind === 'schedule') {
        const start = act.start ?? 0;
        const interval = Math.max(1, act.interval ?? 1);
        const picked = this.#picked(scape, act.pick);
        scape.addRule({
          name,
          ...description,
          randomExecution,
          execute: (member) => {
            const period = state.period;
            if (period >= start && (period - start) % interval === 0 && picked(member)) {
              behaviour.run(id, member, state);
            }
          },
        });
      } else {
        const generated = behaviour.generated.get(id);
        const run = generated
          ? (member: Agent) => generated(member, state)
          : (member: Agent) => behaviour.run(id, member, state);
        const picked = act.kind === 'rule' ? this.#picked(scape, act.pick) : undefined;
        scape.addRule({
          name,
          ...description,
          randomExecution,
          source: `${agent.path}/${id}`,
          execute: picked
            ? (member) => {
                if (picked(member)) run(member);
              }
            : run,
        });
      }
    }
    for (const { id, act } of behaviour.initializers) {
      scape.addInitialRule({
        name: act.label ?? id,
        ...(act.description !== undefined ? { description: act.description } : {}),
        randomExecution,
        execute: (member) => behaviour.run(id, member, state),
      });
    }
  }

  /**
   * Whether a rule with a `pick` runs for an agent this period: at the
   * period's first call, the count is read (from the model or a scape that
   * holds the agents) and that many of the scape's members are drawn at
   * random, without replacement; the rule then runs for those it reaches, in
   * the order the scape's rules run. Without a pick, for every agent.
   */
  #picked(scape: Scape<Agent>, pick: PickCount | undefined): (member: Agent) => boolean {
    if (pick === undefined) return () => true;
    const { state } = this;
    const attribute = typeof pick === 'number' ? undefined : this.index.attribute(pick.attribute);
    let period = -1;
    let chosen = new Set<Agent>();
    return (member) => {
      if (period !== state.period) {
        period = state.period;
        const count = attribute
          ? Math.trunc(num(state.read(holderFor(member, attribute.owner, state), attribute)))
          : (pick as number);
        const all = [...scape.members];
        if (count < all.length) {
          // A partial Fisher-Yates shuffle: the first `count` places are the draw.
          for (let i = 0; i < count; i++) {
            const j = i + scape.random.int(0, all.length - i);
            [all[i], all[j]] = [all[j]!, all[i]!];
          }
          all.length = Math.max(0, count);
        }
        chosen = new Set(all);
      }
      return chosen.has(member);
    };
  }

  /**
   * A diffusion (R17), as the Ascape generator's `ExecuteThenUpdate` rule:
   * each cell first works out its new value from its own and its neighbours'
   * (the grid's neighbourhood and border rule), then every cell takes its new
   * value. new = own + rate × (mean of neighbours − own), then × (1 −
   * evaporation). Without a rate the cell takes the mean; without an
   * evaporation rate nothing evaporates.
   */
  #diffusion(act: Extract<Act, { kind: 'diffuse' }>, name: string): Rule<Agent> {
    const { state, index } = this;
    const diffused = index.attribute(act.diffused);
    const rate = act.diffusionRate !== undefined ? index.attribute(act.diffusionRate) : undefined;
    const evaporation =
      act.evaporationRate !== undefined ? index.attribute(act.evaporationRate) : undefined;
    const read = (cell: Agent, attribute: AttributeInfo) =>
      num(state.read(holderFor(cell, attribute.owner, state), attribute));
    // The diffused attribute of a cell is read straight from it, unless it
    // is derived or a derived value is being worked out.
    const plain = !diffused.decl.derived;
    const owner = diffused.owner;
    const at = diffused.index;
    const heat = (cell: Agent, direct: boolean) =>
      direct && (cell as Partial<InterpCell>).info === owner
        ? num((cell as InterpCell).values[at]!)
        : read(cell, diffused);
    const slot = this.#diffusions++;
    return {
      name,
      ...(act.description !== undefined ? { description: act.description } : {}),
      randomExecution: false,
      causesRemoval: false,
      execute: (cell) => {
        const direct = plain && !state.tracking;
        const own = heat(cell, direct);
        const neighbors = (cell.scape.space as unknown as Array2DMoore<Cell>).neighbors(
          cell as Cell,
        );
        let value = own;
        if (neighbors.length > 0) {
          let sum = 0;
          for (const neighbor of neighbors) sum += heat(neighbor, direct);
          const mean = sum / neighbors.length;
          value = own + (mean - own) * (rate ? read(cell, rate) : 1);
        }
        if (evaporation) value *= 1 - read(cell, evaporation);
        const target = cell as InterpCell;
        (target.diffusing ??= [])[slot] = value;
      },
      update: (cell) => {
        const target = cell as InterpCell;
        const value = target.diffusing?.[slot];
        if (value === undefined) return;
        target.diffusing![slot] = undefined;
        state.write(target, diffused, value);
      },
    };
  }

  // ─────────────────────────── Statistics and views ───────────────────────────

  /** Collects the root scape's gathered attributes, and each population's size and gathered attributes. */
  #record(top: InterpScape): void {
    const { state } = this;
    const collect = (scape: Scape<Agent>, prefix: string, agent: AgentInfo, count: boolean) => {
      if (count) scape.addStatCollector(stat.count(`${prefix}.count`));
      for (const attribute of agent.attributes) {
        if (!attribute.decl.gatherData) continue;
        const id = `${prefix}.${attribute.id}`;
        const value = (member: Agent) => state.read(member as unknown as Holder, attribute);
        if (attribute.type === 'integer' || attribute.type === 'real') {
          scape.addStatCollector(
            stat.measure(id, (member) => num(value(member)), {
              statistics: this.collecting.spreads.has(id)
                ? ['count', 'sum', 'mean', 'min', 'max', 'variance', 'stdDev']
                : ['count', 'sum', 'mean', 'min', 'max'],
            }),
          );
          if (this.collecting.ginis.has(id)) {
            scape.addStatCollector(
              stat.value(`${id}.gini`, () =>
                gini(scape.members.map((member) => num(value(member as Agent)))),
              ),
            );
          }
        } else if (attribute.type === 'boolean') {
          scape.addStatCollector(stat.count(id, (member) => value(member) === true));
          scape.addStatCollector(stat.count(`${id}.false`, (member) => value(member) === false));
        } else if (attribute.options) {
          for (const option of attribute.options) {
            scape.addStatCollector(
              stat.count(`${id}.${option}`, (member) => value(member) === option),
            );
          }
        }
      }
    };
    const subsetsOf = (scape: Scape<Agent>, agent: AgentInfo) => {
      for (const subset of this.collecting.subsets) {
        const measured = agent.attribute.get(subset.attribute);
        const chosen = agent.attribute.get(subset.where.attribute);
        if (subset.agent !== agent.id || !measured || !chosen) continue;
        const id = `${agent.id}.${subset.attribute}@${subset.where.attribute}${subset.where.not ? '!=' : '='}${String(subset.where.value)}`;
        scape.addStatCollector(
          stat.measure(id, (member) => num(state.read(member as unknown as Holder, measured)), {
            when: (member) =>
              (state.read(member as unknown as Holder, chosen) === subset.where.value) !==
              (subset.where.not === true),
            statistics: ['count', 'sum', 'mean', 'min', 'max', 'variance', 'stdDev'],
          }),
        );
      }
    };
    const distribute = (scape: Scape<Agent>, agent: AgentInfo) => {
      for (const { id, view } of this.collecting.histograms) {
        const attribute = agent.attributes.find((a) => a.id === view.attribute);
        if (view.agent !== agent.id || !attribute) continue;
        const { bins, min, max } = view;
        scape.addStatCollector(
          stat.distribution(
            id,
            (member) => num(state.read(member as unknown as Holder, attribute)),
            { bins, min, max },
          ),
        );
      }
    };
    collect(top, this.index.root.id, this.index.root, false);
    for (const agent of this.index.root.agents) {
      if (agent.fills.length > 0) {
        const grid = top.spaces.get(agent.fills[0]!.id);
        if (hasSites(grid)) {
          collect(grid.scape as Scape<Agent>, agent.id, agent, false);
          distribute(grid.scape as Scape<Agent>, agent);
          subsetsOf(grid.scape as Scape<Agent>, agent);
        }
      } else {
        const population = top.populations.get(agent.id);
        if (population) {
          collect(population, agent.id, agent, true);
          distribute(population, agent);
          subsetsOf(population, agent);
        }
      }
    }
  }

  /**
   * The colour an agent is drawn with: from its style (the one named, if it has one
   * of that ID, else its first), else its type's default colour.
   */
  #color(agent: Agent, styleId?: string): Color | undefined {
    if (!isHolder(agent) || agent.info.kind === 'space') return undefined;
    const info = agent.info;
    if (info.styles.length === 0) return PALETTE[info.position % PALETTE.length];
    return this.#mark(agent, styleId)?.color;
  }

  /**
   * The mark an agent is drawn with by its style of an ID (default its first): the first filled
   * one, else the first; worked out once for each version of the run.
   */
  #mark(agent: Agent, styleId?: string): Mark | undefined {
    if (!isHolder(agent) || agent.info.kind === 'space') return undefined;
    const info = agent.info;
    const named = styleId === undefined ? -1 : Object.keys(info.decl.styles ?? {}).indexOf(styleId);
    const at = Math.max(named, 0);
    const style = info.styles[at];
    if (!style) return undefined;
    const known = this.#marks.get(agent)?.get(at);
    if (known && known.version === this.state.version) return known.mark;
    const marks = style.style(agent, this.state).marks;
    const mark = marks.find((m) => m.fill) ?? marks[0];
    let byStyle = this.#marks.get(agent);
    if (!byStyle) this.#marks.set(agent, (byStyle = new Map()));
    byStyle.set(at, { version: this.state.version, mark });
    return mark;
  }

  /**
   * The shape an agent's style draws it as: an oval as a circle, a rectangle as a square, and
   * any marker as a circle half the size, as AMF's generated views drew them. Undefined for an
   * arrow, which a view draws from the heading, and when the style names no shape.
   */
  #shape(agent: Agent, styleId?: string): AgentShape | undefined {
    switch (this.#mark(agent, styleId)?.shape) {
      case 'oval':
        return 'circle';
      case 'rectangle':
        return 'square';
      case 'marker':
      case 'marker2':
      case 'marker3':
        return 'marker';
      default:
        return undefined;
    }
  }

  /**
   * How far an mview's `occupantShift` draws each occupant from the middle of its cell, in cells
   * along X and Y: its attribute over `per`. Undefined for an occupant without the attribute.
   */
  #shift(shift: OccupantShift): (occupant: Agent) => readonly [number, number] | undefined {
    return (occupant) => {
      if (!(occupant instanceof InterpAgent)) return undefined;
      const attribute = occupant.info.attribute.get(shift.attribute);
      const value = attribute && this.state.read(occupant, attribute);
      if (typeof value !== 'number') return undefined;
      const cells = value / shift.per;
      return shift.axis === 'x' ? [cells, 0] : [0, cells];
    };
  }

  /** An mview's `occupantMark`: its colour and side for an occupant whose attribute is true. */
  #occupantMark(
    mark: OccupantMark,
  ): (occupant: Agent) => { color: Color; side: OccupantMark['side'] } | undefined {
    const drawn = { color: colorOf(mark.color), side: mark.side };
    return (occupant) => {
      if (!(occupant instanceof InterpAgent)) return undefined;
      const attribute = occupant.info.attribute.get(mark.attribute);
      return attribute && this.state.read(occupant, attribute) === true ? drawn : undefined;
    };
  }

  /** The heading of an agent its style draws as an arrow; undefined for any other shape. */
  #arrowHeading(agent: Agent): number | undefined {
    if (this.#mark(agent)?.shape !== 'arrow' || !(agent instanceof InterpAgent)) return undefined;
    const heading = agent.info.attribute.get('heading');
    const value = heading && this.state.read(agent, heading);
    return typeof value === 'number' ? value : undefined;
  }

  #views(scape: InterpScape): void {
    const prefix = scape === this.state.scape ? '' : `${scape.name}: `;
    for (const info of scape.info.spaces) {
      const instance = scape.spaces.get(info.id);
      const settings = this.spaceViews.filter((view) => view.space === info.path);
      /** A lattice or network may have several views, each drawn with a style of its own; the others have one. */
      const generals = settings.filter((view) => view.agent === undefined);
      const general = generals[0];
      /**
       * What the mview changes of a space's default view, or undefined to leave it undrawn. A view
       * whose mview declares no legend has a key made from the styles of the agents it draws.
       */
      const adjust = (
        view: SpaceView | undefined,
        title: string,
        drawn: readonly (readonly [AgentInfo | undefined, 'cell' | 'agent'])[],
      ) => {
        if (view?.hidden) return undefined;
        const key = view?.legend
          ? []
          : styleKey(
              drawn.flatMap(([agent, mark]) =>
                agent && agent.styles.length > 0
                  ? [
                      {
                        agent: agent.decl as KeyedAgent['agent'],
                        path: agent.path,
                        label: agent.label,
                        mark,
                      },
                    ]
                  : [],
              ),
              view?.style,
            );
        return {
          title: `${prefix}${view?.title ?? title}`,
          ...(view?.role !== undefined && { role: view.role }),
          ...(view?.legend && {
            legend: view.legend.map((entry): EngineLegendEntry => ({
              color: colorOf(entry.color),
              label: entry.label,
              ...(entry.mark !== undefined && { mark: entry.mark }),
            })),
          }),
          ...(key.length > 0 && { key }),
          ...(view?.background !== undefined && { background: colorOf(view.background) }),
        };
      };
      if (instance instanceof GridInstance) {
        const fill = info.fill;
        for (const view of generals.length > 0 ? generals : [undefined]) {
          const shown = adjust(view, info.label, [
            ...info.members.map((member) => [member, 'agent'] as const),
            [fill, 'cell'],
          ]);
          if (!shown) continue;
          instance.scape.addView(
            gridView({
              ...shown,
              scape: instance.scape,
              ...(fill && fill.styles.length > 0
                ? { cellColor: (cell: Cell) => this.#color(cell, view?.style) ?? 0xeeeeee }
                : {}),
              occupantColor: (occupant) => this.#color(occupant, view?.style),
              ...(view?.occupantShape
                ? { occupantShape: view.occupantShape }
                : { occupantShapeOf: (occupant: Agent) => this.#shape(occupant, view?.style) }),
              ...(view?.occupantShift && { occupantShift: this.#shift(view.occupantShift) }),
              ...(view?.occupantMark && { occupantMark: this.#occupantMark(view.occupantMark) }),
            }),
          );
        }
      } else if (instance instanceof NetworkInstance) {
        const shown = adjust(general, info.label, [
          ...info.members.map((member) => [member, 'agent'] as const),
          [info.fill, 'agent'],
        ]);
        if (!shown) continue;
        instance.scape.addView(
          networkView({
            ...shown,
            nodes: instance.scape,
            graph: instance.graph,
            color: (agent) => {
              if (!instance.sites) return this.#color(agent) ?? colors.gray;
              // A node of its own is drawn in the colour of whoever stands on it, else in its own
              // style's colour, else as a grid's empty cell is.
              const occupant = agent instanceof HostCell ? agent.occupant : undefined;
              const fill = info.fill;
              return (
                (occupant && this.#color(occupant)) ??
                (fill && fill.styles.length > 0 ? this.#color(agent) : undefined) ??
                0xeeeeee
              );
            },
          }),
        );
      } else if (instance instanceof ContinuousInstance) {
        for (const population of instance.scapes) {
          const own = settings.find(
            (view) => view.agent !== undefined && scape.populations.get(view.agent) === population,
          );
          const title =
            instance.scapes.length > 1 ? `${info.label}: ${population.name}` : info.label;
          const member = info.members.find(
            (agent) => scape.populations.get(agent.id) === population,
          );
          const shown = adjust(own ?? general, title, [[member, 'agent']]);
          if (!shown) continue;
          population.addView(
            continuousView({
              ...shown,
              scape: population as never,
              color: (agent: Agent) => this.#color(agent) ?? colors.gray,
              heading: (agent: Agent) => this.#arrowHeading(agent),
              shape: (agent: Agent) => this.#shape(agent),
            }),
          );
        }
      }
    }
  }

  /** Remembers every agent's values as they are once the model has started, for `original`. */
  #keepOriginals(scape: InterpScape): void {
    scape.originals = [...scape.values];
    for (const instance of scape.spaces.values()) {
      if (hasSites(instance)) {
        for (const cell of instance.scape.members) {
          if (isHolder(cell)) cell.originals ??= [...cell.values];
        }
      }
    }
    for (const population of scape.populations.values()) {
      for (const member of population.members) {
        if (member instanceof InterpScape) this.#keepOriginals(member);
        else if (isHolder(member)) member.originals ??= [...member.values];
      }
    }
  }
}

/** Whether a space wraps: its border rule, or the value in this run of the attribute that sets it. */
function isPeriodic(
  rule: BorderRuleSetting | undefined,
  space: { readonly attribute: ReadonlyMap<string, { readonly index: number }> },
  values: readonly unknown[],
): boolean {
  if (rule === undefined || typeof rule === 'string') return rule === 'periodic';
  const attribute = space.attribute.get(rule.periodic);
  return attribute !== undefined && values[attribute.index] === true;
}
