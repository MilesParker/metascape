// SPDX-License-Identifier: EPL-2.0
import { isOverlay, printJson, resolveModel } from '@metascape/spec';
import { describe, expect, it } from 'vitest';
import { models } from './index';
import { mscapeSourceOf } from './mscape';

/** Every model file of the repo, by path from its root. */
const onDisk = Object.fromEntries(
  Object.entries(
    import.meta.glob<unknown>('../mscape/**/*.mscape.json', { eager: true, import: 'default' }),
  ).map(([file, json]) => [`models/${file.slice(3)}`, json]),
);

describe('the source files of mscape models', () => {
  const mscape = models.filter((model) => mscapeSourceOf(model));

  it('are the model file and each base of its chain, with their paths in the repo', () => {
    expect(mscape.length).toBeGreaterThan(50);
    for (const model of mscape) {
      const { files } = mscapeSourceOf(model)!;
      expect(files.length, model.name).toBeGreaterThan(0);
      for (const file of files) {
        expect(file.path, model.name).toMatch(
          /^models\/mscape\/[^.][^/]*\/[^/]+\/.+\.mscape\.json$/,
        );
        expect(onDisk[file.path], file.path).toEqual(file.json);
      }
      // Each file extends the next, and the last extends nothing.
      files.forEach((file, i) => {
        const next = files[i + 1];
        if (next)
          expect((file.json as { extends: string }).extends).toBe((next.json as { id: string }).id);
        else
          expect(isOverlay(file.json), `${model.name}: the chain ends at a plain file`).toBe(false);
      });
    }
  });

  it('keep to the folder of the model suite', () => {
    for (const model of mscape) {
      const folders = new Set(
        mscapeSourceOf(model)!.files.map((file) => file.path.slice(0, file.path.lastIndexOf('/'))),
      );
      expect(folders.size, model.name).toBe(1);
    }
  });

  it('resolve again to the model the catalogue compiled', () => {
    for (const model of mscape) {
      const source = mscapeSourceOf(model)!;
      const [own, ...bases] = source.files;
      expect(
        resolveModel(own!.json, { bases: bases.map((file) => file.json) }),
        model.name,
      ).toEqual(source.model);
    }
  });

  it('give each file’s text as it is on disk, which an unchanged save gives back', async () => {
    const seen = new Set<string>();
    for (const model of mscape) {
      for (const file of mscapeSourceOf(model)!.files) {
        if (seen.has(file.path)) continue;
        seen.add(file.path);
        const text = await file.loadText!();
        expect(JSON.parse(text), file.path).toEqual(file.json);
        expect(printJson(file.json, text), file.path).toBe(text);
      }
    }
  }, 60_000);
});
