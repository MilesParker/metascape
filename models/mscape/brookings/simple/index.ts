// SPDX-License-Identifier: EPL-2.0
import { defineFamily } from '../../../catalog/catalog';
import { simpleMscape } from './models';

export { simpleMscape };

/** The Simple tutorial model of Ascape, as an mscape model. */
export const family = defineFamily({
  id: 'brookings-simple',
  name: 'Simple',
  collection: 'Brookings Institution models (from Ascape)',
  tags: ['tutorial'],
  description:
    'The smallest Ascape example: one agent whose happiness doubles every period and an environment that sometimes breaks it.',
  models: [simpleMscape],
});
