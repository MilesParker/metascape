// SPDX-License-Identifier: EPL-2.0
import data from './manifest.json';
import type { Manifest, ManifestSuite, ManifestModel } from './types';

export * from './types';

/** Every model and suite, from the generated manifest. */
export const manifest = data as unknown as Manifest;

const byId = new Map(manifest.models.map((model) => [model.id, model]));
const suiteById = new Map(manifest.suites.map((suite) => [suite.id, suite]));

export const modelById = (id: string): ManifestModel | undefined => byId.get(id);

/** Whether the Library lists a model: not one that an mscape model replaces (its address still opens it). */
export const isListed = (model: ManifestModel): boolean => model.replacedBy === undefined;

/** The models the Library, search and command palette list. */
export const listedModels: readonly ManifestModel[] = manifest.models.filter(isListed);

/** The listed models of a suite, in its order. */
export const listedIn = (suite: ManifestSuite): ManifestModel[] =>
  suite.models.map((id) => byId.get(id)!).filter(isListed);

/** The suites with a listed model. */
export const listedSuites: readonly ManifestSuite[] = manifest.suites.filter(
  (suite) => listedIn(suite).length > 0,
);

/**
 * The models of a suite to list beside `model`, as a menu or a path does: those the Library lists,
 * and the model itself when it is one that an mscape model replaces.
 */
export const siblingsOf = (model: ManifestModel): ManifestModel[] =>
  suiteOf(model)
    .models.map((id) => byId.get(id)!)
    .filter((m) => m === model || isListed(m));
export const findSuite = (id: string): ManifestSuite | undefined => suiteById.get(id);
export const suiteOf = (model: ManifestModel): ManifestSuite => suiteById.get(model.suiteId)!;

/** A short name for where a suite's code came from, for its card. */
export function sourceOf(suite: ManifestSuite): string {
  const collection = suite.collection;
  if (collection.startsWith('Brookings')) return 'Brookings';
  if (collection.includes('AMP')) return 'Eclipse AMP';
  if (collection.startsWith('Ascape')) return 'Ascape';
  return 'Metascape';
}

/** A model's place in its suite's path, when the suite is one, among the models listed. */
export function pathPosition(
  model: ManifestModel,
): { index: number; count: number; previous?: ManifestModel; next?: ManifestModel } | undefined {
  const siblings = siblingsOf(model);
  if (siblings.length < 2) return undefined;
  const index = siblings.indexOf(model);
  const previous = siblings[index - 1];
  const next = siblings[index + 1];
  return {
    index,
    count: siblings.length,
    ...(previous && { previous }),
    ...(next && { next }),
  };
}

/** The short name of a model within its suite: "Step C" rather than "Bionland: Step C". */
export function shortName(model: ManifestModel): string {
  const suite = suiteOf(model);
  const prefixes = [suite.name, suite.name.replace(/\s*\(.*\)$/, '')];
  for (const prefix of prefixes) {
    if (model.name.startsWith(`${prefix}: `)) return model.name.slice(prefix.length + 2);
  }
  const colon = model.name.indexOf(': ');
  return colon > 0 ? model.name.slice(colon + 2) : model.name;
}

/** The implementations a model was ported through, as words to search. */
const lineageText = (model: ManifestModel): string =>
  (model.lineage ?? [])
    .map(({ platform, by, source }) => `${platform} ${by ?? ''} ${source ?? ''}`)
    .join(' ');

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

/** Models matching a search over names, summaries, topics, authors and source, best first. */
export function searchModels(query: string): ManifestModel[] {
  const terms = words(query);
  const scored: [ManifestModel, number][] = [];
  for (const model of listedModels) {
    const suite = suiteOf(model);
    if (terms.length === 0) {
      scored.push([model, 0]);
      continue;
    }
    const name = words(`${model.name} ${suite.name}`);
    const rest = words(
      `${model.summary} ${model.description} ${model.tags.join(' ')} ${model.authors ?? ''} ${lineageText(model)} ${suite.collection}`,
    );
    let score = 0;
    let all = true;
    for (const term of terms) {
      const inName = name.some((w) => w.startsWith(term));
      const inRest = rest.some((w) => w.startsWith(term));
      if (!inName && !inRest) {
        all = false;
        break;
      }
      score += inName ? 3 : 1;
    }
    if (all) scored.push([model, score]);
  }
  // Of equal matches, the introductory models first, then catalogue order.
  const rank = (model: ManifestModel) => {
    const at = introductory.indexOf(model.id);
    return at < 0 ? introductory.length : at;
  };
  return scored.sort((a, b) => b[1] - a[1] || rank(a[0]) - rank(b[0])).map(([model]) => model);
}

/**
 * Models to start with, in order: the Introductory bundle (`models/bundles/`). Their suites come
 * first in the Library.
 */
export const introductory: readonly string[] =
  manifest.bundles.find((bundle) => bundle.id === 'introductory')?.models ?? [];

/**
 * The suites to show for a search, each with the model a card opens: the
 * suite's first model, or its best match when searching. Without a search,
 * the introductory suites come first, then the rest in catalogue order.
 */
export function librarySuites(query: string): { suite: ManifestSuite; model: ManifestModel }[] {
  if (words(query).length > 0) {
    const seen = new Set<string>();
    const result: { suite: ManifestSuite; model: ManifestModel }[] = [];
    for (const model of searchModels(query)) {
      if (seen.has(model.suiteId)) continue;
      seen.add(model.suiteId);
      result.push({ suite: suiteOf(model), model });
    }
    return result;
  }
  // An introductory suite's card opens the bundle's model of it.
  const chosen = new Map<ManifestSuite, ManifestModel>();
  for (const id of introductory) {
    const model = byId.get(id);
    if (model && !chosen.has(suiteOf(model))) chosen.set(suiteOf(model), model);
  }
  const order = [...new Set([...chosen.keys(), ...listedSuites])];
  return order.map((suite) => ({ suite, model: chosen.get(suite) ?? listedIn(suite)[0]! }));
}
