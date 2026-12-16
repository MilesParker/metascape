// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// Ported to Metascape from Ascape 5.6.1: edu.brook.pd.PD2D, PD2DCellular, PD2DDemo, PD2DSmallWorld, Player.
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles T. Parker and contributors, under EPL-2.0.
import { defineModelCode } from '@metascape/engine';
import { buildDemographicPd, pdParameters } from './demographic-pd';

const parameters = pdParameters({ latticeWidth: 20, latticeHeight: 20 });

/** `edu.brook.pd.PD2D`: a 20 x 20 von Neumann torus. */
export const pd2d = defineModelCode({
  parameters,
  build: (root) => buildDemographicPd(root, { lattice: 'vonNeumann', ageStats: true }),
});

/**
 * `edu.brook.pd.PD2DSmallWorld`: its small-world lattice line is commented
 * out in the legacy source, so it is PD2D with a rebuilt (still von Neumann) lattice.
 */
export const pd2dSmallWorld = defineModelCode({
  parameters,
  build: (root) => buildDemographicPd(root, { lattice: 'vonNeumann', ageStats: true }),
});

/**
 * `edu.brook.pd.PD2DCellular`: the lattice is Ascape's default
 * `Array2DSmallWorld`, which is a bounded Moore lattice without rewired links.
 */
export const pd2dCellular = defineModelCode({
  parameters,
  build: (root) => buildDemographicPd(root, { lattice: 'smallWorld', ageStats: true }),
});

/**
 * `edu.brook.pd.PD2DDemo`: the same game on a 30 x 30 torus with fewer
 * statistics. The legacy class cannot run (see the README); this is the
 * intended model.
 */
export const pd2dDemo = defineModelCode({
  parameters: pdParameters({ latticeWidth: 30, latticeHeight: 30 }),
  build: (root) => buildDemographicPd(root, { lattice: 'vonNeumann', ageStats: false }),
});
