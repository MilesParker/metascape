// SPDX-License-Identifier: EPL-2.0
import data from './manifest.json';
import type { Manifest, ManifestSuite, ManifestModel } from './types';

export * from './types';

/** Every model and suite, from the generated manifest. */
export const manifest = data as unknown as Manifest;

const byId = new Map(manifest.models.map((model) => [model.id, model]));
const suiteById = new Map(manifest.suites.map((suite) => [suite.id, suite]));

export const modelById = (id: string): ManifestModel | undefined => byId.get(id);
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

/** A model's place in its suite's path, when the suite is one. */
export function pathPosition(
  model: ManifestModel,
): { index: number; count: number; previous?: ManifestModel; next?: ManifestModel } | undefined {
  const suite = suiteOf(model);
  if (suite.models.length < 2) return undefined;
  const index = suite.models.indexOf(model.id);
  const previous = index > 0 ? byId.get(suite.models[index - 1]!) : undefined;
  const next = byId.get(suite.models[index + 1] ?? '');
  return {
    index,
    count: suite.models.length,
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
  for (const model of manifest.models) {
    const suite = suiteOf(model);
    if (terms.length === 0) {
      scored.push([model, 0]);
      continue;
    }
    const name = words(`${model.name} ${suite.name}`);
    const rest = words(
      `${model.summary} ${model.description} ${model.tags.join(' ')} ${model.authors ?? ''} ${model.portedFrom ?? ''} ${suite.collection}`,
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

/** Models to start with, in order; their suites come first in the Library. */
export const introductory: readonly string[] = [
  'game-of-life',
  'boids',
  'schelling-segregation',
  'epidemic-sir-on-a-small-world-network',
  'wolf-sheep-predation',
  'sugarscape',
];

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
  const first = introductory
    .map((id) => byId.get(id))
    .filter((model): model is ManifestModel => model !== undefined)
    .map((model) => suiteOf(model));
  const order = [...new Set([...first, ...manifest.suites])];
  return order.map((suite) => ({ suite, model: byId.get(suite.models[0]!)! }));
}
