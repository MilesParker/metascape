// SPDX-License-Identifier: EPL-2.0
import type { Model } from '@metascape/engine';
import { suiteLoaders } from '@metascape/models/suites';
import { DATA_SUITE_ID, dataModels } from './data-suite';
import { findSuite } from './index';
import { slug } from './slug';

/** Loads the models of one suite, keyed by model id. */
export async function loadSuite(suiteId: string): Promise<ReadonlyMap<string, Model>> {
  if (suiteId === DATA_SUITE_ID) return dataModels();
  const load = suiteLoaders[suiteId];
  if (!load) throw new Error(`Unknown suite "${suiteId}"`);
  const suite = await load();
  // By the model's place in its suite, as the manifest lists them: a saved change of a model's
  // label changes its name, but not its address, until the manifest is built again.
  const ids = findSuite(suiteId)?.models;
  return new Map(
    suite.models.map((model, i) => [
      ids?.length === suite.models.length ? ids[i]! : slug(model.name),
      model,
    ]),
  );
}
