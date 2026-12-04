// SPDX-License-Identifier: EPL-2.0
//
// Milliseconds per period of mscape models, interpreted and generated, beside
// the coded ports where there are any (docs/codegen.md). Run with
// `npx tsx models/scripts/bench-mscape.ts [periods] [seeds] [--profile]`.
import { RootScape, type Model } from '@metascape/engine';
import { compileModel, resolveModel, type CompileOptions } from '@metascape/spec';
import heatbugsSource from '../mscape/amp/heatbugs/Heatbugs.mscape.json';
import classesSource from '../mscape/brookings/classes/ClassesModelOne.mscape.json';
import { classesModelOne } from '../coded/brookings/classes/models';
import civilViolenceSource from '../mscape/brookings/civil-violence/CivilViolenceI.mscape.json';
import { cvModelI } from '../coded/brookings/civil-violence/model-i';
import sugarscapeSource from '../mscape/brookings/sugarscape/SugarscapeII1.mscape.json';
import { gasII1 } from '../coded/brookings/sugarscape/chapter-2';
import { heatbugs } from '../coded/metascape/heatbugs/heatbugs';
import lifeSource from '../mscape/metascape/introductory-examples/Life.mscape.json';
import schellingSource from '../mscape/metascape/introductory-examples/Schelling.mscape.json';

const args = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const periods = Number(args[0] ?? 100);
const seeds = Number(args[1] ?? 3);
const warmup = 10;

const cases: { name: string; source: unknown; coded?: Model }[] = [
  { name: 'Civil Violence I', source: civilViolenceSource, coded: cvModelI as Model },
  { name: 'Sugarscape II-1', source: sugarscapeSource, coded: gasII1 as Model },
  { name: 'Classes Model One', source: classesSource, coded: classesModelOne as Model },
  // The coded Heatbugs is Ascape's, not a port of AMP's: a rough comparison only.
  { name: 'Heatbugs (AMP)', source: heatbugsSource, coded: heatbugs as Model },
  { name: 'Life', source: lifeSource },
  { name: 'Schelling', source: schellingSource },
];

/** Mean ms per period after warm-up, over the seeds. */
function time(model: Model): number {
  let total = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const root = new RootScape(model, { seed });
    root.run(warmup);
    const start = performance.now();
    root.run(periods);
    total += (performance.now() - start) / periods;
  }
  return total / seeds;
}

const compile = (source: unknown, execution?: string) =>
  compileModel(resolveModel(source), { execution } as CompileOptions) as Model;

const rows: string[] = [];
for (const { name, source, coded } of cases) {
  const interpreted = time(compile(source, 'interpreted'));
  let generated: number | undefined;
  try {
    generated = time(compile(source, 'generated'));
  } catch (error) {
    console.error(`${name}: generated execution failed: ${(error as Error).message}`);
  }
  const port = coded ? time(coded) : undefined;
  const f = (n: number | undefined) => (n === undefined ? '-' : n.toFixed(3));
  const ratio = (a: number | undefined, b: number | undefined) =>
    a === undefined || b === undefined ? '-' : (a / b).toFixed(1);
  rows.push(
    `| ${name} | ${f(interpreted)} | ${f(generated)} | ${f(port)} | ${ratio(interpreted, port)} | ${ratio(generated, port)} | ${ratio(interpreted, generated)} |`,
  );
}
console.log(`ms per period, ${periods} periods after ${warmup}, mean of ${seeds} seeds`);
console.log(
  '| model | interpreted | generated | coded | interpreted / coded | generated / coded | speed-up |',
);
console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
for (const row of rows) console.log(row);
