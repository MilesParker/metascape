// SPDX-License-Identifier: EPL-2.0
/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { methodTypesOf, methodsFolderOf, type SuiteFolderFile } from './method-types';
import { upgradedModel } from '../metamodel/upgrade';

const repo = fileURLToPath(new URL('../../../../', import.meta.url));

/** The suite and model files of a suite's folder, as the generator reads them. */
function folderOf(folder: string): SuiteFolderFile[] {
  return readdirSync(`${repo}${folder}`)
    .filter((name) => /\.(suite|mscape)\.json$/.test(name))
    .map((name) => ({
      path: name,
      json: JSON.parse(readFileSync(`${repo}${folder}/${name}`, 'utf8')) as unknown,
    }));
}

const suite = (models: string[]) => ({
  schemaVersion: 2,
  id: 'org-s',
  name: 'S',
  description: 'A suite.',
  organization: 'Org',
  collection: 'Org models',
  license: 'EPL-2.0',
  models: models.map((file) => ({ file })),
});

const model = (id: string, bug: Record<string, unknown>) =>
  upgradedModel({
    schemaVersion: 2,
    id,
    language: 'typescript',
    attributes: { count: { type: 'integer', default: 1 } },
    agents: { bug: { kind: 'agent', attributes: bug } },
  });

describe("the types of a suite's methods", () => {
  it('gives each agent type its attributes, typed, with the union over the suite’s models', () => {
    const text = methodTypesOf(
      [
        { path: 'S.suite.json', json: suite(['A.mscape.json', 'B.mscape.json']) },
        {
          path: 'A.mscape.json',
          json: model('a', {
            size: { type: 'real', label: 'Size' },
            mood: { type: 'state', options: { calm: {}, angry: {} } },
          }),
        },
        {
          path: 'B.mscape.json',
          json: model('b', {
            size: { type: 'integer' },
            tape: { type: 'integer', size: 4 },
            twice: { type: 'integer', derived: true },
            mood: { type: 'state', options: { calm: {}, sleepy: {} } },
          }),
        },
      ],
      'models/mscape/org/s',
    )!;
    expect(text).toContain('export interface Scape {');
    expect(text).toContain('  count: number;');
    expect(text).toContain('  /** Size. */\n  size: number;');
    expect(text).toContain("  mood: 'calm' | 'angry' | 'sleepy';");
    expect(text).toContain('  /** Only in B. */\n  tape: readonly number[];');
    expect(text).toContain('  /** Only in B. */\n  readonly twice: number;');
  });

  it('is an error for an attribute a method’s agent has itself', () => {
    expect(() =>
      methodTypesOf(
        [
          { path: 'S.suite.json', json: suite(['A.mscape.json']) },
          { path: 'A.mscape.json', json: model('a', { id: { type: 'integer' } }) },
        ],
        'models/mscape/org/s',
      ),
    ).toThrow(/bug\.id: `id` is a property a method/);
  });

  it('is generated for the suites of the repo, the types a method imports', () => {
    const text = methodTypesOf(folderOf('models/mscape/amp/stupid-model'), 'x')!;
    expect(text).toContain('export interface Bug {');
    expect(text).toContain('readonly cell: Habitat;');
    expect(text).toContain('export interface Habitat {');
  });

  it('finds the methods folder that mirrors the suite folder', () => {
    expect(methodsFolderOf('models/mscape/amp/stupid-model')).toBe(
      'models/methods/amp/stupid-model',
    );
    expect(methodsFolderOf('somewhere/else')).toBeUndefined();
  });
});
