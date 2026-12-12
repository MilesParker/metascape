// SPDX-License-Identifier: EPL-2.0
//
// The default charts of a model, made from the model rather than kept in it,
// as AMF's generators made them (docs/metaabm-gaps.md, gap 5): one chart for
// each styled agent, with a series for each option of its state attributes and
// two for each of its booleans, true and false. Each series is coloured as the
// agent's styles draw that value, where that can be read from them. Tools show
// them besides an mview's own views, unless the mview leaves them out
// (`includeAutoChart`).
import { seriesOf } from '../runspec/measure';
import { namedValues } from '../metamodel/named-values';
import type { Agent, Model, Scape } from '../metamodel/types';
import type { ChartSeries, ChartView } from './types';

/** The ID of an agent's default chart; no view of an mview has one like it. */
export const autoChartId = (agent: string) => `auto.${agent}`;

/**
 * The default chart of each styled agent type of the root scape, by its ID
 * ({@link autoChartId}), in the order the agents are declared. An agent with
 * no state or boolean attribute has none, nor does one whose counts the run
 * does not record (those of a nested scape).
 */
export function autoCharts(model: Model): Record<string, ChartView> {
  const charts: Record<string, ChartView> = {};
  for (const [id, agent] of Object.entries(model.agents ?? {}) as [string, Agent | Scape][]) {
    if (Object.keys(agent.styles ?? {}).length === 0) continue;
    const series = namedValues(agent).map(({ attribute, value, label }): ChartSeries => ({
      measure: 'count',
      agent: id,
      attribute,
      qualifier: value,
      label,
    }));
    const recorded = series.filter((s) => seriesOf(model, s) !== undefined);
    if (recorded.length === 0) continue;
    charts[autoChartId(id)] = {
      kind: 'chart',
      title: agent.pluralLabel ?? agent.label ?? id,
      series: recorded,
      yMin: 0,
    };
  }
  return charts;
}
