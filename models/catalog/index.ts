// SPDX-License-Identifier: EPL-2.0
//
// The model catalogue: every suite found by its suite file
// (docs/suites-and-mviews.md), loaded. Loading it all compiles every model;
// a model picker loads suites one at a time with `suiteLoaders` instead.
import type { Model } from '@metascape/engine';
import type { Suite } from './catalog';
import { suiteLoaders, suiteSources } from './suites';

export { PROJECT_COPYRIGHT, type Suite } from './catalog';
export { loadSuite } from './load-suite';
export { bundles, modelsOf, suiteLoaders, suiteSources, type SuiteSource } from './suites';

/** Every suite, in catalogue order. */
export const catalog: readonly Suite[] = await Promise.all(
  suiteSources.map((source) => suiteLoaders[source.id]!()),
);

/** Every model in the catalogue, suite by suite. */
export const models: readonly Model[] = catalog.flatMap((suite) => suite.models);
