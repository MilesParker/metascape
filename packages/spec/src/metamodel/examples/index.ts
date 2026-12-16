// SPDX-License-Identifier: EPL-2.0
//
// Example models written by hand in mscape models, kept as fixtures for the tests of
// this package. Foragers, written the same way, is the suite in models/mscape/metascape/forager.
import type { RunSpec } from '../../runspec/types';
import type { Model } from '../types';
import { life } from './life';
import { schelling, schellingRun } from './schelling';
import { stupidModel1 } from './stupid-model-1';

export { life, schelling, schellingRun, stupidModel1 };

/** The examples written for Metascape, keyed by a short name. */
export const examples: Readonly<Record<string, Model>> = { life, schelling };

/** The run spec each example runs by, where it has one, by the example's short name. */
export const exampleRuns: Readonly<Record<string, RunSpec>> = {
  schelling: schellingRun,
};
