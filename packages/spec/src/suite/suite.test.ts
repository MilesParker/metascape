// SPDX-License-Identifier: EPL-2.0
import { describe, expect, it } from 'vitest';
import { parseSuite } from './schema';
import { isMscapeEntry, type Suite } from './types';

const suite: Suite = {
  schemaVersion: 1,
  id: 'example-life',
  name: 'Life',
  description: 'Life, twice.',
  organization: 'Metascape',
  collection: 'Metascape examples',
  license: 'EPL-2.0',
  mview: 'Life.mview.json',
  models: [
    {
      file: 'Life.mscape.json',
      runSpecs: ['runs/Glider.run.json'],
    },
    { module: 'coded/life.ts#life' },
  ],
};

describe('suite files', () => {
  it('name their models by file, mscape or coded', () => {
    const parsed = parseSuite(suite);
    expect(parsed.models.map(isMscapeEntry)).toEqual([true, false]);
  });

  it('name only files of their own folder', () => {
    const outside = { ...suite, models: [{ file: '../other/Life.mscape.json' }] };
    expect(() => parseSuite(outside)).toThrow(
      /A file of the suite's folder ending in .mscape.json/,
    );
    const absolute = { ...suite, mview: '/Life.mview.json' };
    expect(() => parseSuite(absolute)).toThrow(/ending in .mview.json/);
    const noExport = { ...suite, models: [{ module: 'life.ts' }] };
    expect(() => parseSuite(noExport)).toThrow(/the name it exports/);
  });

  it('leave the name and description to the model', () => {
    const named = { ...suite, models: [{ module: 'life.ts#life', name: 'Life' }] };
    expect(() => parseSuite(named)).toThrow();
  });

  it('have an ID in lower case with dashes, and at least one model', () => {
    expect(() => parseSuite({ ...suite, id: 'Example_Life' })).toThrow(/lower case/);
    expect(() => parseSuite({ ...suite, models: [] })).toThrow(/at least one model/);
  });
});
