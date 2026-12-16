// SPDX-License-Identifier: EPL-2.0
//
// The mview: how a model is presented, separate from the model itself (R24
// in docs/metamodel-review.md; docs/suites-and-mviews.md). MetaABM had no
// counterpart: Ascape's views (its ChartView beside the views of scapes) were
// made in code, and AMP's tools charted what a model gathered. An mview names,
// in terms of the model's own agents, attributes and acts, the views to show
// (charts and the views of its spaces), the measures worth recording, what its
// periods are, things to try, how an inspector names fields and a one-line
// summary. Which parameters take effect at once is not given: Studio works it
// out from the acts that read them (`iterationParameters`).
//
// An mview is kept in a file of its own (`Name.mview.json`). A suite names the
// one its models use, a model may name another, and one mview may extend
// another (`extends`) and change only what differs, as a model overlay does.
// It is checked against every model that uses it.

import type { AgentId, AttributeId, AttributeRef, FunctionId } from '../metamodel/types';
import type { Measurement } from '../runspec/types';

/** The version of the mview metamodel described here. */
export const MVIEW_SCHEMA_VERSION = 1;

/** A colour, as `#rrggbb`. */
export type ColorText = string;

/** What every element of an mview may say about itself. */
export interface Described {
  /** What the element is for. JSON has no comments: this is where its documentation goes. */
  description?: string | undefined;
}

/** Where a tool puts a view: `stage` for the main picture of the model, `aside` for a supporting one. */
export type ViewRole = 'stage' | 'aside';

/**
 * A value worked out from measurements, as a run goes: a measurement, the ratio of two
 * (0 when the second is 0), their product, their sum, one scaled by a number, or the square root of one
 * (0 if it is below 0). Not in ATest. Also, not in ATest either:
 * - `function`: a function of the core library's numeric operators, math or 2D vectors, of formulas;
 * - `mean`: the mean of a value worked out on each agent of a type (only those `where` chooses),
 *   which may be a 2D vector: polarization is the magnitude of the mean of `along(heading, 1)`;
 * - `literal`: a number.
 * A formula a chart shows is a number.
 */
export type Formula =
  | Measurement
  | { ratio: [Formula, Formula] }
  | { product: [Formula, Formula] }
  | { sum: [Formula, Formula] }
  | { scale: Formula; by: number }
  | { root: Formula }
  | { function: FunctionId; inputs: Formula[] }
  | { mean: EachValue; agent: AgentId; where?: Measurement['where'] }
  | { literal: number };

/**
 * A value worked out on each agent of a type, for a formula's `mean`: an attribute of the agent,
 * a number, or a function of the core library's numeric operators, math or 2D vectors, of them.
 */
export type EachValue =
  { attribute: AttributeId } | { literal: number } | { function: FunctionId; inputs: EachValue[] };

/** One line of a chart worked out from measurements, such as the share of the free who are quiescent. */
export interface FormulaSeries {
  formula: Formula;
  /** Required: a formula has no name in the model's labels. */
  label: string;
  color?: ColorText | undefined;
}

/** Whether a series of a chart is a formula. */
export const isFormulaSeries = (series: ChartSeries | FormulaSeries): series is FormulaSeries =>
  'formula' in series;

/** The measurements a formula is made of. */
export function formulaMeasurements(formula: Formula): Measurement[] {
  if ('measure' in formula) return [formula];
  if ('ratio' in formula) return formula.ratio.flatMap(formulaMeasurements);
  if ('product' in formula) return formula.product.flatMap(formulaMeasurements);
  if ('sum' in formula) return formula.sum.flatMap(formulaMeasurements);
  if ('root' in formula) return formulaMeasurements(formula.root);
  if ('function' in formula) return formula.inputs.flatMap(formulaMeasurements);
  if ('mean' in formula || 'literal' in formula) return [];
  return formulaMeasurements(formula.scale);
}

