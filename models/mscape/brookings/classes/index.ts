// SPDX-License-Identifier: EPL-2.0
import { defineFamily } from '../../../catalog/catalog';
import { classesModelOneMscape } from './models';

export { classesModelOneMscape };

/** Model One of the Emergence of Classes bargaining model of Axtell, Epstein and Young. */
export const family = defineFamily({
  id: 'brookings-classes',
  name: 'Emergence of Classes',
  collection: 'Brookings Institution models (from Ascape)',
  tags: ['game theory', 'economics'],
  description:
    'A multi-agent bargaining model in which conventions about fair shares emerge from local encounters, written as an mscape model.',
  models: [classesModelOneMscape],
});
