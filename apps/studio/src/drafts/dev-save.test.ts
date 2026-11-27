// SPDX-License-Identifier: EPL-2.0
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import * as spec from '@metascape/spec';
import type { CodeRename } from '@metascape/spec';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { planMethodFiles } from '../../../../packages/spec/scripts/method-code';
import { handleSave } from '../../dev-save';

const repo = resolve(import.meta.dirname, '../../../..');
const suite = 'models/mscape/brookings/sugarscape';
/** A folder whose plain model files share an ID, as Epidemic's variants do. */
const variants = 'models/mscape/amp/epidemic';
const overlay = `${suite}/SugarscapeII2.mscape.json`;
let root: string;

beforeAll(async () => {
  // A small repo: one suite folder, copied.
  root = await mkdtemp(join(tmpdir(), 'metascape-save-'));
  await mkdir(join(root, suite), { recursive: true });
  await cp(join(repo, suite), join(root, suite), { recursive: true });
  await mkdir(join(root, variants), { recursive: true });
  await cp(join(repo, variants), join(root, variants), { recursive: true });
  await mkdir(join(root, 'models/mscape/org/loose'), { recursive: true });
  await writeFile(join(root, 'models/mscape/org/loose/Loose.mscape.json'), '{}');
  await mkdir(join(root, 'models/coded'), { recursive: true });
  await writeFile(join(root, 'models/coded/Coded.mscape.json'), '{}');
  await writeFile(join(root, 'outside.mscape.json'), '{}');
  await symlink(join(root, 'outside.mscape.json'), join(root, suite, 'Linked.mscape.json'));
});

afterAll(() => rm(root, { recursive: true, force: true }));

const same = {
  host: 'localhost:5173',
  origin: 'http://localhost:5173',
  'content-type': 'application/json',
};
const send = (body: unknown, headers: Record<string, string> = same, method = 'POST', at = root) =>
  handleSave(at, { method, headers }, () => Promise.resolve(JSON.stringify(body)), spec);

const read = (path: string) => readFile(join(root, path), 'utf8');

