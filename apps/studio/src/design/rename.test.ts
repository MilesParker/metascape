// SPDX-License-Identifier: EPL-2.0
//
// Renaming from Design, as the ID field does it: the editor renames in the
// suite's draft, every model of the suite shows it, Run runs it the same, and
// undo brings the saved files back.
import { mscapeSourceOf } from '@metascape/models/mscape';
import { modelsOf, suiteFolderOf } from '@metascape/models/suites';
import { traceRun } from '@metascape/spec';
import { describe, expect, it } from 'vitest';
import { SuiteDraft } from '../drafts/draft';
import { runModelOf } from '../drafts/run-model';
import { memoryStorage } from '../drafts/storage';
import { ModelEditor } from './editor';

async function designed(suiteId: string, file: string) {
  const [folder, models] = await Promise.all([suiteFolderOf(suiteId), modelsOf(suiteId)]);
  const catalogue = models.find((model) => mscapeSourceOf(model)?.files[0]?.path === file)!;
  const source = mscapeSourceOf(catalogue)!;
  const suite = await SuiteDraft.open({
    id: `suite:${suiteId}`,
    suite: folder.suite,
    files: folder.files,
    ...(source.options.methods && { options: { methods: source.options.methods } }),
    storage: memoryStorage(),
    keepAfter: 0,
  });
  const draft = suite.modelDraft(file, source.model);
  const editor = () => ModelEditor.of(draft, draft.state)!;
  return { suite, draft, editor, catalogue };
}

const name = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** Renames, runs the draft against the saved model, and undoes. */
async function check(
  suiteId: string,
  file: string,
  path: string,
  to: string,
): Promise<{ changed: string[]; renamed: string }> {
  const { suite, draft, editor, catalogue } = await designed(suiteId, file);
  const outcome = editor().rename(path, to);
  if (!outcome.ok) throw new Error(outcome.reason);
  const changed = draft.state.changed.map(name).sort();
  expect(draft.state.errors).toBe(0);
  const run = runModelOf(draft, draft.state, catalogue);
  expect(run.problem).toBeUndefined();
  expect(run.running).toBe('draft');
  // The renamed model runs as the saved one: the same trace, with the new ID for the old.
  const from = path.slice(path.lastIndexOf('.') + 1);
  const before = traceRun(catalogue, { seed: 1, periods: 5 });
  const after = traceRun(run.model, { seed: 1, periods: 5 });
  expect(after).toEqual(before.map((line) => line.replace(new RegExp(`\\b${from}\\b`, 'g'), to)));
  suite.undo();
  expect(draft.state.status).toBe('saved');
  expect(suite.changedPaths()).toEqual([]);
  return { changed, renamed: outcome.path! };
}

describe('renaming in Design', { timeout: 30_000 }, () => {
  it('renames an attribute that run specs name (Epidemic), and Run gets the run specs renamed', async () => {
    const { changed } = await check(
      'amp-epidemic',
      'models/mscape/amp/epidemic/Epidemic.mscape.json',
      'attributes.maxContactTransmissionProbability',
      'mostTransmission',
    );
    expect(changed).toEqual([
      'EpiHighTransmission.run.json',
      'EpiLowTransmission.run.json',
      'EpiZeroTransmission.run.json',
      'Epidemic.mscape.json',
    ]);
  });

  it('renames an attribute an mview and a run test name (Epidemic), in each model shown with it', async () => {
    const { changed } = await check(
      'amp-epidemic',
      'models/mscape/amp/epidemic/Epidemic.mscape.json',
      'agents.individual.attributes.status',
      'condition',
    );
    expect(changed).toContain('Epidemic.mview.json');
    expect(changed).toContain('ZeroTransmission.test.json');
  });

  it('renames an act a child type overrides (Civil Violence I)', async () => {
    const { changed, renamed } = await check(
      'brookings-civil-violence',
      'models/mscape/brookings/civil-violence/CivilViolenceI.mscape.json',
      'agents.person.acts.walk',
      'wander',
    );
    expect(renamed).toBe('agents.person.acts.wander');
    expect(changed).toEqual(['CivilViolenceI.mscape.json', 'CivilViolenceII.mscape.json']);
  });

  it('renames an attribute of a base that overlays name (Sugarscape II-1)', async () => {
    const { changed } = await check(
      'brookings-sugarscape',
      'models/mscape/brookings/sugarscape/SugarscapeII1.mscape.json',
      'agents.sugarAgent.attributes.vision',
      'sight',
    );
    expect(changed).toEqual(
      expect.arrayContaining(['Sugarscape.mview.json', 'SugarscapeIII2.mscape.json']),
    );
  });

  it('refuses where the element is not defined, and changes nothing', async () => {
    const { draft, editor } = await designed(
      'brookings-sugarscape',
      'models/mscape/brookings/sugarscape/SugarscapeII2.mscape.json',
    );
    expect(editor().renamable('agents.sugarAgent.attributes.vision')).toBe(false);
    const outcome = editor().rename('agents.sugarAgent.attributes.vision', 'sight');
    expect(outcome).toEqual({ ok: false, reason: expect.stringMatching(/Rename it there/) });
    expect(draft.state.changed).toEqual([]);
  });
});
