// SPDX-License-Identifier: EPL-2.0
import { defineFamily } from '../../../catalog/catalog';
import { simple } from './simple';

export { simple, SimpleAgent } from './simple';

/** The Simple tutorial model of Ascape. */
export const family = defineFamily({
  id: 'brookings-simple-coded',
  name: 'Simple (coded)',
  collection: 'Brookings Institution models (from Ascape)',
  tags: ['tutorial'],
  description:
    'The smallest Ascape example: one agent whose happiness doubles every period and an environment that sometimes breaks it.',
  models: [simple],
});
