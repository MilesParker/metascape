// SPDX-License-Identifier: EPL-2.0
import type { Model } from '@metascape/engine';
import type { ChartView, Measurement, MView } from '@metascape/spec';
import { PROJECT_COPYRIGHT } from '@metascape/models';
import { slug } from './slug';

export const DATA_SUITE_ID = 'metascape-data';

/** The suite of models written purely as data, compiled on demand. */
export const DATA_SUITE = {
  id: DATA_SUITE_ID,
  name: 'Written as data',
  collection: 'Metascape examples',
  description: 'Models defined in the mscape model, with no model code.',
  tags: ['mscape model'],
  license: 'EPL-2.0',
  copyright: PROJECT_COPYRIGHT,
} as const;

const count = (agent: string, attribute?: string, qualifier?: string): Measurement => ({
  measure: 'count',
  agent,
  ...(attribute !== undefined && { attribute }),
  ...(qualifier !== undefined && { qualifier }),
});
const of = (measure: Measurement['measure'], agent: string, attribute: string): Measurement => ({
  measure,
  agent,
  attribute,
});

/** An mview of charts only, each given as `[id, title, series, yMin?]`. */
const charts = (id: string, ...list: [string, string, Measurement[], number?][]): MView => ({
  schemaVersion: 1,
  id,
  views: Object.fromEntries(
    list.map(([key, title, series, yMin]): [string, ChartView] => [
      key,
      { kind: 'chart', title, series, ...(yMin !== undefined && { yMin }) },
    ]),
  ),
});

/** How each example is shown, by its key in the examples of `@metascape/spec`. */
export const DATA_MVIEWS: Readonly<Record<string, MView>> = {
  life: charts('life', ['liveCells', 'Live cells', [count('cell', 'on')], 0]),
  schelling: charts(
    'schelling',
    ['happyResidents', 'Happy residents', [count('resident', 'happy'), count('resident')], 0],
    ['similarNeighbours', 'Similar neighbours', [of('average', 'resident', 'similar')], 0],
    [
      'groups',
      'Groups',
      [count('resident', 'group', 'red'), count('resident', 'group', 'blue')],
      0,
    ],
  ),
  forager: charts(
    'forager',
    ['foragers', 'Foragers', [count('forager')], 0],
    ['energy', 'Energy', [of('average', 'forager', 'energy'), of('maximum', 'forager', 'energy')]],
    ['food', 'Food', [of('average', 'patch', 'food')], 0],
    ['age', 'Age', [of('average', 'forager', 'age'), of('maximum', 'forager', 'age')]],
  ),
};

/** The id of an example's model in the catalogue. */
export const dataModelId = (key: string): string => `data-${slug(key)}`;

/** An example compiled with its mview, and the run spec it runs by. */
export function compileExample(spec: typeof import('@metascape/spec'), key: string): Model {
  const mview = DATA_MVIEWS[key];
  const runSpec = spec.exampleRuns[key];
  return spec.compileModel(spec.examples[key]!, {
    ...(mview && { mview }),
    ...(runSpec && { runSpec }),
  });
}

/** The data-defined models, keyed by model id. */
export async function dataModels(): Promise<ReadonlyMap<string, Model>> {
  const spec = await import('@metascape/spec');
  return new Map(
    Object.keys(spec.examples).map((key) => [dataModelId(key), compileExample(spec, key)]),
  );
}
