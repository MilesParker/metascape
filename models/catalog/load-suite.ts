// SPDX-License-Identifier: EPL-2.0
//
// Loads a suite: parses its file, resolves its mviews, and compiles its mscape
// models or imports its coded ones. It is imported only when a suite is
// loaded, so that what it needs (the mscape interpreter among it) stays out of
// the chunk that lists the suites.
import type { Model, Provenance } from '@metascape/engine';
import {
  isMscapeEntry,
  isOverlay,
  parseRunSpec,
  parseSuite,
  resolveMView,
  type MethodImplementations,
  type MscapeEntry,
  type MView,
  type RunSpec,
  type Suite as SuiteFile,
  type SuiteEntry,
} from '@metascape/spec';
import type { Suite } from './catalog';
import { fromMscape } from './mscape';
import { jsonFiles, modules, type SuiteSource } from './suites';

interface Parsed {
  readonly folder: string;
  readonly suite: SuiteFile;
}

/** A file of a suite's folder, as the globs write it. */
const inFolder = (folder: string, file: string) => `${folder}/${file.replace(/^(\.\/)+/, '')}`;

/** Loads a JSON file of a suite's folder. */
function json(source: Parsed, file: string): Promise<unknown> {
  const load = jsonFiles[inFolder(source.folder, file)];
  if (!load) throw new Error(`Suite ${source.suite.id}: there is no file ${file} in its folder`);
  return load();
}

/** What a module of a suite's folder exports under a name, from `file.ts#name`. */
async function exported(source: Parsed, ref: string): Promise<unknown> {
  const [file, name] = ref.split('#') as [string, string];
  const load = modules[inFolder(source.folder, file)];
  if (!load) throw new Error(`Suite ${source.suite.id}: there is no module ${file} in its folder`);
  const module = await load();
  if (!(name in module)) throw new Error(`Suite ${source.suite.id}: ${file} exports no ${name}`);
  return module[name];
}

/** Every file of a kind in a suite's folder: what overlays may build on. */
function filesOf(source: Parsed, extension: string): Promise<unknown[]> {
  const prefix = `${source.folder}/`;
  return Promise.all(
    Object.entries(jsonFiles)
      .filter(([file]) => file.startsWith(prefix) && file.endsWith(extension))
      .map(([, load]) => load()),
  );
}

/**
 * A model's provenance: the suite's, then a coded model's own, then its
 * entry's, each replacing the fields it gives.
 */
function provenanceOf(suite: SuiteFile, entry: SuiteEntry, own?: Provenance): Provenance {
  const merged = { ...suite.provenance, ...own, ...entry.provenance };
  return Object.fromEntries(
    Object.entries(merged).filter(([, value]) => value !== undefined),
  ) as Provenance;
}

/** Loads the models of a suite. */
export async function loadSuite(found: SuiteSource): Promise<Suite> {
  let suite: SuiteFile;
  try {
    suite = parseSuite(found.json);
  } catch (error) {
    throw new Error(`${found.file}: ${(error as Error).message}`, { cause: error });
  }
  if (suite.id !== found.id) throw new Error(`${found.file}: the suite's ID changed while loading`);
  const source: Parsed = { folder: found.folder, suite };
  const mviewFiles = await filesOf(source, '.mview.json');
  let bases: Promise<unknown[]> | undefined;
  /** The model files of the folder, which an overlay finds its bases among; read only for an overlay. */
  const basesFor = (file: unknown) =>
    isOverlay(file) ? (bases ??= filesOf(source, '.mscape.json')) : [];
  const mviews = new Map<string, Promise<MView>>();
  const mviewIn = (file: string): Promise<MView> => {
    let found = mviews.get(file);
    if (!found) {
      found = json(source, file).then((mview) => resolveMView(mview, { bases: mviewFiles }));
      mviews.set(file, found);
    }
    return found;
  };
  const runSpecOf = async (entry: MscapeEntry): Promise<RunSpec | undefined> =>
    typeof entry.runSpec === 'string'
      ? parseRunSpec(await json(source, entry.runSpec))
      : entry.runSpec;
  const runSpecsOf = (entry: MscapeEntry): Promise<RunSpec[]> =>
    Promise.all(
      (entry.runSpecs ?? []).map(async (spec) =>
        typeof spec === 'string' ? parseRunSpec(await json(source, spec)) : spec,
      ),
    );

  const models = await Promise.all(
    suite.models.map(async (entry): Promise<Model> => {
      try {
        if (!isMscapeEntry(entry)) {
          const model = (await exported(source, entry.module)) as Model;
          // The module's own model, unless the suite adds to it.
          if (!suite.provenance && !entry.provenance && !entry.tags) return model;
          const provenance = provenanceOf(suite, entry, model.provenance);
          return {
            ...model,
            ...(Object.keys(provenance).length > 0 && { provenance }),
            ...(entry.tags && { tags: [...(model.tags ?? []), ...entry.tags] }),
          };
        }
        const mviewFile = entry.mview ?? suite.mview;
        const [file, mview, runSpecs, runSpec, methods] = await Promise.all([
          json(source, entry.file),
          mviewFile === undefined ? undefined : mviewIn(mviewFile),
          runSpecsOf(entry),
          runSpecOf(entry),
          entry.methods === undefined
            ? undefined
            : (exported(source, entry.methods) as Promise<MethodImplementations>),
        ]);
        return fromMscape(file, {
          provenance: provenanceOf(suite, entry),
          ...(mview && { mview }),
          ...(runSpecs.length > 0 && { runSpecs }),
          ...(runSpec && { runSpec }),
          ...(methods && { methods }),
          ...(entry.tags && { tags: entry.tags }),
          bases: await basesFor(file),
        });
      } catch (error) {
        const what = isMscapeEntry(entry) ? entry.file : entry.module;
        throw new Error(`Suite ${suite.id}, ${what}: ${(error as Error).message}`, {
          cause: error,
        });
      }
    }),
  );
  return {
    id: suite.id,
    name: suite.name,
    collection: suite.collection,
    organization: suite.organization,
    license: suite.license,
    description: suite.description,
    ...(suite.tags && { tags: suite.tags }),
    ...(suite.path && { path: suite.path }),
    models,
  };
}
