// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// Ported to Metascape from Ascape 5.6.1: edu.brook.retirement.PopulationCoupled, PersonCoupled.
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
import { defineModelCode } from '@metascape/engine';
import { networkParameters } from './population';
import { buildPopulation } from './person';

/**
 * The coupled-subpopulations variant. In the legacy code `Population.createScape`
 * replaces the `PersonCoupled` prototype by a plain `Person`, so this class
 * behaves exactly as `Population` (see the README).
 */
export const populationCoupled = defineModelCode({
  parameters: networkParameters,
  build(root) {
    buildPopulation(root, root.parameters, 'random-by-age');
  },
});
