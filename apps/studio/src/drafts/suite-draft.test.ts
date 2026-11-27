// SPDX-License-Identifier: EPL-2.0
import { mscapeSourceOf } from '@metascape/models/mscape';
import { modelsOf, suiteFolderOf } from '@metascape/models/suites';
import { renameElement } from '@metascape/spec';
import { describe, expect, it } from 'vitest';
import { SuiteDraft } from './draft';
import { saveDraft } from './save';
import { memoryStorage } from './storage';

const suiteId = 'brookings-sugarscape';
const base = 'models/mscape/brookings/sugarscape/SugarscapeII1.mscape.json';
const overlay = 'models/mscape/brookings/sugarscape/SugarscapeII2.mscape.json';

async function open() {
  const [folder, models] = await Promise.all([suiteFolderOf(suiteId), modelsOf(suiteId)]);
  const methods = mscapeSourceOf(models[0]!)?.options.methods;
  const draft = await SuiteDraft.open({
    ...(methods && { options: { methods } }),
    id: `suite:${suiteId}`,
    suite: folder.suite,
    files: folder.files,
    storage: memoryStorage(),
    keepAfter: 0,
  });
  const sourceOf = (file: string) =>
    models.map(mscapeSourceOf).find((s) => s?.files[0]?.path === file)!;
  return {
    draft,
    folder,
    base: draft.modelDraft(base, sourceOf(base).model),
    overlay: draft.modelDraft(overlay, sourceOf(overlay).model),
  };
}

describe('a suite draft', { timeout: 30_000 }, () => {
  it('holds every file of the suite folder, with their texts', async () => {
    const { draft, folder } = await open();
    expect(folder.suite).toBe('models/mscape/brookings/sugarscape/Sugarscape.suite.json');
    expect(draft.paths).toContain(folder.suite);
    expect(draft.paths.some((path) => path.endsWith('.mview.json'))).toBe(true);
    expect(folder.files.every((file) => typeof file.text === 'string')).toBe(true);
  });

  it('is shown by every model of the suite: a rename of the base is one step, undone at once', async () => {
    const { draft, base: ii1, overlay: ii2 } = await open();
    const result = renameElement({
      suite: draft.suite!,
      files: draft.currentFiles(),
      model: base,
      path: 'agents.sugarAgent.attributes.vision',
      to: 'sight',
    });
    if (!result.ok) throw new Error(result.reason);
    draft.setFiles(Object.fromEntries(result.files.map((file) => [file.path, file.json])));
    expect(ii1.state.changed.length).toBeGreaterThan(2);
    expect(ii2.state.changed).toEqual(ii1.state.changed);
    for (const view of [ii1, ii2]) {
      expect(view.state.current).toBe(true);
      expect(view.state.errors).toBe(0);
      expect(Object.keys(view.state.model.agents?.['sugarAgent']?.attributes ?? {})).toContain(
        'sight',
      );
    }
    // The mview Run shows the model with follows.
    expect(JSON.stringify(ii2.state.shown.mview)).toContain('"sight"');
    expect(JSON.stringify(ii2.state.shown.mview)).not.toContain('"vision"');
    draft.undo();
    expect(ii2.state.status).toBe('saved');
    expect(Object.keys(ii2.state.model.agents?.['sugarAgent']?.attributes ?? {})).toContain(
      'vision',
    );
    draft.redo();
    const sent: { path: string }[][] = [];
    await saveDraft(ii2, {
      dev: true,
      fetch: ((_url: string, init: RequestInit) => {
        sent.push((JSON.parse(init.body as string) as { files: { path: string }[] }).files);
        return Promise.resolve(new Response('{"ok":true}'));
      }) as typeof fetch,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.map((file) => file.path)).toEqual(result.files.map((file) => file.path).sort());
    expect(ii1.state.status).toBe('saved');
  });
});

describe(
  'the renames of the code of a suite’s methods, in a suite draft',
  { timeout: 30_000 },
  () => {
    const stupid = 'amp-stupid-model';
    const model = 'models/mscape/amp/stupid-model/StupidModel5.mscape.json';

    async function openStupid() {
      const [folder, models] = await Promise.all([suiteFolderOf(stupid), modelsOf(stupid)]);
      const source = models.map(mscapeSourceOf).find((s) => s?.files[0]?.path === model)!;
      const suite = await SuiteDraft.open({
        options: { methods: source.options.methods! },
        id: `suite:${stupid}`,
        suite: folder.suite,
        files: folder.files,
        storage: memoryStorage(),
        keepAfter: 0,
      });
      const rename = (path: string, to: string) => {
        const result = renameElement({
          suite: folder.suite,
          files: suite.currentFiles(),
          model,
          path,
          to,
          hasMethods: suite.hasMethods,
        });
        if (!result.ok) throw new Error(result.reason);
        suite.setFiles(
          Object.fromEntries(result.files.map((file) => [file.path, file.json])),
          result.codeRenames,
        );
      };
      return { suite, draft: suite.modelDraft(model, source.model), rename };
    }

    const size = { kind: 'attribute', agent: 'bug', from: 'size', to: 'girth' };
    const eat = { kind: 'method', from: 'consumeFood', to: 'eat' };

    it('carries what was renamed through to the save, and undo and redo take it back and bring it', async () => {
      const { suite, rename } = await openStupid();
      expect(suite.hasMethods).toBe(true);
      expect(suite.pendingRenames()).toEqual([]);
      rename('agents.bug.attributes.size', 'girth');
      rename('agents.bug.acts.consumeFood', 'eat');
      expect(suite.pendingRenames()).toEqual([size, eat]);
      suite.undo();
      expect(suite.pendingRenames()).toEqual([size]);
      suite.undo();
      expect(suite.pendingRenames()).toEqual([]);
      suite.redo();
      suite.redo();
      expect(suite.pendingRenames()).toEqual([size, eat]);
      suite.discard();
      expect(suite.pendingRenames()).toEqual([]);
    });

    it('sends the renames with the files, and counts them as made once the code has them', async () => {
      const { suite, draft, rename } = await openStupid();
      rename('agents.bug.attributes.size', 'girth');
      const sent: unknown[] = [];
      const save = () =>
        saveDraft(draft, {
          dev: true,
          fetch: ((_url: string, init: RequestInit) => {
            sent.push(JSON.parse(init.body as string));
            return Promise.resolve(new Response('{"ok":true,"paths":["x.ts"]}'));
          }) as typeof fetch,
        });
      const result = await save();
      expect(sent[0]).toMatchObject({ codeRenames: [size] });
      expect(result.paths).toEqual(['x.ts']);
      expect(suite.pendingRenames()).toEqual([]);
      // Undo after the save takes the rename back in the code too.
      suite.undo();
      expect(suite.pendingRenames()).toEqual([{ ...size, from: 'girth', to: 'size' }]);
      suite.redo();
      expect(suite.pendingRenames()).toEqual([]);
      // A rename after the save is counted from there; discard keeps the saved ones.
      rename('agents.bug.acts.consumeFood', 'eat');
      expect(suite.pendingRenames()).toEqual([eat]);
      suite.discard();
      expect(suite.pendingRenames()).toEqual([]);
    });

    it('is not renamed in the code by a built Studio, which says so', async () => {
      const { draft, rename } = await openStupid();
      rename('agents.bug.attributes.size', 'girth');
      const result = await saveDraft(draft, { dev: false, download: () => undefined });
      expect(result.how).toBe('downloaded');
      expect(result.codeNotRenamed).toEqual([size]);
    });
  },
);