/** One line of a chart: a measure, and how to show it. */
export interface ChartSeries extends Measurement {
  /** Default: from the labels of the model (`Count(Individual.Status=Dead)` is "Dead"). */
  label?: string | undefined;
  color?: ColorText | undefined;
}

/**
 * A chart of measures (Ascape's ChartView). A time series plots them over the
 * periods of a run; bars compare their latest values.
 */
export interface ChartView extends Described {
  kind: 'chart';
  /** Default `timeSeries`. */
  type?: 'timeSeries' | 'bars' | undefined;
  title: string;
  series: (ChartSeries | FormulaSeries)[];
  role?: ViewRole | undefined;
  yMin?: number | undefined;
  yMax?: number | undefined;
  /** What the y axis measures, such as "individuals". */
  yLabel?: string | undefined;
}

/**
 * A histogram of an attribute over the agents of a type, as of the latest
 * period (Ascape's histogram chart): how many have a value in each of equal
 * bins from `min` to `max`. Values outside count in the first or last bin.
 */
export interface HistogramView extends Described {
  kind: 'histogram';
  title: string;
  /** The agent type, by its path from the root scape. */
  agent: AgentId;
  /** A numeric attribute of the agent type. */
  attribute: string;
  /** The number of bins. */
  bins: number;
  min: number;
  max: number;
  color?: ColorText | undefined;
  role?: ViewRole | undefined;
}

/** One entry of a view's colour key. */
export interface LegendEntry {
  color: ColorText;
  label: string;
  /** What carries the colour; default `cell` for lattices, `agent` otherwise. */
  mark?: 'cell' | 'agent' | 'link' | undefined;
}

/**
 * The view of one of the model's spaces: a lattice from above, the agents of a
 * continuous space at their positions, or a network's nodes and links. Every
 * space has one by default, coloured by the styles of the agents in it; a
 * space view changes that default or hides it.
 */
export interface SpaceView extends Described {
  kind: 'space';
  /** The space, as `space` or, in a nested scape, `scape.space`. */
  space: string;
  /**
   * For a continuous space that holds several agent types, which is drawn
   * separately: the agent type this view is of. Default: every one.
   */
  agent?: AgentId | undefined;
  /** Default: the space's label. */
  title?: string | undefined;
  role?: ViewRole | undefined;
  /** Leaves the space undrawn. */
  hidden?: boolean | undefined;
  /** What the colours mean. Without it, tools show the colours present, unlabelled. */
  legend?: LegendEntry[] | undefined;
  background?: ColorText | undefined;
  /**
   * For a lattice: the ID of the style its agents (the cells, and whatever stands on them) are
   * drawn with, where they have one of that ID, else their first. A lattice may have several
   * views, each with a style of its own, such as a view of the norms its cells hold and another
   * of their radii.
   */
  style?: string | undefined;
  /** For a lattice: the shape occupants are drawn as. Default: from their style. */
  occupantShape?: 'circle' | 'square' | undefined;
  /** For a lattice: occupants drawn shifted from the middle of their cells by one of their attributes. */
  occupantShift?: OccupantShift | undefined;
  /** For a lattice: a small block drawn on an occupant while one of its attributes is true. */
  occupantMark?: OccupantMark | undefined;
}

/**
 * How far a lattice's occupants are drawn from the middle of their cells: along one axis, by
 * one of their numeric attributes over `per` cells, so that an occupant whose attribute is `per`
 * is drawn a whole cell along. As Ascape's Traffic draws a car partway along its tile, the
 * shifted occupant may run over into the next cell; on a periodic lattice, the part past the
 * edge is drawn at the other side. Each row is drawn in order along the axis, so an occupant
 * further along covers what runs over from the one behind it. Occupants without the attribute
 * are drawn in the middle of their cells, as are all of them where a cell is too small to draw
 * shapes in. Not in Ascape's view settings, where a draw feature did this in code.
 */
