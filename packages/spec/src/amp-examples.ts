// SPDX-License-Identifier: EPL-2.0
/// <reference types="node" />
//
// Test support: finds the AMP example files, which are not in this package: the
// legacy `.metaabm`, `.apar` and `.atest` files and the diagnostics of their
// translation are in models/legacy/amp/<family>/, and the mscape models, run
// specs and run tests translated from them in models/mscape/amp/<family>/.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const roots = ['legacy', 'mscape'].map((kind) =>
  fileURLToPath(new URL(`../../../models/${kind}/amp/`, import.meta.url)),
);

function walk(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = `${folder}${name}`;
    return statSync(path).isDirectory() ? walk(`${path}/`) : [path];
  });
}

/** Each file by its path within its family's folder, such as `Epidemic.mscape.json` or `params/EpiBase.apar`. */
const files = new Map(
  roots.flatMap((root) =>
    walk(root).map((path): [string, string] => [
      path.slice(root.length).replace(/^[^/]+\//, ''),
      path,
    ]),
  ),
);

/** The names of the example files that end in `suffix`, without their folder (no two families share a name). */
export const ampFiles = (suffix: string): string[] =>
  [...files.keys()]
    .filter((path) => path.endsWith(suffix))
    .map((path) => path.slice(path.lastIndexOf('/') + 1))
    .sort();

/** The text of an example file, found by its path within its family's folder. */
export function readAmp(name: string): string {
  const path = files.get(name);
  if (path === undefined) throw new Error(`No AMP example file ${name}`);
  return readFileSync(path, 'utf8');
}
