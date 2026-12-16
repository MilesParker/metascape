// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// Ported to Metascape from Ascape 5.6.1: name.milesparker.spatialipd.PD2DGA, PD2DGA_CLOSEST, PD2DGA_FURTHEST, PD2DGA_PREFERENCE, PD2DGA_RANDOM, PD2DGAMulti, PD2DGAMultiple, PD2DGAMultipleTo.
// Original: Copyright 2000 Miles T. Parker.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles T. Parker and contributors, under EPL-2.0.
import { defineModelCode } from '@metascape/engine';
import { buildSpatialIpd, gaParameters, type GaBuildOptions } from './spatial-ipd';

function ga(options: GaBuildOptions) {
  return defineModelCode({
    parameters: gaParameters,
    build: (root) => buildSpatialIpd(root, options),
  });
}

/** `PD2DGA`: each player plays one random occupied neighbor per period. */
export const pd2dga = ga({ plays: ['random'] });

/** `PD2DGA_RANDOM`: identical to `PD2DGA`; it selects the random-neighbor rule that is already on. */
export const pd2dgaRandom = ga({
  plays: ['random'],
});

/** `PD2DGA_CLOSEST`: each player plays the neighbor with the most similar chromosome. */
export const pd2dgaClosest = ga({
  plays: ['closest'],
});

/** `PD2DGA_FURTHEST`: each player plays the neighbor with the least similar chromosome. */
export const pd2dgaFurthest = ga({
  plays: ['furthest'],
});

/** `PD2DGA_PREFERENCE`: a preference gene decides between the closest and the furthest neighbor. */
export const pd2dgaPreference = ga({ plays: ['preference'], closenessChart: true });

/** `PD2DGAMulti`: `PD2DGA` plus a run-data export of the commonest genomes; see {@link pd2dgaMultiDesign}. */
export const pd2dgaMulti = ga({ plays: ['random'] });

/** `PD2DGAMultiple`: batch harness with the preference rule added to random play; see {@link pd2dgaMultipleDesign}. */
export const pd2dgaMultiple = ga({ plays: ['random', 'preference'] });

/** `PD2DGAMultipleTo`: batch harness that runs until extinction; see {@link pd2dgaMultipleToDesign}. */
export const pd2dgaMultipleTo = ga({ plays: ['random', 'closest'], stopWhenExtinct: true });
