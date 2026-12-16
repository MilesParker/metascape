// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// Ported to Metascape from Ascape 5.6.1: edu.brook.aa.LHVDisaggregate, LHVClan.
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
import { defineModelCode } from '@metascape/engine';
import { buildLongHouseValley, lhvParameters, personParameters } from './build';

/** `LHVDisaggregate`: households made of individual people. */
export const lhvDisaggregate = defineModelCode({
  period: { name: 'year', startOf: (p) => p.startYear },
  parameters: {
    ...lhvParameters({ stopYear: 1350, minFertility: 0.25 }, 'people'),
    ...personParameters(),
  },
  build(root) {
    buildLongHouseValley(root, { households: 'disaggregate' });
  },
});

/** `LHVClan`: the disaggregated model run to AD 1400 with clan series and colours. */
export const lhvClan = defineModelCode({
  period: { name: 'year', startOf: (p) => p.startYear },
  parameters: {
    ...lhvParameters({ stopYear: 1400, minFertility: 0.33 }, 'people'),
    ...personParameters(),
  },
  build(root) {
    buildLongHouseValley(root, { households: 'disaggregate', clanViews: true });
  },
});
