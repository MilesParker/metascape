// SPDX-License-Identifier: EPL-2.0
import { mscapeSourceOf } from '@metascape/models/mscape';
import { modelsOf } from '@metascape/models/suites';
import { beforeAll, describe, expect, it } from 'vitest';
import { Draft, type DraftFile } from './draft';
import { runModelOf } from './run-model';
import { saveDraft, serializeFile } from './save';
import { memoryStorage } from './storage';

type Json = Record<string, unknown>;

let files: readonly DraftFile[];
let source: NonNullable<ReturnType<typeof mscapeSourceOf>>;
let catalogue: Awaited<ReturnType<typeof modelsOf>>[number];

beforeAll(async () => {
  const sugarscape = await modelsOf('brookings-sugarscape');
  catalogue = sugarscape.find((m) => mscapeSourceOf(m)?.files.length === 2)!;
  source = mscapeSourceOf(catalogue)!;
  files = source.files.map(({ path, json }) => ({ path, json }));
});

const open = () =>
  Draft.open({
    id: 'save-test',
    files,
    model: source.model,
    options: {},
    storage: memoryStorage(),
    keepAfter: 0,
  });
const relabelled = (label: string): Json => ({ ...(files[0]!.json as Json), label });

describe('saving a draft', () => {
  it('writes the changed files in dev, in one request, and then they are the saved files', async () => {
    const draft = await open();
    const path = files[0]!.path;
    draft.set(path, relabelled('Saved'));
    const sent: { url: string; body: { files: { path: string; text: string }[] } }[] = [];
    const result = await saveDraft(draft, {
      dev: true,
      fetch: ((url: string, init: RequestInit) => {
        sent.push({ url, body: JSON.parse(init.body as string) });
        return Promise.resolve(new Response('{"ok":true}'));
      }) as typeof fetch,
    });
    expect(result).toEqual({ how: 'written', paths: [path] });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body.files).toEqual([{ path, text: serializeFile(relabelled('Saved')) }]);
    expect(draft.state.status).toBe('saved');
  });

  it('keeps the layout of the saved text where the draft did not change it', async () => {
    const withText = await Promise.all(
      source.files.map(async ({ path, json, loadText }) => ({
        path,
        json,
        text: await loadText!(),
      })),
    );
    const draft = await Draft.open({
      id: 'save-text-test',
      files: withText,
      model: source.model,
      options: {},
      storage: memoryStorage(),
      keepAfter: 0,
    });
    const path = withText[0]!.path;
    const saved = withText[0]!.text;
    expect(draft.textAt(path)).toBe(saved);
    draft.set(path, { ...(withText[0]!.json as Json), label: 'Kept' });
    const sent: string[] = [];
    await saveDraft(draft, {
      dev: true,
      fetch: ((_url: string, init: RequestInit) => {
        sent.push(
          ...(JSON.parse(init.body as string) as { files: { text: string }[] }).files.map(
            (f) => f.text,
          ),
        );
        return Promise.resolve(new Response('{"ok":true}'));
      }) as typeof fetch,
    });
    const label = (withText[0]!.json as Json)['label'] as string;
    expect(sent).toEqual([saved.replace(JSON.stringify(label), '"Kept"')]);
    expect(draft.savedTextAt(path)).toBe(sent[0]);
  });

  it('downloads the changed files in a built Studio, and leaves the draft', async () => {
    const draft = await open();
    draft.set(files[0]!.path, relabelled('Downloaded'));
    const downloaded: [string, string][] = [];
    const result = await saveDraft(draft, {
      dev: false,
      download: (name, text) => downloaded.push([name, text]),
    });
    expect(result.how).toBe('downloaded');
    expect(downloaded).toEqual([
      [files[0]!.path.split('/').pop(), serializeFile(relabelled('Downloaded'))],
    ]);
    expect(draft.state.status).toBe('draft');
  });

  it('does not save a draft with errors', async () => {
    const draft = await open();
    draft.set(files[0]!.path, {
      ...(files[0]!.json as Json),
      replace: { 'agents.nobody.label': 'x' },
    });
    let sent = 0;
    await expect(
      saveDraft(draft, {
        dev: true,
        fetch: (() => {
          sent++;
          return Promise.resolve(new Response('{}'));
        }) as typeof fetch,
      }),
    ).rejects.toThrow(/errors/);
    expect(sent).toBe(0);
  });

  it('reports what the dev server refused, and keeps the draft', async () => {
    const draft = await open();
    draft.set(files[0]!.path, relabelled('Refused'));
    await expect(
      saveDraft(draft, {
        dev: true,
        fetch: (() =>
          Promise.resolve(
            new Response('{"error":"does not resolve"}', { status: 400 }),
          )) as typeof fetch,
      }),
    ).rejects.toThrow('does not resolve');
    expect(draft.state.status).toBe('draft');
  });

  it('writes the files the way the catalogue has them: saving a file unchanged is the same text', () => {
    // Two-space JSON and a final newline: what most files of the catalogue are.
    expect(serializeFile({ a: [1, 2], b: { c: 'd' } })).toBe(
      '{\n  "a": [\n    1,\n    2\n  ],\n  "b": {\n    "c": "d"\n  }\n}\n',
    );
  });
});

describe('what Run runs', () => {
  it('is the catalogue model while the files are the ones it was compiled from', async () => {
    const draft = await open();
    const run = runModelOf(draft, draft.state, catalogue);
    expect(run).toEqual({ model: catalogue, running: 'saved' });
    expect(run.model).toBe(catalogue);
  });

  it('is the draft compiled, when it has no errors', async () => {
    const draft = await open();
    draft.set(files[0]!.path, relabelled('Sugarscape II-2, changed'));
    const run = runModelOf(draft, draft.state, catalogue);
    expect(run.running).toBe('draft');
    expect(run.model.name).toBe('Sugarscape II-2, changed');
    expect(run.model.provenance).toEqual(catalogue.provenance);
    // Compiled once for each change.
    expect(runModelOf(draft, draft.state, catalogue)).toBe(run);
    // And still a model of the catalogue's kind: Design can show it.
    expect(mscapeSourceOf(run.model)?.model.label).toBe('Sugarscape II-2, changed');
  });

  it('is the saved model, and says why, when the draft has errors', async () => {
    const draft = await open();
    draft.set(files[0]!.path, {
      ...(files[0]!.json as Json),
      replace: { 'agents.nobody.label': 'x' },
    });
    const run = runModelOf(draft, draft.state, catalogue);
    expect(run.running).toBe('saved');
    expect(run.model).toBe(catalogue);
    expect(run.problem).toMatch(/errors/);
  });

  it('is what was saved, once it is saved', async () => {
    const draft = await open();
    draft.set(files[0]!.path, relabelled('Saved, not reloaded'));
    draft.markSaved(files[0]!.path);
    const run = runModelOf(draft, draft.state, catalogue);
    expect(run.running).toBe('saved');
    expect(run.model.name).toBe('Saved, not reloaded');
  });
});
