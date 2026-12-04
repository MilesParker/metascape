// SPDX-License-Identifier: EPL-2.0
import { describe, expect, it } from 'vitest';
import { checkSuiteMethods, methodNamesOf } from './check';
import { collectMethods, defineMethod, type MethodFiles } from './method';
import type { Model } from './types';
import { upgradedModel } from './upgrade';

const eat = defineMethod(() => {});
const trade = defineMethod(() => {});

/** A suite's methods folder as the catalogue's glob gives it. */
const filesOf = (modules: Record<string, Record<string, unknown>>): MethodFiles =>
  Object.fromEntries(
    Object.entries(modules).map(([path, module]) => [path, () => Promise.resolve(module)]),
  );

const model = upgradedModel({
  schemaVersion: 2,
  id: 'm',
  language: 'typescript',
  acts: { go: { kind: 'method' } },
  agents: {
    region: {
      kind: 'scape',
      agents: {
        farmer: {
          kind: 'agent',
          acts: { moves: { kind: 'group', members: { eat: { kind: 'method' } } } },
        },
      },
    },
  },
}) as unknown as Model;

describe("a suite's method implementations, by name (R21)", () => {
  it('gathers the exports of the files of the folder', async () => {
    const methods = await collectMethods(filesOf({ 'a.ts': { eat }, 'b.ts': { trade } }));
    expect([...methods]).toEqual([
      ['eat', eat],
      ['trade', trade],
    ]);
  });

  it('is an error when two files of the folder export the same name', async () => {
    await expect(collectMethods(filesOf({ 'a.ts': { eat }, 'b.ts': { eat } }))).rejects.toThrow(
      'a.ts and b.ts both export `eat`.',
    );
  });

  it('is an error when an export is not a method implementation', async () => {
    await expect(collectMethods(filesOf({ 'a.ts': { eat, rate: 0.2 } }))).rejects.toThrow(
      'a.ts exports `rate`, which is neither a method implementation',
    );
  });

  it('finds nothing inherited: `constructor` and `toString` name no implementation', async () => {
    const methods = await collectMethods(filesOf({ 'a.ts': { eat } }));
    expect(methods.get('constructor')).toBeUndefined();
    expect(methods.get('toString')).toBeUndefined();
    expect(methods.get('__proto__')).toBeUndefined();
  });

  it('names the method acts of every agent and style by their own names', () => {
    expect(methodNamesOf(model)).toEqual(new Set(['go', 'eat']));
  });

  it('warns of an implementation that no method act of the suite is named for', () => {
    expect(checkSuiteMethods([model], new Map([['eat', eat]]))).toEqual([]);
    expect(checkSuiteMethods([model], new Map([['trade', trade]]))).toEqual([
      expect.objectContaining({ severity: 'warning', message: expect.stringContaining('`trade`') }),
    ]);
  });
});
