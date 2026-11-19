// SPDX-License-Identifier: EPL-2.0
import type { Curation } from '@metascape/spec';
import { fromMscape } from '../../../catalog/mscape';
import { simple } from '../../../coded/brookings/simple';
import source from './Simple.mscape.json';

/** The coded model's chart: the maximum happiness, which is the subject's. */
const curation: Curation = {
  schemaVersion: 1,
  model: 'simple',
  charts: [
    {
      title: 'Happiness',
      series: [
        {
          measure: 'maximum',
          agent: 'subject',
          attribute: 'happiness',
          label: 'Maximum happiness',
        },
      ],
      yMin: 0,
    },
  ],
};

/**
 * Simple written in the mscape model, beside the coded port. The subject and the environment are
 * two agent types, and there is no lattice, which stays empty in the coded model.
 */
export const simpleMscape = fromMscape(source, {
  name: 'Simple',
  provenance: {
    ...simple.provenance!,
    note: 'Written in the mscape model from the coded port. The subject and the environment are two agent types, and the empty lattice is left out.',
  },
  curation,
});
