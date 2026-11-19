// SPDX-License-Identifier: EPL-2.0
import { defineFamily } from '../../../catalog/catalog';
import { gasII1Mscape, gasII2Mscape, gasII3Mscape } from './models';

export { gasII1Mscape, gasII2Mscape, gasII3Mscape };

/** The first Sugarscape models as mscape models; the whole book is in the coded family. */
export const family = defineFamily({
  id: 'brookings-sugarscape',
  name: 'Sugarscape',
  collection: 'Brookings Institution models (from Ascape)',
  tags: ['resources', 'economics', 'demography'],
  path: 'book',
  description:
    "Epstein and Axtell's Sugarscape as implemented in Ascape: foraging and growback (II-1 to II-3), " +
    'written as mscape models.',
  models: [gasII1Mscape, gasII2Mscape, gasII3Mscape],
});
