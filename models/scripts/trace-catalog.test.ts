// SPDX-License-Identifier: EPL-2.0
//
// Records the runs of every mscape model of the catalogue, or compares them with
// runs recorded before, period by period: what a translation of the models to a
// new schema version is checked against. It reads the catalogue, which needs
// Vite's module loader, so it runs under Vitest, and only when asked:
//
//   TRACE_CATALOG="record <folder> [periods]" npx vitest run models/scripts/trace-catalog.test.ts
//   TRACE_CATALOG="compare <folder> [part of a model name]" npx vitest run models/scripts/trace-catalog.test.ts
//
// Each model's runs, from seeds 1 and 2, interpreted, go to a file of its own
// in the folder, gzipped. A comparison runs each model both interpreted and
// generated and reports where each first differs from the record.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { Graph, LocatedAgent, RootScape, type Agent, type Model } from '@metascape/engine';
import { compileModel } from '@metascape/spec';
import { it } from 'vitest';
import { mscapeSourceOf } from '../catalog/mscape';

const asked = process.env['TRACE_CATALOG'];
const SEEDS = [1, 2];

/**
 * As `traceRun`, with each agent's values named by attribute, so that a run
 * after a translation that drops an attribute (a scratch count that became an
 * aggregate) can still be compared: what one side lacks is left out, and said.
 */
function trace(model: Model, seed: number, periods: number): string[] {
  const root = new RootScape(model, { seed });
  const state = () => {
    const lines: string[] = [];
    for (const scape of root.scapes) {
      const graph = scape.space instanceof Graph ? (scape.space as Graph<Agent>) : undefined;
      lines.push(`# ${scape.name} ${scape.members.length}`);
      for (const member of scape.members) {
        const { values, info } = member as {
          values?: unknown[];
          info?: { attributes?: { id: string }[] };
        };
        const named =
          values && info?.attributes
            ? Object.fromEntries(info.attributes.map((a, i) => [a.id, values[i]]))
            : (values ?? null);
        const at = member instanceof LocatedAgent ? `${member.x},${member.y}` : '';
        const links = graph ? graph.neighbors(member).map((other) => other.id) : '';
        lines.push(`${member.id} ${member.alive ? 1 : 0} ${at} ${JSON.stringify(named)} ${links}`);
      }
    }
    return lines.join('\n');
  };
  const record = () =>
    `period ${root.period}\n${root.data.series
      .map((series) => `${series.id}=${root.data.latest(series.id)}`)
      .join(' ')}\n${state()}`;
  const lines = [record()];
  for (let i = 0; i < periods && root.iterate(); i++) lines.push(record());
  if (root.stopped) lines.push(`stopped: ${root.stopReason ?? ''}`);
  return lines;
}

/** Two lines of a record alike, but for the attributes and series only one has; those it names. */
function alike(before: string, after: string, dropped: Set<string>): boolean {
  if (before === after) return true;
  const series = (line: string) =>
    new Map(line.split(' ').map((part) => [part.slice(0, part.indexOf('=')), part] as const));
  if (/^\S+=/.test(before) || /^\S+=/.test(after)) {
    const a = series(before);
    const b = series(after);
    for (const [id, part] of a) {
      if (!b.has(id)) dropped.add(`series ${id}`);
      else if (b.get(id) !== part) return false;
    }
    for (const id of b.keys()) if (!a.has(id)) dropped.add(`series ${id}`);
    return true;
  }
  const parse = (line: string) => {
    const match = /^(\S+ \S+ \S*) (\{.*\}|null|\[.*\]) (.*)$/.exec(line);
    return match
      ? { head: match[1], values: JSON.parse(match[2]!) as unknown, tail: match[3] }
      : undefined;
  };
  const a = parse(before);
  const b = parse(after);
  if (!a || !b || a.head !== b.head || a.tail !== b.tail) return false;
  if (typeof a.values !== 'object' || typeof b.values !== 'object' || !a.values || !b.values)
    return false;
  const va = a.values as Record<string, unknown>;
  const vb = b.values as Record<string, unknown>;
  for (const key of new Set([...Object.keys(va), ...Object.keys(vb)])) {
    if (!(key in va) || !(key in vb)) dropped.add(`attribute ${key}`);
    else if (JSON.stringify(va[key]) !== JSON.stringify(vb[key])) return false;
  }
  return true;
}

