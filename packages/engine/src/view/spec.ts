// SPDX-License-Identifier: EPL-2.0
import type { Agent } from '../agent';
import type { HostCell, Cell } from '../cell';
import type { CellOccupant } from '../cell-occupant';
import type { LocatedAgent } from '../located-agent';
import type { Scape } from '../scape';
import type { Graph } from '../space/graph';
import type { Color } from './color';

/*
 * View specifications describe how a scape of a running model should be
 * shown, without depending on any UI technology. A model adds them to its
 * scapes with `addView`; a front end (such as @metascape/react) renders them.
 * The functions in a spec are called for each agent on every redraw, so they
 * should be cheap and must not change the model.
 */

interface ViewBase {
  readonly title: string;
  /**
   * Where a tool should put the view: `stage` for the main picture of the
   * model, `aside` for a supporting one. Default: spatial views on the stage,
   * charts aside (promoted to the stage when a model has no spatial view).
   */
  readonly role?: 'stage' | 'aside';
}

/** One entry of a view's colour key. */
export interface LegendEntry {
  readonly color: Color;
  readonly label: string;
  /** What carries the colour; default `cell` for lattices, `agent` otherwise. */
  readonly mark?: 'cell' | 'agent' | 'link';
}

interface SpatialBase extends ViewBase {
  /** What the colours mean. Without it, tools show the colours present, named from `key`. */
  readonly legend?: readonly LegendEntry[];
  /**
   * What the model's styles say some colours mean, for a view with no `legend`: tools name
   * the colours present from it, and list those it does not name unlabelled.
   */
  readonly key?: readonly LegendEntry[];
}

/** How an agent is drawn: a circle, a square, or a marker (a circle half the size). */
export type AgentShape = 'circle' | 'square' | 'marker';

/** A scape with a lattice space drawn from above: each cell coloured, with occupants on top. */
export interface GridViewSpec<
  C extends Cell = Cell,
  O extends CellOccupant<C & HostCell> = CellOccupant<C & HostCell>,
> extends SpatialBase {
  readonly type: 'grid';
  /** The scape of cells; its space must be an `Array2D`. */
  readonly scape: Scape<C>;
  /** Colour of each cell. Default: the background. */
  readonly cellColor?: (cell: C) => Color;
  /** Colour of each occupant; `undefined` hides it. Default: occupants are not drawn. */
  readonly occupantColor?: (occupant: O) => Color | undefined;
  /** The shape of every occupant; when not given, each occupant's from `occupantShapeOf`. */
  readonly occupantShape?: AgentShape;
  /** The shape of each occupant. Default `circle`. */
  readonly occupantShapeOf?: (occupant: O) => AgentShape | undefined;
  /**
   * How far each occupant is drawn from the middle of its cell, in cells along X and Y, such as a
   * car partway along its tile. Default: in the middle. A shifted occupant may run over into the
   * next cell; on a periodic lattice what runs past the edge is drawn at the other side.
   */
  readonly occupantShift?: (occupant: O) => readonly [number, number] | undefined;
  /**
   * A small block drawn on an occupant, inside its shape at the middle of one side, such as a mark
   * at the back of a car while it brakes. `undefined`: no mark on that occupant.
   */
  readonly occupantMark?: (
    occupant: O,
  ) => { readonly color: Color; readonly side: 'left' | 'right' | 'top' | 'bottom' } | undefined;
  readonly background?: Color;
}

/** The members of a scape with a continuous space, drawn at their positions. */
export interface ContinuousViewSpec<A extends LocatedAgent = LocatedAgent> extends SpatialBase {
  readonly type: 'continuous';
  /** The scape of agents; its space must be a `Continuous2D`. */
  readonly scape: Scape<A>;
  readonly color?: (agent: A) => Color;
  /** Radius in space units. Default 1. */
  readonly radius?: (agent: A) => number;
  /** Direction in radians; when given, agents are drawn as pointers facing that way. */
  readonly heading?: (agent: A) => number | undefined;
  /** The shape of an agent with no heading. Default `circle`. */
  readonly shape?: (agent: A) => AgentShape | undefined;
  readonly background?: Color;
  /**
   * A shape drawn under the agents, such as the triangle of a simplex: its
   * corners in space units, and optionally a label for each corner.
   */
  readonly outline?: {
    readonly points: readonly (readonly [number, number])[];
    readonly labels?: readonly string[];
  };
}

