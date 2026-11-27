// SPDX-License-Identifier: EPL-2.0
/// <reference types="node" />
//
// Test support: finds the AMP example files, which are not in this package: the
// legacy `.metaabm`, `.apar` and `.atest` files and the diagnostics of their
// translation are in models/legacy/amp/<suite>/, and the mscape models, run
// specs and run tests translated from them in models/mscape/amp/<suite>/.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collectMethods, type MethodImplementations } from './metamodel/method';

const roots = ['legacy', 'mscape'].map((kind) =>
  fileURLToPath(new URL(`../../../models/${kind}/amp/`, import.meta.url)),
);

function walk(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = `${folder}${name}`;
    return statSync(path).isDirectory() ? walk(`${path}/`) : [path];
  });
}

/** Each file by its path within its suite's folder, such as `Epidemic.mscape.json` or `params/EpiBase.apar`. */
const files = new Map(
  roots.flatMap((root) =>
    walk(root).map((path): [string, string] => [
      path.slice(root.length).replace(/^[^/]+\//, ''),
      path,
    ]),
  ),
);

/** The names of the example files that end in `suffix`, without their folder (no two suites share a name). */
export const ampFiles = (suffix: string): string[] =>
  [...files.keys()]
    .filter((path) => path.endsWith(suffix))
    .map((path) => path.slice(path.lastIndexOf('/') + 1))
    .sort();

/** The text of an example file, found by its path within its suite's folder. */
export function readAmp(name: string): string {
  const path = files.get(name);
  if (path === undefined) throw new Error(`No AMP example file ${name}`);
  return readFileSync(path, 'utf8');
}

/** The files of a suite's methods folder (`models/methods/amp/<suite>/`), as the catalogue's glob gives them. */
export function methodFilesOf(
  folder: string,
): Record<string, () => Promise<Record<string, unknown>>> {
  if (!existsSync(folder)) return {};
  return Object.fromEntries(
    readdirSync(folder)
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .map((file) => [
        file,
        () => import(pathToFileURL(join(folder, file)).href) as Promise<Record<string, unknown>>,
      ]),
  );
}

/** The method implementations of the suite an example is in, by name. */
export function ampMethods(name: string): Promise<MethodImplementations> {
  const path = files.get(name);
  if (path === undefined) throw new Error(`No AMP example file ${name}`);
  const suite = basename(dirname(path));
  return collectMethods(
    methodFilesOf(fileURLToPath(new URL(`../../../models/methods/amp/${suite}/`, import.meta.url))),
  );
}
