// SPDX-License-Identifier: EPL-2.0
//
// Writes the types file of each suite that has methods: for the methods in
// `models/methods/<org>/<suite>/`, `types.generated.ts` beside them, generated
// from the models of the suite in `models/mscape/<org>/<suite>/`
// (docs/methods.md, "Typed attributes").
//
//   npm run method-types           writes the files that are out of date
//   npm run method-types -- --check  fails if a file is out of date, writing nothing
//
// Studio's dev save endpoint plans the types file of a suite with methods before it writes
// (./method-code.ts).
/// <reference types="node" />
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { METHOD_TYPES_FILE, methodTypesOf, type SuiteFolderFile } from '../src/suite/method-types';

const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');

/** A suite that has methods: where its models are, and the types file of its methods. */
export interface MethodSuite {
  /** The suite's folder, `models/mscape/<org>/<suite>`, from the repo's root, with `/`. */
  readonly folder: string;
  /** The types file, `models/methods/<org>/<suite>/types.generated.ts`. */
  readonly file: string;
}

/** The folders in a folder, by name. */
const foldersIn = (folder: string): string[] =>
  existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
    : [];

/** The suites that have methods: a methods folder with code of its own (not a test, not the types file). */
export function methodSuites(root = repoRoot): MethodSuite[] {
  const found: MethodSuite[] = [];
  for (const org of foldersIn(join(root, 'models/methods'))) {
    for (const suite of foldersIn(join(root, 'models/methods', org))) {
      const methods = join(root, 'models/methods', org, suite);
      const code = readdirSync(methods).filter(
        (name) => name.endsWith('.ts') && !name.endsWith('.test.ts') && name !== METHOD_TYPES_FILE,
      );
      if (code.length === 0) continue;
      const folder = `models/mscape/${org}/${suite}`;
      if (!existsSync(join(root, folder))) continue;
      found.push({ folder, file: `models/methods/${org}/${suite}/${METHOD_TYPES_FILE}` });
    }
  }
  return found;
}

/**
 * The JSON files of a suite's folder, by path within it. `saved` is text about to be written, by
 * path from the repo's root, which is read in place of what is on disk.
 */
function filesOf(
  root: string,
  folder: string,
  saved: ReadonlyMap<string, string>,
  within = '',
): SuiteFolderFile[] {
  const found: SuiteFolderFile[] = [];
  for (const entry of readdirSync(join(root, folder, within), { withFileTypes: true })) {
    const path = within === '' ? entry.name : `${within}/${entry.name}`;
    if (entry.isDirectory()) found.push(...filesOf(root, folder, saved, path));
    else if (/\.(suite|mscape)\.json$/.test(entry.name)) {
      const text = saved.get(`${folder}/${path}`) ?? readFileSync(join(root, folder, path), 'utf8');
      found.push({ path, json: JSON.parse(text) as unknown });
    }
  }
  return found;
}

/** What a suite's types file should hold, from its models (the saved text, where files are about to be written). */
export function generate(
  suite: MethodSuite,
  root = repoRoot,
  saved: ReadonlyMap<string, string> = new Map(),
): string {
  const text = methodTypesOf(filesOf(root, suite.folder, saved), suite.folder);
  if (text === undefined) throw new Error(`${suite.folder} has methods but no mscape models`);
  return text;
}

/** The suites whose types file is not what its models give (missing, or different). */
export function outOfDate(root = repoRoot): MethodSuite[] {
  return methodSuites(root).filter((suite) => {
    const path = join(root, suite.file);
    return !existsSync(path) || readFileSync(path, 'utf8') !== generate(suite, root);
  });
}

/** Writes the types files that are out of date; gives the files written. */
export function writeMethodTypes(root = repoRoot): string[] {
  const written: string[] = [];
  for (const suite of outOfDate(root)) {
    writeFileSync(join(root, suite.file), generate(suite, root), 'utf8');
    written.push(suite.file);
  }
  return written;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    const stale = outOfDate();
    if (stale.length > 0) {
      console.error(
        `Out of date: ${stale.map((suite) => relative(process.cwd(), join(repoRoot, suite.file))).join(', ')}.\nRun \`npm run method-types\` and commit the result.`,
      );
      process.exit(1);
    }
  } else {
    for (const file of writeMethodTypes())
      console.log(`Wrote ${dirname(file)}/${file.split('/').pop()}`);
  }
}
