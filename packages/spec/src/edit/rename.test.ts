// SPDX-License-Identifier: EPL-2.0
/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveModel } from '../metamodel/resolve';
import { renameElement, type RenameFile, type RenameResult } from './rename';
import { suiteLayout } from './suite';

const repo = fileURLToPath(new URL('../../../../', import.meta.url));

/** Every file of a suite's folder, by path from the repo's root. */
function folderFiles(folder: string): RenameFile[] {
  const found: RenameFile[] = [];
  const visit = (at: string) => {
    for (const name of readdirSync(`${repo}${at}`)) {
      const path = `${at}/${name}`;
      if (statSync(`${repo}${path}`).isDirectory()) visit(path);
      else if (name.endsWith('.json')) {
        const text = readFileSync(`${repo}${path}`, 'utf8');
        found.push({ path, text, json: JSON.parse(text) });
      }
    }
  };
  visit(folder);
  return found.sort((a, b) => (a.path < b.path ? -1 : 1));
}

const sugarscape = 'models/mscape/brookings/sugarscape';
const civilViolence = 'models/mscape/brookings/civil-violence';
const epidemic = 'models/mscape/amp/epidemic';

function rename(
  folder: string,
  suite: string,
  model: string,
  path: string,
  to: string,
  hasMethods?: boolean,
) {
  const files = folderFiles(folder);
  const result = renameElement({
    suite: `${folder}/${suite}`,
    files,
    model: `${folder}/${model}`,
    path,
    to,
    hasMethods,
  });
  return { files, result };
}

const ok = (result: RenameResult) => {
  if (!result.ok) throw new Error(result.reason);
  return result;
};
const changed = (result: RenameResult) =>
  ok(result)
    .files.map((file) => file.path.slice(file.path.lastIndexOf('/') + 1))
    .sort();
const fileOf = (result: RenameResult, name: string) =>
  ok(result).files.find((file) => file.path.endsWith(`/${name}`))!;
/** The lines of a file that changed, before and after. */
function diff(
  files: readonly RenameFile[],
  result: RenameResult,
  name: string,
): [string[], string[]] {
  const before = files.find((file) => file.path.endsWith(`/${name}`))!.text!.split('\n');
  const after = fileOf(result, name).text.split('\n');
  return [
    before.filter((line) => !after.includes(line)).map((l) => l.trim()),
    after.filter((line) => !before.includes(line)).map((l) => l.trim()),
  ];
}

/** The model of a file, resolved from the renamed files. */
function resolvedAfter(
  folder: string,
  files: readonly RenameFile[],
  result: RenameResult,
  model: string,
) {
  const now = new Map(files.map((file) => [file.path, file.json]));
  for (const file of ok(result).files) now.set(file.path, file.json);
  const layout = suiteLayout(`${folder}/x.suite.json`, files);
  const chain = layout.chains.get(`${folder}/${model}`)!;
  return resolveModel(now.get(chain[0]!), { bases: chain.slice(1).map((path) => now.get(path)) });
}

