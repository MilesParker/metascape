// SPDX-License-Identifier: EPL-2.0
//
// The files of a suite and what each model of it is made of and shown with:
// its chain of model files, its mview and the mviews that one builds on, its
// run specs and those they incorporate, and the run tests of those run specs.
// The catalogue loads a suite the same way (models/catalog/load-suite.ts);
// this is the editor's reading of it, from the files alone, so that a draft of
// the suite and a rename across it see the same thing.

type Plain = Record<string, unknown>;
const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A file of a suite's folder: its path (from the repo's root) and its JSON. */
export interface SuiteFile {
  readonly path: string;
  readonly json: unknown;
}

/** The kinds of a suite's files, by how their names end. */
export type SuiteFileKind = 'model' | 'mview' | 'runSpec' | 'runTest' | 'suite';

const ENDINGS: readonly [string, SuiteFileKind][] = [
  ['.mscape.json', 'model'],
  ['.mview.json', 'mview'],
  ['.run.json', 'runSpec'],
  ['.test.json', 'runTest'],
  ['.suite.json', 'suite'],
];

/** The kind of a suite's file, by its name; undefined for any other file. */
export function suiteFileKind(path: string): SuiteFileKind | undefined {
  return ENDINGS.find(([ending]) => path.endsWith(ending))?.[1];
}

/** What a model of a suite is made of and shown with, each file by its path. */
export interface SuiteModel {
  /** The model's own file. */
  readonly file: string;
  /** The model's file and the files of its chain of bases, nearest first. */
  readonly chain: readonly string[];
  /** The model's mview and the mviews it builds on, nearest first. */
  readonly mviews: readonly string[];
  /** The run spec files the model offers or runs by, and those they incorporate. */
  readonly runSpecs: readonly string[];
  /** The run tests of those run specs, and the tests they contain. */
  readonly runTests: readonly string[];
  /** The index of the model's entry in the suite file's `models`. */
  readonly entry: number;
}

/** A suite's files, read for the editor. */
export interface SuiteLayout {
  /** The suite file's path. */
  readonly suite: string;
  /** The folder the suite's files are in. */
  readonly folder: string;
  /** Each mscape model of the suite, in the suite's order. */
  readonly models: readonly SuiteModel[];
  /** The models each file is part of or shown with, by the file's path. */
  readonly modelsOf: ReadonlyMap<string, readonly string[]>;
  /** The chain of every model file of the folder, its own path first. */
  readonly chains: ReadonlyMap<string, readonly string[]>;
}

const idOf = (json: unknown): string | undefined =>
  isPlain(json) && typeof json['id'] === 'string' ? json['id'] : undefined;

/** The files of a kind by their IDs; the first of an ID wins, as the catalogue's chains have it. */
function byId(files: readonly SuiteFile[]): Map<string, SuiteFile> {
  const found = new Map<string, SuiteFile>();
  for (const file of files) {
    const id = idOf(file.json);
    if (id !== undefined && !found.has(id)) found.set(id, file);
  }
  return found;
}

/** A file and the files it builds on (`extends`), by ID, nearest first. */
function chainOf(own: SuiteFile, files: ReadonlyMap<string, SuiteFile>): string[] {
  const chain = [own.path];
  for (let file = own; chain.length <= files.size;) {
    const base = isPlain(file.json) ? file.json['extends'] : undefined;
    const next = typeof base === 'string' ? files.get(base) : undefined;
    if (!next || chain.includes(next.path)) break;
    chain.push(next.path);
    file = next;
  }
  return chain;
}

/**
 * Reads a suite: which files make and show each of its mscape models. Files
 * the suite file names that are not there are left out (loading the suite
 * reports them).
 */
