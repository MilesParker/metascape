// SPDX-License-Identifier: EPL-2.0
//
// The suites of the catalogue, found by their files (`Name.suite.json`, see
// docs/suites-and-mviews.md) rather than listed here. Only the suite files are
// read at once; the models, mviews, run specs and modules a suite names are
// loaded with it (./load-suite.ts), so that bundlers keep each suite's models
// in chunks of their own.
import type { Model } from '@metascape/engine';
import { parseBundle, type Bundle } from '@metascape/spec';
import type { Suite } from './catalog';

const suiteFiles = import.meta.glob<unknown>('../{mscape,coded}/**/*.suite.json', {
  eager: true,
  import: 'default',
});

const bundleFiles = import.meta.glob<unknown>('../bundles/*.bundle.json', {
  eager: true,
  import: 'default',
});

/**
 * Every bundle (`models/bundles/Name.bundle.json`): models chosen from suites to be offered
 * together, by bundle ID. A bundle defines no model; its models are those of their suites.
 */
export const bundles: readonly Bundle[] = Object.entries(bundleFiles)
  .map(([file, json]) => {
    try {
      return parseBundle(json);
    } catch (error) {
      throw new Error(`${file}: ${(error as Error).message}`, { cause: error });
    }
  })
  .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** The JSON files suites name, loaded on demand, by path from this folder. */
export const jsonFiles = import.meta.glob<unknown>(
  [
    '../mscape/**/*.mscape.json',
    '../mscape/**/*.mview.json',
    '../mscape/**/*.run.json',
    '../mscape/**/*.test.json',
    '../coded/**/*.coded.json',
  ],
  { import: 'default' },
);

/**
 * The text of each file of the suites' folders (model files, mviews, run
 * specs, run tests and suite files), loaded on demand, by path from this
 * folder, as {@link jsonFiles} has them: what an editor keeps the layout of
 * when it saves.
 */
export const modelTexts = import.meta.glob<string>(
  [
    '../mscape/**/*.mscape.json',
    '../mscape/**/*.mview.json',
    '../mscape/**/*.run.json',
    '../mscape/**/*.test.json',
    '../coded/**/*.coded.json',
    '../mscape/**/*.suite.json',
  ],
  { query: '?raw', import: 'default' },
);

/** Loads the text of a file of a suite's folder, by the path {@link jsonFiles} has it at. */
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
  '!../methods/**/*.generated.ts',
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

/** A file of a suite's folder: its path from the repo's root, its JSON, and its text as on disk. */
export interface SuiteFolderFile {
  readonly path: string;
  readonly json: unknown;
  readonly text?: string | undefined;
}

/** What a draft of a suite is made over: every file of its folder. */
export interface SuiteFolder {
  /** The suite file's path from the repo's root. */
  readonly suite: string;
  readonly files: readonly SuiteFolderFile[];
}

/**
 * Every file of an mscape suite's folder, with its text: what a draft of the
 * suite and a rename across it read. Only the suite's own folder is read.
 */
export async function suiteFolderOf(suiteId: string): Promise<SuiteFolder> {
  const source = suiteSources.find((candidate) => candidate.id === suiteId);
  if (!source || !source.folder.startsWith('../mscape/'))
    throw new Error(`There is no mscape suite ${suiteId}`);
  const prefix = `${source.folder}/`;
  const text = (file: string) =>
    Object.hasOwn(modelTexts, file)
      ? modelTexts[file]!().catch(() => undefined)
      : Promise.resolve(undefined);
  const files = await Promise.all([
    ...Object.entries(jsonFiles)
      .filter(([file]) => file.startsWith(prefix))
      .map(async ([file, load]) => ({
        path: repoPathOf(file),
        json: await load(),
        text: await text(file),
      })),
    text(source.file).then((saved) => ({
      path: repoPathOf(source.file),
      json: source.json,
      text: saved,
    })),
  ]);
  return {
    suite: repoPathOf(source.file),
    files: files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
  };
}