describe('the dev save endpoint', () => {
  it('writes a file that resolves with its bases, whole, with a final newline', async () => {
    const original = JSON.parse(await read(overlay)) as Record<string, unknown>;
    const text = JSON.stringify({ ...original, label: 'Changed on save' }, null, 2);
    const answer = await send({ path: overlay, text });
    expect(answer).toEqual({ status: 200, body: { ok: true, paths: [overlay] } });
    expect(await read(overlay)).toBe(`${text}\n`);
    // No temporary file is left.
    expect((await readdir(join(root, suite))).filter((name) => name.startsWith('.'))).toEqual([]);
  });

  it('writes a plain file among others of its ID: only an overlay has bases', async () => {
    const plain = `${variants}/Epidemic.mscape.json`;
    const text = await read(plain);
    expect(await send({ path: plain, text })).toEqual({
      status: 200,
      body: { ok: true, paths: [plain] },
    });
  });

  it('refuses content that is not JSON', async () => {
    const before = await read(overlay);
    const answer = await send({ path: overlay, text: '{ "id": ' });
    expect(answer.status).toBe(400);
    expect(await read(overlay)).toBe(before);
  });

  it('refuses a file that does not resolve with its bases', async () => {
    const before = await read(overlay);
    const original = JSON.parse(before) as Record<string, unknown>;
    for (const broken of [
      { ...original, extends: 'noSuchModel' },
      { ...original, remove: ['agents.nobody'] },
      [],
    ]) {
      const answer = await send({ path: overlay, text: JSON.stringify(broken) });
      expect(answer.status, JSON.stringify(broken).slice(0, 60)).toBe(400);
    }
    expect(await read(overlay)).toBe(before);
  });

  it('writes the files of a rename together, each checked against the others', async () => {
    const files = await Promise.all(
      ['SugarscapeII1.mscape.json', 'SugarscapeII2.mscape.json'].map(async (name) => ({
        path: `${suite}/${name}`,
        text: await read(`${suite}/${name}`),
      })),
    );
    // The base's ID renamed, and its overlay's `extends` with it: each alone would not resolve.
    const renamed = files.map((file) => ({
      ...file,
      text: file.text.replace(/"sugarscapeII1"/g, '"base"'),
    }));
    expect((await send({ files: [renamed[1]] })).status).toBe(400);
    expect(await send({ files: renamed })).toEqual({
      status: 200,
      body: { ok: true, paths: renamed.map((file) => file.path) },
    });
    expect(await send({ files })).toMatchObject({ status: 200 });
  });

  it('writes an mview, a run spec and a suite file only if each is one', async () => {
    for (const path of [`${suite}/Sugarscape.mview.json`, `${suite}/Sugarscape.suite.json`]) {
      const text = await read(path);
      expect(await send({ path, text }), path).toMatchObject({ status: 200 });
      expect((await send({ path, text: '{"schemaVersion": 1}' })).status, path).toBe(400);
      expect(await read(path)).toBe(text);
    }
    const run = `${variants}/params/EpiBase.run.json`;
    expect((await send({ path: run, text: '{"id": "EpiBase"}' })).status).toBe(400);
    expect(await send({ path: run, text: await read(run) })).toMatchObject({ status: 200 });
  });

  it('writes only to a suite file that exists in models/mscape', async () => {
    const text = '{}';
    const paths = [
      `${suite}/New.mscape.json`,
      `${suite}/New.mview.json`,
      `${suite}/README.md`,
      'models/coded/Coded.mscape.json',
      'outside.mscape.json',
      `../outside.mscape.json`,
      `${suite}/../../../../outside.mscape.json`,
      `/${overlay}`,
      `${suite}\\SugarscapeII2.mscape.json`,
      `${suite}/Linked.mscape.json`,
      'models/mscape/org/loose/Loose.mscape.json',
      `models/mscape/org/.hidden/X.mscape.json`,
      42,
      undefined,
    ];
    for (const path of paths) {
      const answer = await send({ path, text });
      expect(answer.status, String(path)).toBeGreaterThanOrEqual(400);
    }
    expect(await read('outside.mscape.json')).toBe('{}');
    expect(await read('models/coded/Coded.mscape.json')).toBe('{}');
    expect((await readdir(join(root, suite))).includes('New.mscape.json')).toBe(false);
  });

  it('answers only a POST of JSON from Studio itself', async () => {
    const text = await read(overlay);
    const body = { path: overlay, text };
    expect((await send(body, same, 'GET')).status).toBe(405);
    expect((await send(body, { ...same, 'content-type': 'text/plain' })).status).toBe(415);
    expect((await send(body, { ...same, origin: 'https://example.com' })).status).toBe(403);
    expect(
      (await send(body, { host: 'localhost:5173', 'content-type': 'application/json' })).status,
    ).toBe(200);
    expect((await send({ path: overlay })).status).toBe(400);
  });

  it('writes nothing outside the repo it was given', async () => {
    const answer = await send({ path: overlay, text: '{}' }, same, 'POST', join(root, 'nowhere'));
    expect(answer.status).toBe(404);
  });
});

