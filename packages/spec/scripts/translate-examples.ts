// SPDX-License-Identifier: EPL-2.0
//
// Imports the AMP examples in models/legacy/amp, whose suites each keep their
// own folder, from their `.metaabm` files: writes the mscape model
// (`Name.mscape.json`) to the suite's folder in models/mscape/amp and the
// diagnostics of the translation (`Name.diagnostics.json`) beside the
// `.metaabm` file; then their run files, the `.apar` files in params/ to run
// specs (`Name.run.json`) and the `.atest` files in tests/ to run tests
// (`Name.test.json`), each with its diagnostics.
//
// The mscape models, run specs and run tests are the system of record, edited
// like any other model: a file that is already there is never written over, so
// this only adds what is new. The diagnostics are rewritten, as they describe
// the translation. Methods ported by hand from Java are implemented in
// `Name.methods.ts` beside the model (its `methods` export); the translation
// marks them as provided and holds no code for them.
//
//   npm run translate-examples
/// <reference types="node" />
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { MethodImplementations } from '../src/metamodel/method';
import { runFileId, translateApar, translateAtest } from '../src/metaabm/apar';
import { renderTranslation } from '../src/metaabm/render';
import type { Model } from '../src/metamodel/types';
import type { RunSpec } from '../src/runspec/types';

const modelsRoot = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', 'models');
const legacyRoot = join(modelsRoot, 'legacy', 'amp');
const mscapeRoot = join(modelsRoot, 'mscape', 'amp');
/** The suites, each with the folder of its legacy files and the folder of its mscape files. */
const suites = readdirSync(legacyRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => ({ legacy: join(legacyRoot, entry.name), mscape: join(mscapeRoot, entry.name) }))
  .sort((a, b) => a.legacy.localeCompare(b.legacy));
let failed = 0;

/** Writes a diagnostics file if it changed. */
function output(folder: string, name: string, text: string): void {
  const path = join(folder, name);
  const current = existsSync(path) ? readFileSync(path, 'utf8') : undefined;
  if (current === text) return;
  writeFileSync(path, text);
  console.log(`Wrote ${name}`);
}

/** Writes a model, run spec or run test only if there is none yet: the one there is the system of record. */
function add(folder: string, name: string, text: string): void {
  const path = join(folder, name);
  if (existsSync(path)) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(path, text);
  console.log(`Added ${name}`);
}

/** The hand-written implementations of a model's methods, from `Name.methods.ts` beside it, if any. */
async function methodsOf(folder: string, name: string): Promise<MethodImplementations> {
  const path = join(folder, `${name}.methods.ts`);
  if (!existsSync(path)) return {};
  const module = (await import(pathToFileURL(path).href)) as { methods: MethodImplementations };
  return module.methods;
}

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
const filesIn = (folder: string, extension: string): string[] =>
  (existsSync(folder) ? readdirSync(folder) : []).filter((name) => name.endsWith(extension)).sort();

const models = new Map<string, Model>();

for (const { legacy, mscape } of suites) {
  for (const file of filesIn(legacy, '.metaabm')) {
    const name = file.slice(0, -'.metaabm'.length);
    const rendered = renderTranslation(readFileSync(join(legacy, file), 'utf8'), {
      methods: await methodsOf(mscape, name),
    });
    if (rendered.model === undefined) {
      console.error(`${file} could not be translated: see ${name}.diagnostics.json`);
      failed++;
    }
    if (rendered.model !== undefined) {
      add(mscape, `${name}.mscape.json`, rendered.model);
      const kept = join(mscape, `${name}.mscape.json`);
      models.set(name, JSON.parse(readFileSync(kept, 'utf8')) as Model);
    }
    output(legacy, `${name}.diagnostics.json`, rendered.diagnostics);
  }
}

const specs = new Map<string, RunSpec>();
for (const { legacy, mscape } of suites) {
  const params = join(legacy, 'params');
  for (const file of filesIn(params, '.apar')) {
    const name = runFileId(file);
    const translation = translateApar(readFileSync(join(params, file), 'utf8'), {
      id: name,
      models: (uri) => models.get(runFileId(uri)),
    });
    if (translation.value === undefined) {
      console.error(`${file} could not be translated: see ${name}.diagnostics.json`);
      failed++;
    } else {
      specs.set(name, translation.value);
      add(join(mscape, 'params'), `${name}.run.json`, json(translation.value));
    }
    output(params, `${name}.diagnostics.json`, json(translation.diagnostics));
  }
}

for (const { legacy, mscape } of suites) {
  const tests = join(legacy, 'tests');
  for (const file of filesIn(tests, '.atest')) {
    const name = runFileId(file);
    const translation = translateAtest(readFileSync(join(tests, file), 'utf8'), {
      id: name,
      runSpecs: (uri) => specs.get(runFileId(uri)),
      models: (id) => [...models.values()].find((model) => model.id === id),
    });
    if (translation.value === undefined) {
      console.error(`${file} could not be translated: see ${name}.diagnostics.json`);
      failed++;
    } else {
      add(join(mscape, 'tests'), `${name}.test.json`, json(translation.value));
    }
    output(tests, `${name}.diagnostics.json`, json(translation.diagnostics));
  }
}

if (failed > 0) process.exit(1);
