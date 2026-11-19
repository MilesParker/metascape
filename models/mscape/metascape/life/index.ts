// SPDX-License-Identifier: EPL-2.0
import { defineFamily } from '../../../catalog/catalog';
import { lifeMscape } from './models';

export { lifeMscape };

/** Conway's Life as an mscape model, written for Metascape. */
export const family = defineFamily({
  id: 'metascape-examples',
  name: 'Introductory examples',
  collection: 'Metascape examples',
  description:
    'Well-known models written afresh for Metascape as short, readable examples, as mscape models.',
  models: [lifeMscape],
});