describe("the dev save endpoint and the code of a suite's methods", () => {
  const stupid = 'models/mscape/amp/stupid-model';
  const methods = 'models/methods/amp/stupid-model';
  const model = `${stupid}/StupidModel5.mscape.json`;
  let small = tmpdir();

  // A fresh copy for each test: a save changes the files.
  beforeEach(async () => {
    if (small !== tmpdir()) await rm(small, { recursive: true, force: true });
    small = await mkdtemp(join(tmpdir(), 'metascape-code-'));
    await cp(join(repo, stupid), join(small, stupid), { recursive: true });
    await cp(join(repo, methods), join(small, methods), { recursive: true });
    await mkdir(join(small, 'models'), { recursive: true });
    await cp(join(repo, 'tsconfig.base.json'), join(small, 'tsconfig.base.json'));
    await cp(join(repo, 'models/tsconfig.json'), join(small, 'models/tsconfig.json'));
    await symlink(join(repo, 'node_modules'), join(small, 'node_modules'));
  });

  afterAll(() => rm(small, { recursive: true, force: true }));

  const sendFiles = (files: { path: string; text: string }[], codeRenames: CodeRename[] = []) =>
    handleSave(
      small,
      { method: 'POST', headers: same },
      () => Promise.resolve(JSON.stringify({ files, codeRenames })),
      spec,
      (saved, renames) => Promise.resolve(planMethodFiles(small, saved, renames)),
    );
  const sendAt = (text: string, codeRenames: CodeRename[] = []) =>
    sendFiles([{ path: model, text }], codeRenames);

  /** What the editor's rename of an element of StupidModel 5 comes to: the files it changes, and the code it follows. */
  async function renamed(path: string, to: string) {
    const files = await Promise.all(
      (await readdir(join(small, stupid)))
        .filter((name) => name.endsWith('.json'))
        .map(async (name) => {
          const text = await readFile(join(small, stupid, name), 'utf8');
          return {
            path: `${stupid}/${name}`,
            text,
            json: JSON.parse(text) as Record<string, unknown>,
          };
        }),
    );
    const result = spec.renameElement({
      suite: `${stupid}/StupidModel.suite.json`,
      files,
      model,
      path,
      to,
      hasMethods: true,
    });
    if (!result.ok) throw new Error(result.reason);
    return result;
  }

  it('follows a rename in the code, with the types, and writes all of it', async () => {
    const result = await renamed('agents.bug.attributes.size', 'girth');
    const answer = await sendFiles(
      result.files.map(({ path, text }) => ({ path, text })),
      [...result.codeRenames],
    );
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    const code = await readFile(join(small, methods, 'consume-food.ts'), 'utf8');
    expect(code).toContain('agent.girth += consumption;');
    expect(code).not.toContain('agent.size');
    expect(await readFile(join(small, methods, 'types.generated.ts'), 'utf8')).toContain(
      'girth: number;',
    );
  });

  it('renames the export of a method act', async () => {
    const result = await renamed('agents.bug.acts.consumeFood', 'eat');
    const answer = await sendFiles(
      result.files.map(({ path, text }) => ({ path, text })),
      [...result.codeRenames],
    );
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    expect(await readFile(join(small, methods, 'consume-food.ts'), 'utf8')).toContain(
      'export const eat = defineMethod<',
    );
  });

  it('refuses a rename that a model of the suite is left without, and writes nothing', async () => {
    const before = await readFile(join(small, model), 'utf8');
    const code = await readFile(join(small, methods, 'consume-food.ts'), 'utf8');
    // StupidModel 2 and 3 have `size` too, but only StupidModel 5 is sent.
    const result = await renamed('agents.bug.attributes.size', 'girth');
    const answer = await sendFiles(
      result.files.filter((file) => file.path === model).map(({ path, text }) => ({ path, text })),
      [...result.codeRenames],
    );
    expect(answer.status).toBe(400);
    expect(answer.body).toEqual({ error: expect.stringContaining('still has size') });
    expect(await readFile(join(small, model), 'utf8')).toBe(before);
    expect(await readFile(join(small, methods, 'consume-food.ts'), 'utf8')).toBe(code);
  });

  it('refuses a model whose attribute a method’s agent has itself, and writes nothing', async () => {
    const before = await readFile(join(small, model), 'utf8');
    const source = JSON.parse(before) as {
      agents: { bug: { attributes: Record<string, unknown> } };
    };
    source.agents.bug.attributes['cell'] = { type: 'real' };
    const answer = await sendAt(JSON.stringify(source));
    expect(answer.status).toBe(400);
    expect(answer.body).toEqual({ error: expect.stringContaining('cannot be named `cell`') });
    expect(await readFile(join(small, model), 'utf8')).toBe(before);
  });

  it('refuses a rename the models do not make, and writes nothing', async () => {
    const before = await readFile(join(small, model), 'utf8');
    const code = await readFile(join(small, methods, 'consume-food.ts'), 'utf8');
    // The model keeps `maxConsumption`, but the code is told it was renamed.
    const answer = await sendAt(before, [
      { kind: 'attribute', agent: 'bug', from: 'maxConsumption', to: 'appetite' },
    ]);
    expect(answer.status).toBe(400);
    expect(answer.body).toEqual({ error: expect.stringContaining('appetite') });
    expect(await readFile(join(small, model), 'utf8')).toBe(before);
    expect(await readFile(join(small, methods, 'consume-food.ts'), 'utf8')).toBe(code);
  });
});
