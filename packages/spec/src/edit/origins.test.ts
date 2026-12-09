// SPDX-License-Identifier: EPL-2.0
/// <reference types="node" />
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveModel, resolveModelWithOrigins, type Origins } from '../metamodel/resolve';

const root = fileURLToPath(new URL('../../../../models/mscape/', import.meta.url));

function modelFiles(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return modelFiles(path);
    return name.endsWith('.mscape.json') ? [path] : [];
  });
}
const files = modelFiles(root).map((path) => ({
  name: path.slice(root.length),
  folder: path.slice(0, path.lastIndexOf('/')),
  source: JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>,
}));

/** Every path of a flat model: each key of each object, down to arrays and values. */
function pathsOf(value: unknown, path = '', found = new Set<string>()): Set<string> {
  found.add(path);
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    for (const [key, member] of Object.entries(value)) {
      if (member !== undefined) pathsOf(member, path === '' ? key : `${path}.${key}`, found);
    }
  }
  return found;
}

/**
 * Whether a path is of the attributes an agent in a continuous space has built in, which no
 * file holds (unless one declares them), and so has no origin.
 */
const builtIn = (path: string, origins: Origins) =>
  !origins.has(path) && /(^|\.)attributes(\.(heading|velocity)(\..*)?)?$/.test(path);

/** The paths of a flat model that a file holds. */
const written = (model: unknown, origins: Origins) =>
  [...pathsOf(model)].filter((path) => !builtIn(path, origins)).sort();

describe.each(files)('the origins of $name', ({ source, folder }) => {
  // An overlay's bases are in its suite's folder. (Plain files need none, and some of the AMP
  // suites have more than one file of the same ID.)
  const others =
    'extends' in source
      ? files
          .filter((file) => file.folder === folder && file.source !== source)
          .map((file) => file.source)
      : [];
  const { model, origins } = resolveModelWithOrigins(source, { bases: others });

  it('come with the same model', () => {
    expect(model).toEqual(resolveModel(source, { bases: others }));
  });

  it('are there for every path of the flat model, and no other', () => {
    expect([...origins.keys()].sort()).toEqual(written(model, origins));
  });

  it('with the abstract types kept, are of the same model and those types', () => {
    const kept = resolveModelWithOrigins(source, { bases: others, keepAbstract: true });
    const abstract: string[] = [];
    const strip = (scape: Record<string, unknown>, at: string) => {
      const agents = scape['agents'] as Record<string, Record<string, unknown>> | undefined;
      for (const [id, agent] of Object.entries(agents ?? {})) {
        if (agent['abstract'] === true) {
          abstract.push(`${at}agents.${id}`);
          delete agents![id];
        } else strip(agent, `${at}agents.${id}.`);
      }
    };
    const flat = structuredClone(kept.model) as unknown as Record<string, unknown>;
    strip(flat, '');
    expect(flat).toEqual(model);
    expect([...kept.origins.keys()].sort()).toEqual(written(kept.model, kept.origins));
    for (const at of abstract) expect(kept.origins.get(at)?.file).toBeDefined();
  });

  it('each name a file and what that file has there', () => {
    const byId = new Map(others.map((base) => [base['id'], base]));
    for (const [path, origin] of origins) {
      const file = byId.get(origin.file) ?? source;
      let value: unknown = file;
      for (const key of origin.keys) value = (value as Record<string, unknown>)[key];
      expect(value, path).not.toBeUndefined();
    }
  });
});
