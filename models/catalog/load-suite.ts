// SPDX-License-Identifier: EPL-2.0
//
// Loads a suite: parses its file, resolves its mviews, and compiles its mscape
// models or imports its coded ones. It is imported only when a suite is
// loaded, so that what it needs (the mscape interpreter among it) stays out of
// the chunk that lists the suites.
import type { Model, ModelCode, Provenance } from '@metascape/engine';
import {
  collectMethods,
  isMscapeEntry,
  methodNamesOf,
  isOverlay,
  parseCodedModel,
  parseRunSpec,
  parseSuite,
  resolveModel,
  resolveMView,
  type MethodImplementations,
  type MscapeEntry,
  type MView,
  type RunSpec,
  type Suite as SuiteFile,
  type SuiteEntry,
} from '@metascape/spec';
import { PROJECT_COPYRIGHT, type Suite } from './catalog';
import { fromMscape, type SourceFile } from './mscape';
import {
  jsonFiles,
  methodFiles,
  modules,
  repoPathOf,
  textLoader,
  type SuiteSource,
} from './suites';

interface Parsed {
  readonly folder: string;
  readonly suite: SuiteFile;
}

/**
 * A file a suite names, within the suite's folder: one or more plain names
 * joined by `/` (`Name.mscape.json`, `params/Name.run.json`). Nothing else is
 * looked up: no `..`, `\\`, leading `.` or `/`, drive or URL, so a suite file
 * can open nothing outside its own folder.
 */
const PLAIN_SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

/** The path of a file of a suite's folder, as the globs write it; throws for any other name. */
function inFolder(source: Parsed, file: string): string {
  if (!file.split('/').every((segment) => PLAIN_SEGMENT.test(segment) && !segment.includes('..')))
    throw new Error(
      `Suite ${source.suite.id}: \`${file}\` is not the name of a file in the suite's folder`,
    );
  return `${source.folder}/${file}`;
}

/** Loads a JSON file of a suite's folder. */
function json(source: Parsed, file: string): Promise<unknown> {
  const path = inFolder(source, file);
  const load = Object.hasOwn(jsonFiles, path) ? jsonFiles[path] : undefined;
  if (!load) throw new Error(`Suite ${source.suite.id}: there is no file ${file} in its folder`);
  return load();
}

/** What a module of a suite's folder exports under a name, from `file.ts#name`. */
async function exported(source: Parsed, ref: string): Promise<unknown> {
  const [file = '', name = '', ...rest] = ref.split('#');
  if (rest.length > 0 || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name))
    throw new Error(`Suite ${source.suite.id}: \`${ref}\` is not \`file.ts#name\``);
  const path = inFolder(source, file);
  const load = Object.hasOwn(modules, path) ? modules[path] : undefined;
  if (!load) throw new Error(`Suite ${source.suite.id}: there is no module ${file} in its folder`);
  const module = await load();
  if (!Object.hasOwn(module, name))
    throw new Error(`Suite ${source.suite.id}: ${file} exports no ${name}`);
  return module[name];
}

/**
 * The method implementations of a suite, by name, from its methods folder:
 * the folder of the same org and suite under `models/methods` as the folder
 * the suite file was found in by the build's glob, never a name read from the
 * suite file.
 */
