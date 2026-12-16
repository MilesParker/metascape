// SPDX-License-Identifier: EPL-2.0
//
// The Zod schema of the mview metamodel (./types.ts), and how an mview that
// extends another is resolved into a whole one.
import { z } from 'zod';
import { resolveOverlays, type OverlayKind, type ResolveOptions } from '../metamodel/resolve';
import {
  finite,
  id,
  measurementSchema,
  measurementShape,
  parseWith,
  path,
} from '../runspec/schema';
import {
  MVIEW_SCHEMA_VERSION,
  type ChartSeries,
  type EachValue,
  type Formula,
  type FormulaSeries,
  type ChartView,
  type HistogramView,
  type Exploration,
  type LegendEntry,
  type MView,
  type PeriodView,
  type RuleSwitch,
  type SpaceView,
  type View,
} from './types';

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'A colour is written #rrggbb');
const description = z.string().optional();
const role = z.enum(['stage', 'aside']).optional();

const chartSeries: z.ZodType<ChartSeries> = z.strictObject({
  ...measurementShape,
  label: z.string().optional(),
  color: color.optional(),
});

const eachValue: z.ZodType<EachValue> = z.lazy(() =>
  z.union([
    z.strictObject({ attribute: id }),
    z.strictObject({ literal: finite }),
    z.strictObject({ function: id, inputs: z.array(eachValue) }),
  ]),
);

const formula: z.ZodType<Formula> = z.lazy(() =>
  z.union([
    measurementSchema,
    z.strictObject({ ratio: z.tuple([formula, formula]) }),
    z.strictObject({ product: z.tuple([formula, formula]) }),
    z.strictObject({ sum: z.tuple([formula, formula]) }),
    z.strictObject({ scale: formula, by: finite }),
    z.strictObject({ root: formula }),
    z.strictObject({ function: id, inputs: z.array(formula) }),
    z.strictObject({ mean: eachValue, agent: path, where: measurementShape.where }),
    z.strictObject({ literal: finite }),
  ]),
);

const formulaSeries: z.ZodType<FormulaSeries> = z.strictObject({
  formula,
  label: z.string(),
  color: color.optional(),
});

const chartView: z.ZodType<ChartView> = z.strictObject({
  kind: z.literal('chart'),
  description,
  type: z.enum(['timeSeries', 'bars']).optional(),
  title: z.string(),
  series: z.array(z.union([chartSeries, formulaSeries])).min(1, 'A chart has at least one series'),
  role,
  yMin: finite.optional(),
  yMax: finite.optional(),
  yLabel: z.string().optional(),
});

const histogramView: z.ZodType<HistogramView> = z.strictObject({
  kind: z.literal('histogram'),
  description,
  title: z.string(),
  agent: path,
  attribute: id,
  bins: z.number().int().min(1, 'A histogram has at least one bin'),
  min: finite,
  max: finite,
  color: color.optional(),
  role,
});

const legendEntry: z.ZodType<LegendEntry> = z.strictObject({
  color,
  label: z.string(),
  mark: z.enum(['cell', 'agent', 'link']).optional(),
});

const spaceView: z.ZodType<SpaceView> = z.strictObject({
  kind: z.literal('space'),
  description,
  space: path,
  agent: id.optional(),
  title: z.string().optional(),
  role,
  hidden: z.boolean().optional(),
  legend: z.array(legendEntry).optional(),
  background: color.optional(),
  style: id.optional(),
  occupantShape: z.enum(['circle', 'square']).optional(),
  occupantShift: z
    .strictObject({
      description,
      axis: z.enum(['x', 'y']),
      attribute: id,
      per: finite.positive('An occupant is shifted a whole cell by a value more than 0'),
    })
    .optional(),
  occupantMark: z
    .strictObject({
      description,
      attribute: id,
      color,
      side: z.enum(['left', 'right', 'top', 'bottom']),
    })
    .optional(),
});

const view: z.ZodType<View> = z.discriminatedUnion('kind', [
  chartView as z.ZodType<ChartView> & z.ZodObject,
  histogramView as z.ZodType<HistogramView> & z.ZodObject,
  spaceView as z.ZodType<SpaceView> & z.ZodObject,
]);

const periodView: z.ZodType<PeriodView> = z.strictObject({
  description,
  name: z.string(),
  plural: z.string().optional(),
  start: z.union([finite, z.strictObject({ parameter: path })]).optional(),
});

const ruleSwitch: z.ZodType<RuleSwitch> = z.strictObject({
  agent: path,
  enable: z.array(id).optional(),
  disable: z.array(id).optional(),
});

const exploration: z.ZodType<Exploration> = z.strictObject({
  description,
  title: z.string(),
  parameters: z
    .record(path, z.union([z.boolean(), finite, z.string(), z.array(finite)]))
    .optional(),
  rules: z.array(ruleSwitch).optional(),
});

export const mviewSchema: z.ZodType<MView> = z.strictObject({
  schemaVersion: z.literal(MVIEW_SCHEMA_VERSION),
  id,
  label: z.string().optional(),
  description,
  summary: z.string().optional(),
  views: z.record(id, view).optional(),
  includeAutoChart: z.boolean().optional(),
  measures: z.array(measurementSchema).optional(),
  period: periodView.optional(),
  periodsPerSecond: finite.positive('A model runs at more than 0 periods a second').optional(),
  explorations: z.record(id, exploration).optional(),
  fields: z.record(path, z.record(id, z.string().nullable())).optional(),
});

/** Validates the structure of a whole mview, throwing a `ModelFormatError` that lists every problem. */
export const parseMView = (input: unknown): MView => parseWith(mviewSchema, input);

/** Mview files (overlays of mviews). */
export const MVIEW_OVERLAY: OverlayKind = {
  noun: 'mview',
  text: ['label', 'description'],
  schemaVersion: MVIEW_SCHEMA_VERSION,
};

/**
 * Resolves an mview file into a whole {@link MView}: if it `extends` another,
 * that one's own chain applied first, found by `id` among `options.bases`,
 * then its additions, replacements and removals by path. The files are never
 * changed. Throws a `ModelFormatError` for an overlay that does not apply or a
 * result that is not an mview.
 */
export function resolveMView(source: unknown, options: ResolveOptions = {}): MView {
  return parseMView(resolveOverlays(source, options, MVIEW_OVERLAY));
}
