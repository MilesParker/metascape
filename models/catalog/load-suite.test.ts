// SPDX-License-Identifier: EPL-2.0
import { checkSuiteMethods, compileModel, resolveModel } from '@metascape/spec';
import { describe, expect, it } from 'vitest';
import { loadSuite, methodsOf } from './load-suite';
import { mscapeSourceOf } from './mscape';
import { suiteSources, type SuiteSource } from './suites';

/** A suite file of the StupidModel suite's folder, with the given entries. */
const suiteIn = (folder: string, models: unknown[], extra: object = {}): SuiteSource => ({
  id: 'test-suite',
  file: `${folder}/Test.suite.json`,
  folder,
  json: {
    schemaVersion: 1,
    id: 'test-suite',
    name: 'Test',
    description: 'A suite for the tests of the loader.',
    organization: 'Test',
    collection: 'Test',
    license: 'EPL-2.0',
    models,
    ...extra,
  },
});
/** A load error naming the suite: from the suite file's schema, or from the loader's own check. */
const REFUSED = /Test\.suite\.json|Suite test-suite/;
const mscapeFolder = '../mscape/amp/stupid-model';
const codedFolder = '../coded/brookings/life';
const escapes = [
  '../StupidModel5.mscape.json',
  '../../amp/stupid-model/StupidModel5.mscape.json',
  './StupidModel5.mscape.json',
  '/StupidModel5.mscape.json',
  '.hidden.mscape.json',
  'params/../StupidModel5.mscape.json',
  'params\\\\..\\\\StupidModel5.mscape.json',
  'https://example.com/StupidModel5.mscape.json',
  'C:/StupidModel5.mscape.json',
];

describe('loading a suite opens nothing outside its own folder', () => {
  it('loads a suite of plain names, in subfolders too', async () => {
    const suite = await loadSuite(
      suiteIn(mscapeFolder, [
        { file: 'StupidModel5.mscape.json', mview: 'StupidModel3.mview.json' },
      ]),
    );
    expect(suite.models).toHaveLength(1);
  });

  it.each(escapes)('rejects the model file %s, naming the suite and the entry', async (file) => {
    await expect(loadSuite(suiteIn(mscapeFolder, [{ file }]))).rejects.toThrow(REFUSED);
  });

  it.each(escapes.map((file) => file.replace('.mscape.json', '.mview.json')))(
    'rejects the mview %s',
    async (mview) => {
      await expect(
        loadSuite(suiteIn(mscapeFolder, [{ file: 'StupidModel5.mscape.json', mview }])),
      ).rejects.toThrow(REFUSED);
      await expect(
        loadSuite(suiteIn(mscapeFolder, [{ file: 'StupidModel5.mscape.json' }], { mview })),
      ).rejects.toThrow(REFUSED);
    },
  );

  it.each(escapes.map((file) => file.replace('.mscape.json', '.run.json')))(
    'rejects the run spec %s',
    async (spec) => {
      await expect(
        loadSuite(suiteIn(mscapeFolder, [{ file: 'StupidModel5.mscape.json', runSpec: spec }])),
      ).rejects.toThrow(REFUSED);
      await expect(
        loadSuite(suiteIn(mscapeFolder, [{ file: 'StupidModel5.mscape.json', runSpecs: [spec] }])),
      ).rejects.toThrow(REFUSED);
    },
  );

  it.each([
    ...escapes.map((file) => `${file.replace('.mscape.json', '.ts')}#life`),
    'life-models.ts#constructor',
    'life-models.ts#__proto__',
    'life-models.ts#conwayLife#more',
  ])('rejects the module %s', async (module) => {
    await expect(loadSuite(suiteIn(codedFolder, [{ module }]))).rejects.toThrow(REFUSED);
  });
});

describe("a suite's methods folder", () => {
  it('is the folder of the same org and suite under models/methods', async () => {
    expect([...(await methodsOf(mscapeFolder)).keys()]).toEqual(['consumeFood']);
    expect([...(await methodsOf('../mscape/amp/epidemic')).keys()]).toEqual([]);
  });

  it('implements no method named `constructor` or `__proto__`', async () => {
    const methods = await methodsOf(mscapeFolder);
    for (const name of ['constructor', '__proto__']) {
      const text = `{
        "schemaVersion": 2, "id": "m", "language": "typescript",
        "acts": { "${name}": { "kind": "method", "selected": "go" }, "go": { "kind": "rule", "targets": ["${name}"] } }
      }`;
      expect(() => compileModel(resolveModel(JSON.parse(text)), { methods })).toThrow();
    }
  });

  it('exports, for every suite, only methods that a method act of its models is named for', async () => {
    for (const source of suiteSources) {
      const methods = await methodsOf(source.folder);
      if (methods.size === 0) continue;
      const models = (await loadSuite(source)).models.flatMap(
        (model) => mscapeSourceOf(model)?.model ?? [],
      );
      // A coded suite mirrors the methods folder of its mscape twin, and has no method acts.
      if (models.length === 0) continue;
      expect(checkSuiteMethods(models, methods), source.id).toEqual([]);
    }
  });
});