export function suiteLayout(suite: string, files: readonly SuiteFile[]): SuiteLayout {
  const folder = suite.slice(0, suite.lastIndexOf('/'));
  const at = (name: string) => `${folder}/${name}`;
  const of = (kind: SuiteFileKind) => files.filter((file) => suiteFileKind(file.path) === kind);
  const paths = new Set(files.map((file) => file.path));
  const suiteJson = files.find((file) => file.path === suite)?.json;
  const entries =
    isPlain(suiteJson) && Array.isArray(suiteJson['models']) ? suiteJson['models'] : [];
  const fallbackMView =
    isPlain(suiteJson) && typeof suiteJson['mview'] === 'string' ? suiteJson['mview'] : undefined;
  const modelFiles = byId(of('model'));
  const mviewFiles = byId(of('mview'));
  const runSpecFiles = of('runSpec');
  const specsById = byId(runSpecFiles);
  const tests = of('runTest');
  const testsById = byId(tests);
  const json = (path: string) => files.find((file) => file.path === path)?.json;

  // Run spec files no entry names are offered with the models of their `model`.
  const named = new Set<string>();
  for (const entry of entries) {
    if (!isPlain(entry)) continue;
    for (const spec of [
      ...(Array.isArray(entry['runSpecs']) ? entry['runSpecs'] : []),
      entry['runSpec'],
    ])
      if (typeof spec === 'string') named.add(at(spec));
  }

  const models: SuiteModel[] = [];
  entries.forEach((entry, index) => {
    if (!isPlain(entry) || typeof entry['file'] !== 'string') return;
    const file = at(entry['file']);
    const own = files.find((candidate) => candidate.path === file);
    if (!own) return;
    const chain = chainOf(own, modelFiles);
    const mviewName = typeof entry['mview'] === 'string' ? entry['mview'] : fallbackMView;
    const mview = mviewName === undefined ? undefined : files.find((f) => f.path === at(mviewName));
    const mviews = mview ? chainOf(mview, mviewFiles) : [];

    const specs: string[] = [];
    const specIds = new Set<string>();
    const addSpec = (spec: unknown) => {
      if (typeof spec === 'string') {
        const path = at(spec);
        if (!paths.has(path) || specs.includes(path)) return;
        specs.push(path);
        addSpec(json(path));
      } else if (isPlain(spec)) {
        const id = idOf(spec);
        if (id !== undefined) specIds.add(id);
        for (const incorporated of Array.isArray(spec['incorporates'])
          ? spec['incorporates']
          : []) {
          const found = typeof incorporated === 'string' ? specsById.get(incorporated) : undefined;
          if (found) addSpec(found.path.slice(folder.length + 1));
        }
      }
    };
    for (const spec of [
      ...(Array.isArray(entry['runSpecs']) ? entry['runSpecs'] : []),
      entry['runSpec'],
    ])
      addSpec(spec);
    const modelId = idOf(own.json);
    for (const spec of runSpecFiles) {
      if (named.has(spec.path) || !isPlain(spec.json) || spec.json['model'] !== modelId) continue;
      addSpec(spec.path.slice(folder.length + 1));
    }

    const runTests: string[] = [];
    const addTest = (test: SuiteFile) => {
      if (runTests.includes(test.path)) return;
      runTests.push(test.path);
      const contains = isPlain(test.json) ? test.json['contains'] : undefined;
      for (const id of Array.isArray(contains) ? contains : []) {
        const found = typeof id === 'string' ? testsById.get(id) : undefined;
        if (found) addTest(found);
      }
    };
    for (const test of tests) {
      const spec = isPlain(test.json) ? test.json['runSpec'] : undefined;
      if (typeof spec === 'string' && specIds.has(spec)) addTest(test);
    }
    models.push({ file, chain, mviews, runSpecs: specs, runTests, entry: index });
  });

  const modelsOf = new Map<string, string[]>();
  const note = (path: string, model: string) => {
    const list = modelsOf.get(path) ?? [];
    if (!list.includes(model)) list.push(model);
    modelsOf.set(path, list);
  };
  for (const model of models) {
    for (const path of [...model.chain, ...model.mviews, ...model.runSpecs, ...model.runTests])
      note(path, model.file);
    note(suite, model.file);
  }
  const chains = new Map(of('model').map((file) => [file.path, chainOf(file, modelFiles)]));
  return { suite, folder, models, modelsOf, chains };
}
