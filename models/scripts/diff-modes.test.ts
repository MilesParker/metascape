// SPDX-License-Identifier: EPL-2.0
//
// Compares the interpreted and the generated runs of the catalogue's mscape
// models, period by period, and reports where they first differ. It reads the
// catalogue, which needs Vite's module loader, so it runs under Vitest, and
// only when asked:
//
//   DIFF_MODES="<part of a model name> [periods] [folder to dump sources]" \
//     npx vitest run models/scripts/diff-modes.test.ts
import { writeFileSync } from 'node:fs';
import { compileModel, generationReport, traceRun } from '@metascape/spec';
import { it } from 'vitest';
import { mscapeSourceOf } from '../catalog/mscape';

const asked = process.env['DIFF_MODES'];

it.skipIf(asked === undefined)(
  'compares interpreted and generated runs',
  async () => {
    const { catalog } = await import('../catalog/index');
    const [match = '', periods = '5', dump] = (asked ?? '').split(' ');
    for (const suite of catalog)
      for (const model of suite.models) {
        const source = mscapeSourceOf(model);
        if (!source || !model.name.includes(match)) continue;
        const gen = compileModel(source.model, { ...source.options, execution: 'generated' });
        const report = generationReport(gen)!;
        console.log(model.name, 'interpreted acts:', report.interpreted);
        if (dump)
          for (const [f, s] of report.sources)
            writeFileSync(`${dump}/${f.replace(/\//g, '_')}.js`, s);
        const a = traceRun(compileModel(source.model, source.options), {
          seed: 1,
          periods: Number(periods),
        });
        const b = traceRun(gen, { seed: 1, periods: Number(periods) });
        for (let i = 0; i < a.length; i++) {
          if (a[i] === b[i]) continue;
          const la = a[i]!.split('\n'),
            lb = b[i]!.split('\n');
          const j = la.findIndex((l, k) => l !== lb[k]);
          console.log(
            `period ${i}, line ${j}:\n  interpreted ${la[j]?.slice(0, 300)}\n  generated   ${lb[j]?.slice(0, 300)}`,
          );
          break;
        }
      }
  },
  600_000,
);