describe('renaming across a suite', { timeout: 30_000 }, () => {
  it('renames a base attribute in every overlay and mview of Sugarscape that names it', () => {
    const { files, result } = rename(
      sugarscape,
      'Sugarscape.suite.json',
      'SugarscapeII1.mscape.json',
      'agents.sugarAgent.attributes.vision',
      'sight',
    );
    expect(ok(result).path).toBe('agents.sugarAgent.attributes.sight');
    const names = changed(result);
    expect(names).toContain('SugarscapeII1.mscape.json');
    expect(names.length).toBeGreaterThan(1);
    // Every model of the chain resolves, with the attribute renamed.
    for (const name of files
      .filter((f) => f.path.endsWith('.mscape.json'))
      .map((f) => f.path.slice(sugarscape.length + 1))) {
      const model = resolvedAfter(sugarscape, files, result, name) as unknown as {
        agents: Record<string, { attributes?: Record<string, unknown> }>;
      };
      const attributes = model.agents['sugarAgent']?.attributes ?? {};
      if (Object.keys(attributes).length > 0) {
        expect(attributes).toHaveProperty('sight');
        expect(attributes).not.toHaveProperty('vision');
      }
    }
    const [gone, came] = diff(files, result, 'SugarscapeII1.mscape.json');
    expect(gone.some((line) => line.includes('"vision"'))).toBe(true);
    expect(came.some((line) => line.includes('"sight"'))).toBe(true);
    for (const file of ok(result).files)
      expect(file.text).not.toMatch(/"vision"|sugarAgent\.vision|attributes\.vision\b/);
  });

  it('refuses a rename from an overlay of what comes from its base', () => {
    const { result } = rename(
      sugarscape,
      'Sugarscape.suite.json',
      'SugarscapeII2.mscape.json',
      'agents.sugarAgent.attributes.vision',
      'sight',
    );
    expect(result).toEqual({
      ok: false,
      reason: expect.stringMatching(/comes from .*Rename it there/),
    });
  });

  it('renames an act of a parent type with its override in a child type (Civil Violence I)', () => {
    const { files, result } = rename(
      civilViolence,
      'CivilViolence.suite.json',
      'CivilViolenceI.mscape.json',
      'agents.person.acts.walk',
      'wander',
    );
    // Civil Violence II, an overlay of I, names the rule in its rule orders.
    expect(changed(result)).toEqual(['CivilViolenceI.mscape.json', 'CivilViolenceII.mscape.json']);
    expect(diff(files, result, 'CivilViolenceII.mscape.json').join('\n')).toContain(
      '"agents.cop.execution.rules": ["patrol", "wander"]',
    );
    const json = fileOf(result, 'CivilViolenceI.mscape.json').json as {
      agents: Record<string, { acts: Record<string, unknown> }>;
    };
    expect(Object.keys(json.agents['person']!.acts)).toContain('wander');
    expect(Object.keys(json.agents['citizen']!.acts)).toContain('wander');
    expect(Object.keys(json.agents['person']!.acts)).not.toContain('walk');
    const model = resolvedAfter(
      civilViolence,
      files,
      result,
      'CivilViolenceI.mscape.json',
    ) as unknown as { agents: Record<string, { acts: Record<string, unknown> }> };
    expect(Object.keys(model.agents['cop']!.acts)).toContain('wander');
    // The order of the acts is kept.
    const before = Object.keys(
      (files.find((f) => f.path.endsWith('/CivilViolenceI.mscape.json'))!.json as typeof json)
        .agents['person']!.acts,
    );
    expect(Object.keys(json.agents['person']!.acts)).toEqual(
      before.map((id) => (id === 'walk' ? 'wander' : id)),
    );
  });

  it('refuses a rename from a child type of what it overrides', () => {
    const { result } = rename(
      civilViolence,
      'CivilViolence.suite.json',
      'CivilViolenceI.mscape.json',
      'agents.citizen.acts.walk',
      'wander',
    );
    expect(result).toEqual({ ok: false, reason: expect.stringMatching(/overrides Person/) });
  });

  it('renames a parameter in Epidemic and its run specs', () => {
    const { files, result } = rename(
      epidemic,
      'Epidemic.suite.json',
      'Epidemic.mscape.json',
      'attributes.minContactTransmissionProbability',
      'leastTransmission',
    );
    expect(changed(result)).toEqual([
      'EpiHighTransmission.run.json',
      'EpiLowTransmission.run.json',
      'EpiZeroTransmission.run.json',
      'Epidemic.mscape.json',
    ]);
    expect(diff(files, result, 'EpiZeroTransmission.run.json')).toEqual([
      ['"attribute": "minContactTransmissionProbability",'],
      ['"attribute": "leastTransmission",'],
    ]);
  });

  it('renames an attribute an mview names in each Epidemic model shown with it', () => {
    const { files, result } = rename(
      epidemic,
      'Epidemic.suite.json',
      'Epidemic.mscape.json',
      'agents.individual.attributes.status',
      'condition',
    );
    expect(changed(result)).toEqual([
      'Epidemic.mscape.json',
      'Epidemic.mview.json',
      'EpidemicContact.mscape.json',
      'EpidemicPlague.mscape.json',
      'ZeroTransmission.test.json',
    ]);
    const [, came] = diff(files, result, 'Epidemic.mview.json');
    expect([...new Set(came)]).toEqual(['"attribute": "condition",']);
  });

  it('renames an option', () => {
    const { files, result } = rename(
      epidemic,
      'Epidemic.suite.json',
      'EpidemicRegional.mscape.json',
      'agents.city.agents.individual.attributes.status.options.dead',
      'deceased',
    );
    expect(changed(result)).toEqual(['EpidemicRegional.mscape.json']);
    expect([...new Set(diff(files, result, 'EpidemicRegional.mscape.json')[1])].sort()).toEqual([
      '"deceased": {',
      '"option": "city.individual.status.deceased"',
    ]);
  });

  it('renames an agent type, and the types that extend it follow', () => {
    const { files, result } = rename(
      civilViolence,
      'CivilViolence.suite.json',
      'CivilViolenceI.mscape.json',
      'agents.person',
      'human',
    );
    const [, came] = diff(files, result, 'CivilViolenceI.mscape.json');
    expect([...new Set(came)].sort()).toEqual(['"extends": "human",', '"human": {']);
  });

  it('renames an agent in its models, mviews and run tests', () => {
    const { result } = rename(
      epidemic,
      'Epidemic.suite.json',
      'Epidemic.mscape.json',
      'agents.individual',
      'person',
    );
    expect(changed(result)).toEqual(
      expect.arrayContaining([
        'Epidemic.mscape.json',
        'Epidemic.mview.json',
        'ZeroTransmission.test.json',
      ]),
    );
    expect(fileOf(result, 'Epidemic.mview.json').text).not.toMatch(/"individual"/);
  });

  it('renames the cells and occupants a space names (Epidemic Regional)', () => {
    const city = ({ files, result }: { files: RenameFile[]; result: RenameResult }) =>
      resolvedAfter(epidemic, files, result, 'EpidemicRegional.mscape.json').agents?.['city'];
    const cells = rename(
      epidemic,
      'Epidemic.suite.json',
      'EpidemicRegional.mscape.json',
      'agents.city.agents.place',
      'lot',
    );
    expect(city(cells)).toMatchObject({
      spaces: { map: { cells: 'city.lot', occupants: ['city.individual'] } },
    });
    const occupants = rename(
      epidemic,
      'Epidemic.suite.json',
      'EpidemicRegional.mscape.json',
      'agents.city.agents.individual',
      'person',
    );
    expect(city(occupants)).toMatchObject({
      spaces: { map: { cells: 'city.place', occupants: ['city.person'] } },
    });
  });

  it('renames the model itself, and its run specs follow', () => {
    const { result } = rename(
      epidemic,
      'Epidemic.suite.json',
      'EpidemicRegional.mscape.json',
      '',
      'regional',
    );
    expect(changed(result)).toEqual(['EpidemicRegional.mscape.json', 'EpidemicRegional.run.json']);
    expect(fileOf(result, 'EpidemicRegional.run.json').json['model']).toBe('regional');
  });

  it('refuses an ID that is taken, or not an ID', () => {
    expect(
      rename(
        epidemic,
        'Epidemic.suite.json',
        'Epidemic.mscape.json',
        'attributes.minContactTransmissionProbability',
        'maxContactTransmissionProbability',
      ).result,
    ).toEqual({
      ok: false,
      reason: expect.stringMatching(/is taken/),
    });
    expect(
      rename(
        epidemic,
        'Epidemic.suite.json',
        'Epidemic.mscape.json',
        'attributes.individualCount',
        '2many',
      ).result,
    ).toEqual({
      ok: false,
      reason: expect.stringMatching(/is not an ID/),
    });
  });

  it('gives what the code of the suite’s methods follows: an attribute, a method act, an agent type', () => {
    const stupid = 'models/mscape/amp/stupid-model';
    const go = (path: string, to: string) =>
      rename(stupid, 'StupidModel.suite.json', 'StupidModel5.mscape.json', path, to, true).result;
    expect(ok(go('agents.bug.attributes.size', 'girth')).codeRenames).toEqual([
      { kind: 'attribute', agent: 'bug', from: 'size', to: 'girth' },
    ]);
    expect(ok(go('agents.bug.acts.consumeFood', 'eat')).codeRenames).toEqual([
      { kind: 'method', from: 'consumeFood', to: 'eat' },
    ]);
    expect(ok(go('agents.bug', 'insect')).codeRenames).toEqual([
      { kind: 'type', from: 'bug', to: 'insect' },
    ]);
    // A suite with no methods has no code to follow.
    expect(
      ok(
        rename(
          stupid,
          'StupidModel.suite.json',
          'StupidModel5.mscape.json',
          'agents.bug.attributes.size',
          'girth',
        ).result,
      ).codeRenames,
    ).toEqual([]);
  });

  it('refuses an attribute named as a method’s agent is, in a suite with methods', () => {
    const stupid = 'models/mscape/amp/stupid-model';
    for (const to of ['id', 'cell', 'period']) {
      expect(
        rename(
          stupid,
          'StupidModel.suite.json',
          'StupidModel5.mscape.json',
          'agents.bug.attributes.size',
          to,
          true,
        ).result,
      ).toEqual({ ok: false, reason: expect.stringContaining(`\`${to}\` is a property`) });
    }
    // Where the suite has no methods it is only an ID.
    expect(
      rename(
        stupid,
        'StupidModel.suite.json',
        'StupidModel5.mscape.json',
        'agents.bug.attributes.size',
        'id',
      ).result.ok,
    ).toBe(true);
  });

  it('renames a method act that no model the rename does not reach has', () => {
    // StupidModel5's consumeFood is the only method act of the suite.
    const result = rename(
      'models/mscape/amp/stupid-model',
      'StupidModel.suite.json',
      'StupidModel5.mscape.json',
      'agents.bug.acts.consumeFood',
      'eat',
      true,
    ).result;
    expect(result.ok).toBe(true);
  });
});
