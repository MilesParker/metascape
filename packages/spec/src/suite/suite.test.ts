// SPDX-License-Identifier: EPL-2.0
import { describe, expect, it } from 'vitest';
import { parseBundle, parseSuite } from './schema';
import { isMscapeEntry, type Suite } from './types';

const suite: Suite = {
  schemaVersion: 2,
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
    { file: 'coded/Life.coded.json', module: 'coded/life.ts#life' },
  ],
};

describe('suite files', () => {
  it('name the run an mscape model runs by, as a file or written in the suite', () => {
    const byFile = parseSuite({
      ...suite,
      models: [{ file: 'Life.mscape.json', runSpec: 'runs/Settled.run.json' }],
    });
    expect(byFile.models[0]).toMatchObject({ runSpec: 'runs/Settled.run.json' });
    const inline = parseSuite({
      ...suite,
      models: [
        {
          file: 'Life.mscape.json',
          runSpec: { schemaVersion: 1, id: 'settled', model: 'life', stopPeriod: 50 },
        },
      ],
    });
    expect(inline.models[0]).toMatchObject({ runSpec: { id: 'settled', stopPeriod: 50 } });
    expect(() =>
      parseSuite({ ...suite, models: [{ file: 'Life.mscape.json', runSpec: '../Out.run.json' }] }),
    ).toThrow();
  });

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
    const noExport = { ...suite, models: [{ file: 'Life.coded.json', module: 'life.ts' }] };
    expect(() => parseSuite(noExport)).toThrow(/models\[0\]/);
  });

  it('leave the name and description to the model', () => {
    const named = {
      ...suite,
      models: [{ file: 'Life.coded.json', module: 'life.ts#life', name: 'Life' }],
    };
    expect(() => parseSuite(named)).toThrow();
  });

  it('state publications with their role, and implementations with what they were written in', () => {
    const provenance = {
      references: [
        { citation: 'Epstein, J. M. (2002).', role: 'defines', doi: '10.1073/pnas.092080199' },
      ],
      lineage: [
        {
          platform: 'Ascape 5.6.1',
          by: 'Miles Parker',
          source: 'edu.brook.cv.CVModel',
          copyright: 'Copyright 1998-2007 The Brookings Institution',
        },
      ],
    };
    expect(parseSuite({ ...suite, provenance }).provenance).toEqual(provenance);
    const refused = (changed: object) => () =>
      parseSuite({ ...suite, provenance: { ...provenance, ...changed } });
    expect(refused({ references: [{ citation: 'X', role: 'cites' }] })).toThrow();
    expect(
      refused({ references: [{ citation: 'X', role: 'defines', doi: 'doi:10.1/x' }] }),
    ).toThrow();
    expect(refused({ lineage: [{ by: 'Miles Parker' }] })).toThrow();
    expect(refused({ citation: 'Epstein, J. M. (2002).' })).toThrow();
    // A copyright belongs to an implementation, or to the suite for this version.
    expect(refused({ copyright: 'Copyright 1998-2007 The Brookings Institution' })).toThrow();
  });

  it('have an ID in lower case with dashes, and at least one model', () => {
    expect(() => parseSuite({ ...suite, id: 'Example_Life' })).toThrow(/lower case/);
    expect(() => parseSuite({ ...suite, models: [] })).toThrow(/at least one model/);
  });
});

describe('bundles', () => {
  const bundle = {
    schemaVersion: 1,
    id: 'introductory',
    name: 'Introductory',
    models: [{ suite: 'brookings-life', model: "Conway's Life: ConwayLife" }],
  };

  it('name models of suites, and define none', () => {
    expect(parseBundle(bundle).models[0]!.suite).toBe('brookings-life');
    expect(() => parseBundle({ ...bundle, models: [] })).toThrow();
    expect(() =>
      parseBundle({ ...bundle, models: [{ suite: 'Brookings Life', model: 'x' }] }),
    ).toThrow();
    expect(() => parseBundle({ ...bundle, models: [{ module: 'life.ts#life' }] })).toThrow();
  });
});