const fileOf = (folder: string, name: string) =>
  `${folder}/${name.replace(/[^A-Za-z0-9]+/g, '_')}.trace.gz`;

it.skipIf(asked === undefined)(
  'records or compares the runs of the catalogue',
  async () => {
    const { catalog } = await import('../catalog/index');
    const [mode, folder = '.', arg] = (asked ?? '').split(' ');
    const periods = mode === 'record' ? Number(arg ?? 25) : 0;
    const match = mode === 'compare' ? (arg ?? '') : '';
    if (mode === 'record') mkdirSync(folder, { recursive: true });
    const report: string[] = [];
    for (const suite of catalog)
      for (const model of suite.models) {
        const source = mscapeSourceOf(model);
        if (!source || !model.name.includes(match)) continue;
        const file = fileOf(folder, model.name);
        if (mode === 'record') {
          const interpreted = compileModel(source.model, {
            ...source.options,
            execution: 'interpreted',
          });
          const runs = SEEDS.map((seed) => trace(interpreted, seed, periods));
          writeFileSync(file, gzipSync(JSON.stringify({ periods, runs })));
          report.push(`${model.name}: recorded`);
          continue;
        }
        const before = report.length;
        let recorded: { periods: number; runs: string[][] };
        try {
          recorded = JSON.parse(gunzipSync(readFileSync(file)).toString()) as typeof recorded;
        } catch {
          report.push(`${model.name}: NO RECORD`);
          continue;
        }
        for (const execution of ['interpreted', 'generated'] as const) {
          let compiled;
          try {
            compiled = compileModel(source.model, { ...source.options, execution });
          } catch (error) {
            report.push(`${model.name} (${execution}): FAILS TO COMPILE: ${String(error)}`);
            continue;
          }
          SEEDS.forEach((seed, s) => {
            const expected = recorded.runs[s]!;
            let actual: string[];
            try {
              actual = trace(compiled, seed, recorded.periods);
            } catch (error) {
              report.push(`${model.name} (${execution}, seed ${seed}): FAILS: ${String(error)}`);
              return;
            }
            const dropped = new Set<string>();
            const same = (x: string | undefined, y: string | undefined) => {
              if (x === y) return true;
              if (x === undefined || y === undefined) return false;
              const a = x.split('\n');
              const b = y.split('\n');
              return a.length === b.length && a.every((line, k) => alike(line, b[k]!, dropped));
            };
            const i = expected.findIndex((line, k) => !same(line, actual[k]));
            if (i === -1 && actual.length === expected.length) {
              if (dropped.size > 0 && execution === 'interpreted' && s === 0) {
                report.push(`${model.name}: same but for ${[...dropped].sort().join(', ')}`);
              }
              return;
            }
            const at = i === -1 ? expected.length : i;
            const a = (expected[at] ?? '').split('\n');
            const b = (actual[at] ?? '').split('\n');
            const j = a.findIndex((line, k) => !alike(line, b[k] ?? '', new Set()));
            report.push(
              `${model.name} (${execution}, seed ${seed}): DIFFERS at record ${at}, line ${j}\n  before ${a[j]?.slice(0, 300)}\n  after  ${b[j]?.slice(0, 300)}`,
            );
          });
        }
        if (report.length === before) report.push(`${model.name}: same`);
      }
    writeFileSync(`${folder}/${mode}.report.txt`, report.join('\n') + '\n');
    console.log(report.join('\n'));
  },
  3_600_000,
);
