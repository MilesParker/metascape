// SPDX-License-Identifier: EPL-2.0
import { defineFamily } from '../../../catalog/catalog';
import { conwayLife, conwayLifeSmallWorld, smallConwayLife } from './life-models';

export { conwayLife, conwayLifeSmallWorld, smallConwayLife };

/** The Brookings Life models. */
export const family = defineFamily({
  id: 'brookings-life-coded',
  name: "Conway's Life (coded)",
  collection: 'Brookings Institution models (from Ascape)',
  tags: ['cellular automata'],
  description:
    "John Conway's cellular automaton in three Ascape forms: the full model, a small-world neighborhood variant and a condensed version.",
  models: [smallConwayLife, conwayLife, conwayLifeSmallWorld],
});
