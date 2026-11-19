// SPDX-License-Identifier: EPL-2.0
import { defineFamily } from '../../../catalog/catalog';
import { conwayLifeMscape, conwayLifeSmallWorldMscape, smallConwayLifeMscape } from './models';

export { conwayLifeMscape, conwayLifeSmallWorldMscape, smallConwayLifeMscape };

/** The Brookings Life models, written as mscape models. */
export const family = defineFamily({
  id: 'brookings-life',
  name: "Conway's Life",
  collection: 'Brookings Institution models (from Ascape)',
  tags: ['cellular automata'],
  description:
    "John Conway's cellular automaton in three Ascape forms: the full model, a small-world neighborhood variant and a condensed version.",
  models: [smallConwayLifeMscape, conwayLifeMscape, conwayLifeSmallWorldMscape],
});