/** The members of a scape drawn as nodes, with the links of a graph between them. */
export interface NetworkViewSpec<A extends Agent = Agent> extends SpatialBase {
  readonly type: 'network';
  readonly nodes: Scape<A>;
  /** The links: usually the space of `nodes`, or that of another scape the nodes are also members of. */
  readonly graph: Graph<A>;
  readonly color?: (agent: A) => Color;
  /** Default `circle`: nodes evenly spaced on a circle in membership order. */
  readonly layout?: 'circle' | 'force';
  readonly background?: Color;
}

/** Collected series plotted against the period. */
export interface TimeSeriesViewSpec extends ViewBase {
  readonly type: 'timeSeries';
  /** Ids of series in the model's data, for example `wealth.mean`. */
  readonly series: readonly string[];
  /** Colour per series id. Default: a standard palette in order. */
  readonly colors?: Readonly<Record<string, Color>>;
  /** Readable names per series id, in place of the series' own labels. */
  readonly labels?: Readonly<Record<string, string>>;
  readonly yMin?: number;
  readonly yMax?: number;
  /** What the y axis measures, such as "households". */
  readonly yLabel?: string;
}

/** The latest values of several series compared as bars. */
export interface BarsViewSpec extends ViewBase {
  readonly type: 'bars';
  readonly series: readonly string[];
  readonly colors?: Readonly<Record<string, Color>>;
  /** Readable names per series id, in place of the series' own labels. */
  readonly labels?: Readonly<Record<string, string>>;
}

/** The latest sample of a distribution collected with `stat.distribution`. */
export interface HistogramViewSpec extends ViewBase {
  readonly type: 'histogram';
  /** Name of the distribution in the model's data. */
  readonly distribution: string;
  readonly color?: Color;
}

/** Any view a model can ask for. */
export type ViewSpec =
  | GridViewSpec
  | ContinuousViewSpec
  | NetworkViewSpec
  | TimeSeriesViewSpec
  | BarsViewSpec
  | HistogramViewSpec;

/*
 * The helpers below let a model write a spec against its own agent classes
 * and still return a plain `ViewSpec`. The cast is safe in practice because a
 * spec's functions are only ever called with members of the spec's own scape.
 */

/** A grid view, typed by the model's own cell and occupant classes. */
export function gridView<
  C extends Cell,
  O extends CellOccupant<C & HostCell> = CellOccupant<C & HostCell>,
>(spec: Omit<GridViewSpec<C, O>, 'type'>): ViewSpec {
  return { type: 'grid', ...spec } as unknown as ViewSpec;
}

/** A continuous-space view, typed by the model's own agent class. */
export function continuousView<A extends LocatedAgent>(
  spec: Omit<ContinuousViewSpec<A>, 'type'>,
): ViewSpec {
  return { type: 'continuous', ...spec } as unknown as ViewSpec;
}

/** A network view, typed by the model's own agent class. */
export function networkView<A extends Agent>(spec: Omit<NetworkViewSpec<A>, 'type'>): ViewSpec {
  return { type: 'network', ...spec } as unknown as ViewSpec;
}

/** A time-series chart of collected series. */
export function timeSeriesView(spec: Omit<TimeSeriesViewSpec, 'type'>): ViewSpec {
  return { type: 'timeSeries', ...spec };
}

/** A bar chart of the latest values of collected series. */
export function barsView(spec: Omit<BarsViewSpec, 'type'>): ViewSpec {
  return { type: 'bars', ...spec };
}

/** A histogram of a collected distribution. */
export function histogramView(spec: Omit<HistogramViewSpec, 'type'>): ViewSpec {
  return { type: 'histogram', ...spec };
}
