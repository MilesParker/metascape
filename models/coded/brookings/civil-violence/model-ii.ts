// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// Ported to Metascape from Ascape 5.6.1: edu.brook.cv.CVModelInterGroup, CVModelInterGroupRetr, CitizenBlueGreen and edu.brook.cv.paper.CVModelII, CVModelIIRun1, CVModelIIRun2and3, CVModelIIRun4aandb.
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
import { defineIntergroupModel, LIVE_INTERGROUP } from './core';

/** `edu.brook.cv.CVModelInterGroup`: the Model II base (no cops, legitimacy 0.80). */
export const cvModelInterGroup = defineIntergroupModel({
  variant: { kind: 'intergroup' },
});

/**
 * `edu.brook.cv.CVModelInterGroupRetr`: citizens decide with the retaliation
 * estimate. The legacy class selects a rule that was never added, which throws
 * in Ascape; this port runs the evidently intended rule order.
 */
export const cvModelInterGroupRetr = defineIntergroupModel({
  variant: { kind: 'intergroup', retaliation: true },
});

/** `edu.brook.cv.paper.CVModelII`: Model II of the paper. */
export const cvModelII = defineIntergroupModel({
  variant: { kind: 'intergroup' },
});

/** `CVModelIIRun1`: legitimacy 0.90, no cops. */
export const cvModelIIRun1 = defineIntergroupModel(
  {
    variant: { kind: 'intergroup' },
  },
  { initialCopDensity: 0, legitimacy: 0.9 },
  // Too calm for vision or the memory of killings to matter in a short run.
  ['legitimacy', 'activeThreshold', 'fissionProbability', 'deathAge'],
);

/** `CVModelIIRun2and3`: legitimacy 0.80, no cops. */
export const cvModelIIRun2and3 = defineIntergroupModel(
  {
    variant: { kind: 'intergroup' },
  },
  { initialCopDensity: 0, legitimacy: 0.8 },
);

/** `CVModelIIRun4aandb`: legitimacy 0.80 with 4% cops as peacekeepers. */
export const cvModelIIRun4aandb = defineIntergroupModel(
  {
    variant: { kind: 'intergroup' },
  },
  { initialCopDensity: 0.04, legitimacy: 0.8 },
  // With cops, their vision and the jail term matter too.
  [...LIVE_INTERGROUP, 'copVision', 'jailTerm'],
);