export function methodsOf(folder: string): Promise<MethodImplementations> {
  const methodsFolder = folder.replace(/^\.\.\/(mscape|coded)\//, '../methods/');
  if (methodsFolder === folder) throw new Error(`${folder} is not a folder of the catalogue`);
  const prefix = `${methodsFolder}/`;
  return collectMethods(
    Object.fromEntries(
      Object.entries(methodFiles).filter(
        ([file]) => file.startsWith(prefix) && !file.slice(prefix.length).includes('/'),
      ),
    ),
  );
}

/** Every file of a kind in a suite's folder, with its path in the repo: what overlays may build on. */
function sourceFilesOf(source: Parsed, extension: string): Promise<SourceFile[]> {
  const prefix = `${source.folder}/`;
  return Promise.all(
    Object.entries(jsonFiles)
      .filter(([file]) => file.startsWith(prefix) && file.endsWith(extension))
      .map(async ([file, load]) => ({
        path: repoPathOf(file),
        json: await load(),
        loadText: textLoader(file),
      })),
  );
}

/** The files of a kind in a suite's folder, without their paths. */
async function filesOf(source: Parsed, extension: string): Promise<unknown[]> {
  return (await sourceFilesOf(source, extension)).map((file) => file.json);
}

/**
 * A model's own file and the files of its chain of bases, nearest first, among
 * the model files of its suite's folder: nothing outside the folder is read.
 * A base that is not there ends the chain (resolving the model reports it).
 */
function chainOf(own: SourceFile, all: readonly SourceFile[]): SourceFile[] {
  const byId = new Map<string, SourceFile>();
  for (const file of all) {
    const id = (file.json as { id?: unknown } | null)?.id;
    if (typeof id === 'string' && !byId.has(id)) byId.set(id, file);
  }
  const chain = [own];
  for (let file = own; chain.length <= all.length;) {
    const base = (file.json as { extends?: unknown } | null)?.extends;
    const next = typeof base === 'string' ? byId.get(base) : undefined;
    if (!next || chain.includes(next)) break;
    chain.push(next);
    file = next;
  }
  return chain;
}

/** A model's provenance: the suite's, then its entry's, which replaces the fields it gives. */
function provenanceOf(suite: SuiteFile, entry: SuiteEntry): Provenance {
  const merged = { ...suite.provenance, ...entry.provenance };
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
  let methods: Promise<MethodImplementations> | undefined;
  /** The suite's methods, act methods and value methods, gathered once. */
  const suiteMethods = () => (methods ??= methodsOf(found.folder));
  const mviewFiles = await filesOf(source, '.mview.json');
  let bases: Promise<unknown[]> | undefined;
  /** The model files of the folder, which an overlay finds its bases among; read only for an overlay. */
  const basesFor = (file: unknown) =>
    isOverlay(file) ? (bases ??= filesOf(source, '.mscape.json')) : [];
  let modelFiles: Promise<SourceFile[]> | undefined;
  /** The files of the model's chain: its own, and its bases' if it is an overlay. */
  const chainFor = async (own: SourceFile): Promise<SourceFile[]> =>
    isOverlay(own.json)
      ? chainOf(own, await (modelFiles ??= sourceFilesOf(source, '.mscape.json')))
      : [own];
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
          // The module gives the model's code, the model file its name and description.
          const [code, file] = await Promise.all([
            exported(source, entry.module) as Promise<ModelCode>,
            json(source, entry.file).then(parseCodedModel),
          ]);
          const provenance = provenanceOf(suite, entry);
          return {
            ...code,
            name: file.label,
            ...(file.description !== undefined && { description: file.description }),
            ...(Object.keys(provenance).length > 0 && { provenance }),
            ...(entry.tags && { tags: entry.tags }),
          };
        }
        const mviewFile = entry.mview ?? suite.mview;
        const [file, mview, runSpecs, runSpec] = await Promise.all([
          json(source, entry.file),
          mviewFile === undefined ? undefined : mviewIn(mviewFile),
          runSpecsOf(entry),
          runSpecOf(entry),
        ]);
        const model = resolveModel(file, { bases: await basesFor(file) });
        const own = inFolder(source, entry.file);
        const files = await chainFor({
          path: repoPathOf(own),
          json: file,
          loadText: textLoader(own),
        });
        // The methods of the suite's methods folder, by name (R21): what its method
        // acts run and the value methods its evaluates may call.
        const methods = await suiteMethods();
        return fromMscape(model, {
          files,
          provenance: provenanceOf(suite, entry),
          ...(mview && { mview }),
          ...(runSpecs.length > 0 && { runSpecs }),
          ...(runSpec && { runSpec }),
          ...((methods.size > 0 || methodNamesOf(model).size > 0) && { methods }),
          ...(entry.tags && { tags: entry.tags }),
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
    copyright: suite.copyright ?? PROJECT_COPYRIGHT,
    description: suite.description,
    ...(suite.tags && { tags: suite.tags }),
    ...(suite.path && { path: suite.path }),
    models,
  };
}
