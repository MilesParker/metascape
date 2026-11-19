// SPDX-License-Identifier: EPL-2.0
import { defineFamily } from '../../../catalog/catalog';
import { civilViolenceIRuns, cvModelIMscape } from './models';

export { civilViolenceIRuns, cvModelIMscape };

/** Model I of Civil Violence as an mscape model, with Runs 1 to 5 of the paper as its run specs. */
export const family = defineFamily({
  id: 'brookings-civil-violence',
  name: 'Civil Violence',
  collection: 'Brookings Institution models (from Ascape)',
  tags: ['conflict'],
  description:
    "Joshua Epstein's civil violence model of rebellion against a central authority (Model I), written as an mscape model, with the runs of the paper.",
  models: [cvModelIMscape],
});
