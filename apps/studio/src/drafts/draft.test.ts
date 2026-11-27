// SPDX-License-Identifier: EPL-2.0
import { mscapeSourceOf } from '@metascape/models/mscape';
import { modelsOf } from '@metascape/models/suites';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Draft, type DraftFile } from './draft';
import { indexedDbStorage, memoryStorage } from './storage';

type Json = Record<string, unknown>;

let files: readonly DraftFile[];
let model: ReturnType<typeof mscapeSourceOf> & object;

beforeAll(async () => {
  const sugarscape = await modelsOf('brookings-sugarscape');
  // Sugarscape II-2 is an overlay of II-1: two files.
  const overlay = sugarscape.find((m) => mscapeSourceOf(m)?.files.length === 2)!;
  model = mscapeSourceOf(overlay)!;
  files = model.files.map(({ path, json }) => ({ path, json }));
});

const open = (storage = memoryStorage(), id = 'sugarscape-ii-2') =>
  Draft.open({ id, files, model: model.model, options: {}, storage, keepAfter: 0 });

/** The own file with its label changed. */
const relabelled = (label: string): Json => ({ ...(files[0]!.json as Json), label });

describe('a draft', () => {
  it('is saved until a file changes, and resolves what it holds', async () => {
    const draft = await open();
    expect(draft.state.status).toBe('saved');
    expect(draft.state.changed).toEqual([]);
    expect(draft.state.errors).toBe(0);
    expect(draft.state.current).toBe(true);
    expect(draft.state.files.map((file) => file.path)).toEqual(files.map((file) => file.path));
  });

  it('holds a changed file over the saved one, and resolves it', async () => {
    const draft = await open();
    draft.set(files[0]!.path, relabelled('Sugarscape, changed'));
    expect(draft.state.status).toBe('draft');
    expect(draft.state.changed).toEqual([files[0]!.path]);
    expect(draft.state.model.label).toBe('Sugarscape, changed');
    expect(draft.savedAt(files[0]!.path)).toBe(files[0]!.json);
  });

  it('is a draft with errors when the files do not check, and keeps the last model that resolved', async () => {
    const draft = await open();
    const broken = { ...(files[0]!.json as Json), replace: { 'agents.nobody.label': 'x' } };
    draft.set(files[0]!.path, broken);
    expect(draft.state.status).toBe('errors');
    expect(draft.state.current).toBe(false);
    expect(draft.state.errors).toBeGreaterThan(0);
    expect(draft.state.model).toEqual(model.model);
    expect(draft.state.diagnostics.some((d) => d.severity === 'error')).toBe(true);

    const unchecked = { ...(files[0]!.json as Json), add: undefined };
    draft.set(files[0]!.path, { ...unchecked, remove: ['agents.sugarCell'] });
    expect(draft.state.status).toBe('errors');
  });

  it('goes back to saved when the file is the saved one again', async () => {
    const draft = await open();
    draft.set(files[0]!.path, relabelled('Other'));
    draft.set(files[0]!.path, files[0]!.json);
    expect(draft.state.status).toBe('saved');
  });

  it('refuses a path that is not one of its files', async () => {
    const draft = await open();
    expect(() => draft.set('models/mscape/other/Other.mscape.json', {})).toThrow(/not a file/);
  });

  it('undoes and redoes each change, and a new change ends the redo', async () => {
    const draft = await open();
    const path = files[0]!.path;
    draft.set(path, relabelled('One'));
    draft.set(path, relabelled('Two'));
    expect(draft.state.canUndo).toBe(true);
    expect(draft.state.canRedo).toBe(false);
    draft.undo();
    expect((draft.fileAt(path) as Json).label).toBe('One');
    expect(draft.state.canRedo).toBe(true);
    draft.undo();
    expect(draft.state.status).toBe('saved');
    expect(draft.state.canUndo).toBe(false);
    draft.redo();
    draft.redo();
    expect((draft.fileAt(path) as Json).label).toBe('Two');
    draft.undo();
    draft.set(path, relabelled('Three'));
    expect(draft.state.canRedo).toBe(false);
    expect(draft.state.revision).toBeGreaterThan(0);
  });

  it('counts a file set to what it is as no change', async () => {
    const draft = await open();
    const before = draft.state;
    draft.set(files[0]!.path, files[0]!.json);
    draft.set(files[0]!.path, { ...(files[0]!.json as Json) });
    expect(draft.state).toBe(before);
    expect(draft.state.canUndo).toBe(false);
  });

  it('discards to the saved files, and the discard can be undone', async () => {
    const draft = await open();
    const path = files[0]!.path;
    draft.set(path, relabelled('Kept for now'));
    draft.discard();
    expect(draft.state.status).toBe('saved');
    draft.undo();
    expect((draft.fileAt(path) as Json).label).toBe('Kept for now');
  });

  it('tells its listeners of each change', async () => {
    const draft = await open();
    const listener = vi.fn();
    const stop = draft.subscribe(listener);
    draft.set(files[0]!.path, relabelled('A'));
    draft.undo();
    stop();
    draft.redo();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('goes on from a save: the file saved is the saved file, and undo leaves it', async () => {
    const draft = await open();
    const path = files[0]!.path;
    draft.set(path, relabelled('One'));
    draft.set(path, relabelled('Two'));
    draft.markSaved(path);
    expect(draft.state.status).toBe('saved');
    expect((draft.savedAt(path) as Json).label).toBe('Two');
    draft.undo();
    expect((draft.fileAt(path) as Json).label).toBe('One');
    expect(draft.state.status).toBe('draft');
    draft.undo();
    // Before the first change the file was the original, which is no longer the saved one.
    expect(draft.fileAt(path)).toBe(files[0]!.json);
    expect(draft.state.status).toBe('draft');
    draft.redo();
    draft.redo();
    draft.redo();
    expect(draft.state.status).toBe('saved');
  });
});

describe('a draft kept', () => {
  it('survives a reload: its files and its undo steps', async () => {
    const storage = memoryStorage();
    const first = await open(storage);
    const path = files[0]!.path;
    first.set(path, relabelled('One'));
    first.set(path, relabelled('Two'));
    await first.flush();

    const second = await open(storage);
    expect(second.state.status).toBe('draft');
    expect((second.fileAt(path) as Json).label).toBe('Two');
    second.undo();
    expect((second.fileAt(path) as Json).label).toBe('One');
    expect(second.state.canRedo).toBe(true);
  });

  it('is kept by model', async () => {
    const storage = memoryStorage();
    const first = await open(storage, 'one');
    first.set(files[0]!.path, relabelled('One'));
    await first.flush();
    expect((await open(storage, 'another')).state.status).toBe('saved');
  });

  it('is forgotten once nothing is left of it to undo or redo', async () => {
    const storage = memoryStorage();
    const draft = await open(storage);
    await draft.flush();
    expect(await storage.load(draft.id)).toBeUndefined();
    draft.set(files[0]!.path, relabelled('One'));
    await draft.flush();
    expect((await storage.load(draft.id))?.present).toHaveProperty([files[0]!.path]);
    draft.undo();
    await draft.flush();
    // The change can still be redone, so it is kept; the files are the saved ones again.
    const kept = await storage.load(draft.id);
    expect(kept?.present).toEqual({});
    expect(kept?.future).toHaveLength(1);
  });

  it('is saved when the saved file is the draft by the time it is reopened', async () => {
    const storage = memoryStorage();
    const first = await open(storage);
    const path = files[0]!.path;
    first.set(path, relabelled('One'));
    first.markSaved(path);
    await first.flush();
    // The catalogue now has the saved file.
    const saved = [{ path, json: relabelled('One') }, ...files.slice(1)];
    const second = await Draft.open({
      id: first.id,
      files: saved,
      model: model.model,
      storage,
      keepAfter: 0,
    });
    expect(second.state.status).toBe('saved');
    expect(second.state.behind).toEqual([]);
  });

  it('says when the saved file is not the one the draft was made from', async () => {
    const storage = memoryStorage();
    const first = await open(storage);
    const path = files[0]!.path;
    first.set(path, relabelled('Mine'));
    await first.flush();
    const changed = [{ path, json: relabelled('Someone else’s') }, ...files.slice(1)];
    const second = await Draft.open({
      id: first.id,
      files: changed,
      model: model.model,
      storage,
      keepAfter: 0,
    });
    expect(second.state.status).toBe('draft');
    expect(second.state.behind).toEqual([path]);
  });

  it('keeps going in memory when IndexedDB is not there or fails', async () => {
    const none = indexedDbStorage(undefined);
    expect(none.persistent).toBe(false);
    await none.save('a', { version: 1, past: [], present: { x: 1 }, future: [], basis: {} });
    expect((await none.load('a'))?.present).toEqual({ x: 1 });

    const failing = {
      open: () => {
        throw new Error('blocked');
      },
    } as unknown as IDBFactory;
    const storage = indexedDbStorage(failing);
    expect(storage.persistent).toBe(true);
    await storage.save('a', { version: 1, past: [], present: { y: 2 }, future: [], basis: {} });
    expect(storage.persistent).toBe(false);
    expect((await storage.load('a'))?.present).toEqual({ y: 2 });
    await storage.remove('a');
    expect(await storage.load('a')).toBeUndefined();
  });
});