export interface OccupantShift extends Described {
  axis: 'x' | 'y';
  /** A numeric attribute of the lattice's occupants. */
  attribute: AttributeId;
  /** The value of the attribute that shifts an occupant a whole cell: more than 0. */
  per: number;
}

/**
 * A small block on an occupant of a lattice, drawn while one of its boolean attributes is true,
 * such as a mark at the back of a car while it brakes. The block is drawn inside the occupant's
 * shape, at the middle of the side given, and goes where the occupant goes. Not in Ascape's view
 * settings.
 */
export interface OccupantMark extends Described {
  /** A boolean attribute of the lattice's occupants. */
  attribute: AttributeId;
  color: ColorText;
  side: 'left' | 'right' | 'top' | 'bottom';
}

/** Any view of an mview. */
export type View = ChartView | HistogramView | SpaceView;

/** What the model's periods are, such as years starting in AD 800. */
export interface PeriodView extends Described {
  /** What one period is, singular, such as "year". */
  name: string;
  /** Default `name` + "s". */
  plural?: string | undefined;
  /** The period the model starts at: a number, or a parameter of the model that holds it. Default 0. */
  start?: number | { parameter: AttributeRef } | undefined;
}

/** Rules a thing to try switches on or off, among the rules of one agent type. */
export interface RuleSwitch {
  /** The agent type, or the model's own ID for the rules of the model as a whole. */
  agent: string;
  /** IDs of rule acts to switch on. */
  enable?: string[] | undefined;
  /** IDs of rule acts to switch off. */
  disable?: string[] | undefined;
}

/** A thing to try: a small change, made in one action, that shows something about the model. */
export interface Exploration extends Described {
  title: string;
  /**
   * Parameter values to set, by attribute (`maxVision`, `world.periodic`).
   * Those that are not live take effect on restart.
   */
  parameters?: Record<AttributeRef, boolean | number | string | number[]> | undefined;
  rules?: RuleSwitch[] | undefined;
}

/** How a model is presented. */
export interface MView extends Described {
  schemaVersion: typeof MVIEW_SCHEMA_VERSION;
  /** Unique among the mviews of a suite; what another mview `extends`. */
  id: string;
  label?: string | undefined;
  /** One line for galleries and lists. Default: the first sentence of the model's description. */
  summary?: string | undefined;
  /** The views, by ID, in the order a tool lists them. */
  views?: Record<string, View> | undefined;
  /**
   * Whether tools show the model's default charts after these views: one for
   * each styled agent type, counting its agents in each value of its state
   * and boolean attributes (`autoCharts`). Default true; false where the
   * views chart the same counts.
   */
  includeAutoChart?: boolean | undefined;
  /**
   * Measures worth recording besides those charted. They, and every series of
   * the charts, are recorded as the model runs, whether or not the model
   * gathers the attributes they are of; the model runs as it did.
   */
  measures?: Measurement[] | undefined;
  period?: PeriodView | undefined;
  /**
   * How many periods a second a tool runs the model at to start with, more than 0. Default: the
   * tool's own (Studio's is 30).
   */
  periodsPerSecond?: number | undefined;
  /** Things to try, by ID, in order. */
  explorations?: Record<string, Exploration> | undefined;
  /**
   * How an inspector names an agent's attributes: by agent type, then
   * attribute, a label, or `null` to leave the attribute out.
   */
  fields?: Record<AgentId, Record<string, string | null>> | undefined;
}

/** An mview that builds on another, before it is resolved (`resolveMView`). */
export interface MViewOverlay extends Described {
  schemaVersion?: typeof MVIEW_SCHEMA_VERSION | undefined;
  id: string;
  /** The ID of the mview it builds on. */
  extends: string;
  label?: string | undefined;
  /** Elements to add, by path (`views.population`, `explorations.blindAgents`). */
  add?: Record<string, unknown> | undefined;
  /** Replacements, by the same paths. */
  replace?: Record<string, unknown> | undefined;
  /** Paths to remove. */
  remove?: string[] | undefined;
}
