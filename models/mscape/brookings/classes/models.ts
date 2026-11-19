// SPDX-License-Identifier: EPL-2.0
import { type Curation, type RunSpec } from '@metascape/spec';
import { fromMscape } from '../../../catalog/mscape';
import { classesModelOne } from '../../../coded/brookings/classes/models';
import modelOneSource from './ClassesModelOne.mscape.json';

/** The chart of the coded models: the coded models' demands in the latest encounter. */
const curation: Curation = {
  schemaVersion: 1,
  model: 'classes',
  charts: [
    {
      title: 'Demands in the latest encounter',
      series: (['low', 'medium', 'high'] as const).map((level) => ({
        measure: 'count' as const,
        agent: 'bargainer',
        attribute: 'demand',
        qualifier: level,
        label: level[0]!.toUpperCase() + level.slice(1),
      })),
      yMin: 0,
    },
  ],
};

/** The paper's figures 2 and 3, which are settings of Model One. */
const runSpecs: RunSpec[] = [
  {
    schemaVersion: 1,
    id: 'figure2',
    label: 'Figure 2',
    model: 'classes',
    parameters: [
      { kind: 'single', attribute: 'minimumMemorySize', value: 20 },
      { kind: 'single', attribute: 'maximumMemorySize', value: 20 },
    ],
  },
  {
    schemaVersion: 1,
    id: 'figure3',
    label: 'Figure 3',
    model: 'classes',
    incorporates: ['figure2'],
    parameters: [{ kind: 'single', attribute: 'highLowStart', value: true }],
  },
];

/**
 * Model One written in mscape models (a pilot, beside the coded port):
 * each memory is an agent nested in its bargainer.
 */
export const classesModelOneMscape = fromMscape(modelOneSource, {
  name: 'Emergence of Classes: Model One',
  provenance: {
    ...classesModelOne.provenance!,
    note: 'Written in mscape models from the coded port. Each memory is an agent held by its bargainer; there is no simplex view. Figures 2 and 3 are its runs.',
  },
  curation,
  runSpecs,
});
