// SPDX-License-Identifier: EPL-2.0
//
// The suites of the catalogue, found by their files (`Name.suite.json`, see
// docs/suites-and-mviews.md) rather than listed here. Only the suite files are
// read at once; the models, mviews, run specs and modules a suite names are
// loaded with it (./load-suite.ts), so that bundlers keep each suite's models
// in chunks of their own.
import type { Model } from '@metascape/engine';
import type { Suite } from './catalog';

const suiteFiles = import.meta.glob<unknown>('../{mscape,coded}/**/*.suite.json', {
  eager: true,
  import: 'default',
});

/** The JSON files suites name, loaded on demand, by path from this folder. */
export const jsonFiles = import.meta.glob<unknown>(
  ['../mscape/**/*.mscape.json', '../mscape/**/*.mview.json', '../mscape/**/*.run.json'],
  { import: 'default' },
);

/**
 * The text of each model file, loaded on demand, by path from this folder, as
 * {@link jsonFiles} has them: what an editor keeps the layout of when it saves.
 */
export const modelTexts = import.meta.glob<string>('../mscape/**/*.mscape.json', {
  query: '?raw',
  import: 'default',
});

/** Loads the text of a model file, by the path {@link jsonFiles} has it at. */
export function textLoader(file: string): () => Promise<string> {
  const load = Object.hasOwn(modelTexts, file) ? modelTexts[file] : undefined;
  return () => {
    if (!load) return Promise.reject(new Error(`There is no model file ${file}`));
    return load();
  };
}

/**
 * The method implementations of the build: the files of the methods folders,
 * `models/methods/<org>/<suite>/`, which mirror the suite folders. A suite's
 * models are given the implementations of its own methods folder, by name
 * (docs/methods.md). Loaded on demand, by path from this folder.
 */
export const methodFiles = import.meta.glob<Record<string, unknown>>([
  '../methods/*/*/*.ts',
  '!../methods/**/*.test.ts',
]);

/** The TypeScript modules suites name, loaded on demand, by path from this folder. */
export const modules = import.meta.glob<Record<string, unknown>>([
  '../{mscape,coded}/**/*.ts',
  '!../**/*.test.ts',
]);

/**
 * A file's path from the repo's root, from its path from this folder as the
 * globs write it (`../mscape/amp/x/Name.mscape.json` is
 * `models/mscape/amp/x/Name.mscape.json`).
 */
export const repoPathOf = (file: string): string => `models/${file.replace(/^\.\.\//, '')}`;

/** A suite file, before it is checked, and the folder it is in. */
export interface SuiteSource {
  /** The suite's ID. */
  readonly id: string;
  /** The file, by path from this folder. */
  readonly file: string;
  readonly folder: string;
  readonly json: unknown;
}

/** Every suite file, in catalogue order: by suite ID. */
export const suiteSources: readonly SuiteSource[] = Object.entries(suiteFiles)
  .map(([file, json]) => {
    const id = (json as { id?: unknown } | null)?.id;
    if (typeof id !== 'string') throw new Error(`${file}: a suite file has an \`id\``);
    return { id, file, folder: file.slice(0, file.lastIndexOf('/')), json };
  })
  .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** Loads each suite on demand, by suite ID. */
export const suiteLoaders: Readonly<Record<string, () => Promise<Suite>>> = Object.fromEntries(
  suiteSources.map((source) => {
    let loaded: Promise<Suite> | undefined;
    return [source.id, () => (loaded ??= import('./load-suite').then((m) => m.loadSuite(source)))];
  }),
);

/** The models of a suite, in order, by the suite's ID; for tests and tools. */
export async function modelsOf(suiteId: string): Promise<readonly Model[]> {
  const load = suiteLoaders[suiteId];
  if (!load) throw new Error(`There is no suite ${suiteId}`);
  return (await load()).models;
}
