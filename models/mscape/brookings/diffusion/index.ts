// SPDX-License-Identifier: EPL-2.0
import { defineFamily } from '../../../catalog/catalog';
import {
  abcDiffusionMscape,
  abcdefDiffusionMscape,
  abDiffusionMscape,
  bigAbcdefDiffusionBWMscape,
  bigAbcdefDiffusionMscape,
} from './models';

export {
  abcDiffusionMscape,
  abcdefDiffusionMscape,
  abDiffusionMscape,
  bigAbcdefDiffusionBWMscape,
  bigAbcdefDiffusionMscape,
};

/** Diffusion of behavior through a lattice (Young; Axtell), written as mscape models. */
export const family = defineFamily({
  id: 'brookings-diffusion',
  name: 'Diffusion',
  collection: 'Brookings Institution models (from Ascape)',
  tags: ['diffusion', 'social norms'],
  description:
    'Diffusion in social networks: cells adopt a behavior by its inherent payoff and how many neighbors have adopted it, with random error. Two, three and six actions.',
  models: [
    abDiffusionMscape,
    abcDiffusionMscape,
    abcdefDiffusionMscape,
    bigAbcdefDiffusionMscape,
    bigAbcdefDiffusionBWMscape,
  ],
});
