// SPDX-License-Identifier: EPL-2.0
//
// Every model of the catalogue written as mscape models runs the same generated
// as interpreted (docs/codegen.md): the same statistics and the same state of
// every agent, period by period.
import { compileModel, generationReport, traceRun } from '@metascape/spec';
import { describe, expect, it } from 'vitest';
import { catalog } from '.';
import { mscapeSourceOf } from './mscape';

const mscapeModels = catalog
  .flatMap((suite) => suite.models)
  .flatMap((model) => {
    const source = mscapeSourceOf(model);
    return source ? [[model.name, source] as const] : [];
  });

describe('mscape models, generated and interpreted', () => {
  it('include the AMP models and the pilot models', () => {
    const names = mscapeModels.map(([name]) => name);
    expect(names.length).toBeGreaterThanOrEqual(25);
    expect(names).toContain('Heatbugs (AMP)');
    expect(names).toContain('Civil Violence: Model I');
    expect(names).toContain('Sugarscape II-1: Immediate growback');
    expect(names).toContain('Emergence of Classes: Model One');
    for (const name of [
      'Simple',
      "Conway's Life: ConwayLife",
      "Conway's Life: ConwayLifeSmallWorld",
      "Conway's Life: SmallConwayLife",
      'Game of Life',
      'Diffusion: AB Diffusion Model',
      'Diffusion: ABC Diffusion Model',
      'Diffusion: ABCDEF Diffusion Model',
    ]) {
      expect(names).toContain(name);
    }
  });

  it.each(mscapeModels)(
    '%s runs the same in both',
    (_, { model, options }) => {
      const generated = compileModel(model, { ...options, execution: 'generated' });
      expect(generationReport(generated)!.interpreted).toEqual([]);
      const interpreted = compileModel(model, { ...options, execution: 'interpreted' });
      for (const seed of [1, 2]) {
        const expected = traceRun(interpreted, { seed, periods: 25 });
        const actual = traceRun(generated, { seed, periods: 25 });
        const first = actual.findIndex((line, i) => line !== expected[i]);
        expect(first, `first difference, seed ${seed}`).toBe(-1);
        expect(actual.length).toBe(expected.length);
      }
    },
    30_000,
  );
});
