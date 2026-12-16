// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// Ported to Metascape from Ascape 5.6.1: edu.brook.aa.LHV, LHVGreedy.
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
import { defineModelCode } from '@metascape/engine';
import { buildLongHouseValley, lhvParameters } from './build';

/**
 * Artificial Anasazi, Long House Valley (`LHV`): aggregate households of five
 * farm maize under the reconstructed climate of AD 800-1350; the modelled
 * household count is recorded beside the archaeological record.
 */
export const lhv = defineModelCode({
  parameters: lhvParameters({ stopYear: 1350, minFertility: 0.125 }),
  period: { name: 'year', startOf: (p) => p.startYear },
  explorations: [
    {
      title: 'Poorer harvests',
      description:
        'At the legacy defaults the valley holds far more households than the record (see the note). Cut yields and compare the two lines.',
      parameters: { harvestAdjustment: 0.6 },
    },
  ],
  build(root) {
    buildLongHouseValley(root, { households: 'aggregate' });
  },
});

/**
 * `LHVGreedy`: the LHV model with `HouseholdGreedy` households, a "very
 * preliminary exploration" whose buffer-farm claiming is commented out, so
 * it behaves like {@link lhv}.
 */
export const lhvGreedy = defineModelCode({
  parameters: lhvParameters({ stopYear: 1350, minFertility: 0.125 }),
  period: { name: 'year', startOf: (p) => p.startYear },
  build(root) {
    buildLongHouseValley(root, { households: 'greedy' });
  },
});
