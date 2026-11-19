// SPDX-License-Identifier: EPL-2.0
import type { Model } from '@metascape/engine';
import { suiteLoaders } from '@metascape/models/suites';
import { DATA_SUITE_ID, dataModels } from './data-suite';
import { slug } from './slug';

/** Loads the models of one suite, keyed by model id. */
export async function loadSuite(suiteId: string): Promise<ReadonlyMap<string, Model>> {
  if (suiteId === DATA_SUITE_ID) return dataModels();
  const load = suiteLoaders[suiteId];
  if (!load) throw new Error(`Unknown suite "${suiteId}"`);
  const suite = await load();
  return new Map(suite.models.map((model) => [slug(model.name), model]));
}
