// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// Ported to Metascape from Ascape 5.6.1: edu.brook.retirement.PopulationSmallWorld, PersonSmallWorld.
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
import { defineModelCode } from '@metascape/engine';
import { commonParameters } from './population';
import { buildPopulation } from './person';

/** Retirement timing where each person imitates the 24 cells within two steps on the age lattice. */
export const populationSmallWorld = defineModelCode({
  parameters: commonParameters,
  build(root) {
    buildPopulation(root, root.parameters, 'moore-radius-2');
  },
});
